import {
  HOUR_MS, canTransition, computeDeskStats, computeDueAt, isClosedStatus, isReopen, label, makeTicketRef, slaState,
  slaTargetHours,
  type ActionResult, type DeskStats, type EscalationResult, type TeamMemberRecord, type TicketAction,
  type TicketAttachmentRecord, type TicketCommentRecord, type TicketEventRecord, type TicketEventType, type TicketRecord,
} from '@rayfin-app/shared';
import { DEMO_AGENTS, makeDemoTickets, seeded } from './demo-seed';
import type { DeskService, DeskUser, NewTicketInput, TicketPage, TicketQuery } from './types';

/**
 * In-memory DeskService for preview mode and tests. Same rules as the server
 * functions (shared domain code); nothing is saved.
 */
export class MemoryDeskService implements DeskService {
  readonly mode = 'preview' as const;
  private tickets: TicketRecord[] = [];
  private comments: TicketCommentRecord[] = [];
  private events: TicketEventRecord[] = [];
  private attachments: (TicketAttachmentRecord & { blob: Blob })[] = [];
  private team: TeamMemberRecord[] = [];
  private seq = 0;
  private readonly user: DeskUser = { id: 'demo-agent-1', email: 'preview@example.invalid' };
  private readonly now: () => Date;

  constructor(opts: { now?: () => Date; seedCount?: number } = {}) {
    this.now = opts.now ?? (() => new Date());
    const now = this.now();
    this.team = DEMO_AGENTS.map((a, i) => ({ id: `tm-${i}`, user_id: a.id, displayName: a.name, team: i < 2 ? 'Tier 2' : 'Tier 1', createdAt: now }));
    const rows = makeDemoTickets({ now, count: opts.seedCount ?? 160, requesterId: 'demo-requester', seed: 20261220 });
    this.tickets = rows.map((r) => ({ ...r, id: this.id() }));
    const rnd = seeded(7);
    for (const t of this.tickets) {
      this.pushEvent(t.id, 'created', null, 'open', t.requesterName, t.createdAt);
      if (t.assigneeName) this.pushEvent(t.id, 'assigned', null, t.assigneeName, 'Dana Ruiz', new Date(t.createdAt.getTime() + 0.2 * HOUR_MS));
      if (rnd() < 0.3) this.comments.push({ id: this.id(), ticketId: t.id, body: 'Looking into this now.', author_id: 'demo-agent-2', authorName: t.assigneeName ?? 'Omar Haddad', createdAt: new Date(t.createdAt.getTime() + 0.5 * HOUR_MS) });
    }
  }

  private id() { this.seq++; return `00000000-0000-4000-8000-${String(this.seq).padStart(12, '0')}`; }
  private me() { return this.team.find((m) => m.user_id === this.user.id)?.displayName ?? 'Desk member'; }
  private pushEvent(ticketId: string, type: TicketEventType, fromValue: string | null, toValue: string | null, actorName: string, at = this.now()) {
    this.events.push({ id: this.id(), ticketId, type, fromValue, toValue, actor_id: this.user.id, actorName, createdAt: at });
  }

  async getCurrentUser() { return this.user; }
  async getMyProfile() { return this.team.find((m) => m.user_id === this.user.id) ?? null; }
  async saveMyProfile(input: { displayName: string; team?: string }) {
    const existing = await this.getMyProfile();
    if (existing) { existing.displayName = input.displayName; existing.team = input.team ?? null; return existing; }
    const row = { id: this.id(), user_id: this.user.id, displayName: input.displayName, team: input.team ?? null, createdAt: this.now() };
    this.team.push(row); return row;
  }
  async listTeam() { return [...this.team].sort((a, b) => a.displayName.localeCompare(b.displayName)); }

  async listTickets(q: TicketQuery): Promise<TicketPage> {
    let rows = this.tickets.filter((t) =>
      (!q.status?.length || q.status.includes(t.status))
      && (!q.priority?.length || q.priority.includes(t.priority))
      && (q.assignee !== 'me' || t.assignee_id === this.user.id)
      && (q.assignee !== 'unassigned' || !t.assignee_id)
      && (q.requester !== 'me' || t.requester_id === this.user.id)
      && (!q.dueAfter || t.dueAt.getTime() > q.dueAfter.getTime())
      && (!q.search?.trim() || t.title.toLowerCase().includes(q.search.trim().toLowerCase())));
    const key = q.sort === 'created_desc' ? (t: TicketRecord) => -t.createdAt.getTime()
      : q.sort === 'updated_desc' ? (t: TicketRecord) => -t.updatedAt.getTime() : (t: TicketRecord) => t.dueAt.getTime();
    rows = rows.sort((a, b) => key(a) - key(b));
    const start = q.cursor ? Number(q.cursor) : 0;
    const size = q.pageSize ?? 25;
    const items = rows.slice(start, start + size).map((t) => ({ ...t }));
    return { items, nextCursor: start + size < rows.length ? String(start + size) : undefined };
  }

  async getTicket(id: string) { const t = this.tickets.find((x) => x.id === id); return t ? { ...t } : null; }

  async createTicket(input: NewTicketInput) {
    const now = this.now();
    const t: TicketRecord = {
      ...input, id: this.id(), ref: makeTicketRef(now, Math.random), status: 'open', requester_id: this.user.id, requesterName: this.me(),
      assignee_id: null, assigneeName: null, targetHours: slaTargetHours(input.priority, input.slaPlan), createdAt: now, updatedAt: now,
      dueAt: computeDueAt(now, input.priority, input.slaPlan), resolvedAt: null, resolutionHours: null, resolutionSummary: null,
      reopened: false, escalated: false, csatScore: null, isDemo: false,
    };
    this.tickets.push(t);
    this.pushEvent(t.id, 'created', null, 'open', this.me());
    return { id: t.id, ref: t.ref };
  }

  async applyAction(ticketId: string, action: TicketAction): Promise<ActionResult> {
    const t = this.tickets.find((x) => x.id === ticketId);
    if (!t) return { ok: false, error: 'Ticket not found, or you cannot see it.', eventsWritten: 0 };
    const now = this.now();
    if (action.kind === 'set_status') {
      if (action.to === t.status) return { ok: false, error: `Ticket is already ${label(t.status).toLowerCase()}.`, eventsWritten: 0 };
      if (!canTransition(t.status, action.to)) return { ok: false, error: `A ticket can't move from ${label(t.status).toLowerCase()} to ${label(action.to).toLowerCase()}.`, eventsWritten: 0 };
      const from = t.status;
      if (action.to === 'resolved') {
        const s = (action.resolutionSummary ?? '').trim();
        if (s.length < 5) return { ok: false, error: 'Add a resolution summary of at least 5 characters.', eventsWritten: 0 };
        t.resolutionSummary = s; t.resolvedAt = now;
        t.resolutionHours = Math.round(((now.getTime() - t.createdAt.getTime()) / HOUR_MS) * 10) / 10;
      } else if (action.to === 'closed_no_action') t.resolvedAt = now;
      if (isReopen(from, action.to)) { t.reopened = true; t.resolvedAt = null; t.resolutionHours = null; }
      t.status = action.to; t.updatedAt = now;
      this.pushEvent(t.id, action.to === 'resolved' ? 'resolved' : isReopen(from, action.to) ? 'reopened' : 'status_changed', from, action.to, this.me());
    } else if (action.kind === 'assign') {
      if ((action.assigneeId ?? '') === (t.assignee_id ?? '')) return { ok: false, error: 'Ticket already has that assignee.', eventsWritten: 0 };
      const from = t.assigneeName ?? null;
      t.assignee_id = action.assigneeId; t.assigneeName = action.assigneeName; t.updatedAt = now;
      this.pushEvent(t.id, 'assigned', from, action.assigneeName ?? 'Unassigned', this.me());
    } else if (action.kind === 'set_priority') {
      if (action.to === t.priority) return { ok: false, error: 'Ticket already has that priority.', eventsWritten: 0 };
      const from = t.priority;
      t.priority = action.to; t.targetHours = slaTargetHours(action.to, t.slaPlan); t.dueAt = computeDueAt(t.createdAt, action.to, t.slaPlan); t.updatedAt = now;
      this.pushEvent(t.id, 'priority_changed', from, action.to, this.me());
    } else if (action.kind === 'rate') {
      if (t.requester_id !== this.user.id) return { ok: false, error: 'Only the requester can rate a ticket.', eventsWritten: 0 };
      if (!isClosedStatus(t.status)) return { ok: false, error: 'Rate a ticket once it is resolved.', eventsWritten: 0 };
      t.csatScore = action.score; t.updatedAt = now;
      this.pushEvent(t.id, 'rated', null, String(action.score), this.me());
    }
    return { ok: true, eventsWritten: 1, ticket: { id: t.id, status: t.status, priority: t.priority, assigneeName: t.assigneeName ?? null, updatedAt: t.updatedAt.toISOString() } };
  }

  async listComments(ticketId: string) { return this.comments.filter((c) => c.ticketId === ticketId).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()); }
  async addComment(ticketId: string, body: string) {
    const c = { id: this.id(), ticketId, body: body.trim(), author_id: this.user.id, authorName: this.me(), createdAt: this.now() };
    this.comments.push(c); this.pushEvent(ticketId, 'commented', null, null, this.me()); return c;
  }
  async listEvents(ticketId: string) { return this.events.filter((e) => e.ticketId === ticketId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()); }
  async listAttachments(ticketId: string) { return this.attachments.filter((a) => a.ticketId === ticketId); }
  async uploadAttachment(ticketId: string, file: File) {
    if (file.size > 10 * 1024 * 1024) throw new Error('Files can be up to 10 MB.');
    const row = { id: this.id(), ticketId, objectPath: `${this.seq}-${file.name}`, fileName: file.name, sizeBytes: file.size, contentType: file.type || 'application/octet-stream', uploader_id: this.user.id, uploaderName: this.me(), createdAt: this.now(), blob: file };
    this.attachments.push(row); this.pushEvent(ticketId, 'attached', null, file.name, this.me()); return row;
  }
  async downloadAttachment(att: TicketAttachmentRecord) { return this.attachments.find((a) => a.id === att.id)?.blob ?? new Blob([]); }

  async getDeskStats(): Promise<DeskStats> { return computeDeskStats(this.tickets, this.now(), true); }

  async runEscalationCheck(): Promise<EscalationResult> {
    const now = this.now();
    const open = this.tickets.filter((t) => !isClosedStatus(t.status));
    const escalated: { id: string; ref: string }[] = [];
    for (const t of open) {
      if (t.priority !== 'high' || t.escalated) continue;
      if (slaState(t, now).state !== 'breached') continue;
      t.priority = 'urgent'; t.escalated = true; t.updatedAt = now;
      this.pushEvent(t.id, 'escalated', 'high', 'urgent', this.me());
      escalated.push({ id: t.id, ref: t.ref });
      if (escalated.length >= 25) break;
    }
    return { checked: open.length, escalated, complete: true };
  }

  async seedDemoTickets(count: number) {
    const rows = makeDemoTickets({ now: this.now(), count, requesterId: this.user.id, seed: this.seq });
    for (const r of rows) this.tickets.push({ ...r, id: this.id() });
    return rows.length;
  }
}
