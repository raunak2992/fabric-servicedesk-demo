import type {
  ActionResult, DeskStats, EscalationResult, TeamMemberRecord, TicketAction, TicketAttachmentRecord,
  TicketCommentRecord, TicketEventRecord, TicketRecord,
} from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';
import { makeDemoTickets } from './demo-seed';
import { normalizeTicket, toDateValue, type DeskService, type DeskUser, type NewTicketInput, type TicketPage, type TicketQuery } from './types';

/**
 * DeskService over the deployed Fabric app.
 * Reads go straight to the data API (rayfin-guide data/graphql.md); writes that
 * carry workflow rules go through server functions (functions/invoking-from-frontend.md);
 * files go to the Attachment storage folder (rayfin-storage index.md).
 */
const TICKET_FIELDS = [
  'id', 'ref', 'title', 'description', 'status', 'priority', 'slaPlan', 'productArea', 'issueType', 'channel', 'region',
  'customerSegment', 'requester_id', 'requesterName', 'assignee_id', 'assigneeName', 'targetHours', 'createdAt',
  'updatedAt', 'dueAt', 'resolvedAt', 'resolutionHours', 'resolutionSummary', 'reopened', 'escalated', 'csatScore', 'isDemo',
] as const;

const OPEN = ['open', 'in_progress', 'on_hold'] as const;

async function client() { return getRayfinClient(); }

async function currentUser(): Promise<DeskUser> {
  const c = await client();
  const session = c.auth.getSession() as { isAuthenticated?: boolean; user?: { id: string; email?: string } };
  if (!session.isAuthenticated || !session.user) throw new Error('You are not signed in. Reload the app to sign in with Fabric.');
  return { id: session.user.id, email: session.user.email ?? '' };
}

export class RayfinDeskService implements DeskService {
  readonly mode = 'fabric' as const;

  getCurrentUser() { return currentUser(); }

  async getMyProfile(): Promise<TeamMemberRecord | null> {
    const me = await currentUser();
    const rows = await (await client()).data.TeamMember.select(['id', 'user_id', 'displayName', 'team', 'createdAt'])
      .where({ user_id: { eq: me.id } }).first(1).execute();
    return rows[0] ? toDateValue(rows[0] as TeamMemberRecord) : null;
  }

  async saveMyProfile(input: { displayName: string; team?: string }): Promise<TeamMemberRecord> {
    const me = await currentUser();
    const c = await client();
    const existing = await this.getMyProfile();
    const displayName = input.displayName.trim().slice(0, 120);
    const team = input.team?.trim().slice(0, 80) || null;
    if (existing) {
      await c.data.TeamMember.update({ id: existing.id }, { displayName, team });
      return { ...existing, displayName, team };
    }
    const created = await c.data.TeamMember.create({ user_id: me.id, displayName, team, createdAt: new Date() });
    return toDateValue(created as TeamMemberRecord);
  }

  async listTeam(): Promise<TeamMemberRecord[]> {
    const rows = await (await client()).data.TeamMember.select(['id', 'user_id', 'displayName', 'team', 'createdAt'])
      .orderBy({ displayName: 'asc' }).first(500).execute();
    return rows.map((r) => toDateValue(r as TeamMemberRecord));
  }

  async listTickets(q: TicketQuery): Promise<TicketPage> {
    const c = await client();
    const me = q.assignee === 'me' || q.requester === 'me' ? await currentUser() : null;
    const where: Record<string, unknown> = {};
    if (q.status?.length) where.status = { in: q.status };
    if (q.priority?.length) where.priority = { in: q.priority };
    if (q.assignee === 'me' && me) where.assignee_id = { eq: me.id };
    if (q.assignee === 'unassigned') where.assignee_id = { isNull: true };
    if (q.requester === 'me' && me) where.requester_id = { eq: me.id };
    if (q.dueAfter) where.dueAt = { gt: q.dueAfter };
    if (q.search?.trim()) where.title = { contains: q.search.trim() };
    const order = q.sort === 'created_desc' ? { createdAt: 'desc' as const }
      : q.sort === 'updated_desc' ? { updatedAt: 'desc' as const } : { dueAt: 'asc' as const };
    let query = c.data.Ticket.select([...TICKET_FIELDS]).where(where as never).orderBy(order).first(q.pageSize ?? 25);
    if (q.cursor) query = query.after(q.cursor);
    const page = await query.executePaginated();
    return {
      items: page.items.map((r) => normalizeTicket(r as Record<string, unknown>)),
      nextCursor: page.hasNextPage && page.endCursor ? page.endCursor : undefined,
    };
  }

  async getTicket(id: string): Promise<TicketRecord | null> {
    const rows = await (await client()).data.Ticket.select([...TICKET_FIELDS]).where({ id: { eq: id } }).first(1).execute();
    return rows[0] ? normalizeTicket(rows[0] as Record<string, unknown>) : null;
  }

  async createTicket(input: NewTicketInput): Promise<{ id: string; ref: string }> {
    const res = await (await client()).functions.createTicket.invoke({ input });
    if (!res.ok || !res.id || !res.ref) throw new Error(res.error ?? 'The ticket was not created.');
    return { id: res.id, ref: res.ref };
  }

  async applyAction(ticketId: string, action: TicketAction): Promise<ActionResult> {
    return (await client()).functions.applyTicketAction.invoke({ ticketId, action });
  }

  async listComments(ticketId: string): Promise<TicketCommentRecord[]> {
    const rows = await (await client()).data.TicketComment.select(['id', 'ticketId', 'body', 'author_id', 'authorName', 'createdAt'])
      .where({ ticketId: { eq: ticketId } }).orderBy({ createdAt: 'asc' }).first(500).execute();
    return rows.map((r) => toDateValue(r as TicketCommentRecord));
  }

  async addComment(ticketId: string, body: string): Promise<TicketCommentRecord> {
    const me = await currentUser();
    const profile = await this.getMyProfile();
    const c = await client();
    const authorName = profile?.displayName ?? 'Desk member';
    const created = await c.data.TicketComment.create({ ticketId, body: body.trim().slice(0, 4000), author_id: me.id, authorName, createdAt: new Date() });
    // The comment and its event are two writes and are not atomic.
    await c.data.TicketEvent.create({ ticketId, type: 'commented', fromValue: null, toValue: null, actor_id: me.id, actorName: authorName, createdAt: new Date() });
    return toDateValue(created as TicketCommentRecord);
  }

  async listEvents(ticketId: string): Promise<TicketEventRecord[]> {
    const rows = await (await client()).data.TicketEvent.select(['id', 'ticketId', 'type', 'fromValue', 'toValue', 'actor_id', 'actorName', 'createdAt'])
      .where({ ticketId: { eq: ticketId } }).orderBy({ createdAt: 'desc' }).first(500).execute();
    return rows.map((r) => toDateValue(r as TicketEventRecord));
  }

  async listAttachments(ticketId: string): Promise<TicketAttachmentRecord[]> {
    const rows = await (await client()).data.TicketAttachment.select(['id', 'ticketId', 'objectPath', 'fileName', 'sizeBytes', 'contentType', 'uploader_id', 'uploaderName', 'createdAt'])
      .where({ ticketId: { eq: ticketId } }).orderBy({ createdAt: 'asc' }).first(200).execute();
    return rows.map((r) => toDateValue(r as TicketAttachmentRecord));
  }

  async uploadAttachment(ticketId: string, file: File): Promise<TicketAttachmentRecord> {
    if (file.size > 10 * 1024 * 1024) throw new Error('Files can be up to 10 MB.');
    const me = await currentUser();
    const profile = await this.getMyProfile();
    const c = await client();
    const safeName = file.name.replace(/[\\/]/g, '_').slice(0, 150) || 'file';
    const objectPath = `${crypto.randomUUID()}-${safeName}`;
    await c.storage.Attachment.upload(objectPath, file, { contentType: file.type || 'application/octet-stream' });
    const uploaderName = profile?.displayName ?? 'Desk member';
    const row = await c.data.TicketAttachment.create({
      ticketId, objectPath, fileName: safeName, sizeBytes: file.size, contentType: (file.type || 'application/octet-stream').slice(0, 120),
      uploader_id: me.id, uploaderName, createdAt: new Date(),
    });
    await c.data.TicketEvent.create({ ticketId, type: 'attached', fromValue: null, toValue: safeName, actor_id: me.id, actorName: uploaderName, createdAt: new Date() });
    return toDateValue(row as TicketAttachmentRecord);
  }

  async downloadAttachment(att: TicketAttachmentRecord): Promise<Blob> {
    const res = await (await client()).storage.Attachment.download(att.objectPath);
    return new Response(res.stream, { headers: res.contentType ? { 'Content-Type': res.contentType } : undefined }).blob();
  }

  async getDeskStats(): Promise<DeskStats> {
    return (await client()).functions.getDeskStats.invoke();
  }

  async runEscalationCheck(): Promise<EscalationResult> {
    return (await client()).functions.runEscalationCheck.invoke();
  }

  async seedDemoTickets(count: number): Promise<number> {
    const me = await currentUser();
    const c = await client();
    const rows = makeDemoTickets({ now: new Date(), count, requesterId: me.id, seed: Date.now() % 100000 });
    let n = 0;
    for (const r of rows) { await c.data.Ticket.create(r); n++; }
    return n;
  }
}

export { OPEN };
