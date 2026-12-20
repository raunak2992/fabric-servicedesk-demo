import { UserDataFunctions, type RayfinContext } from '@microsoft/fabric-user-data-functions';
import {
  CHANNELS, ISSUE_TYPES, PRODUCT_AREAS, REGIONS, SEGMENTS, SLA_PLANS, TICKET_PRIORITIES,
  HOUR_MS, canTransition, computeDeskStats, computeDueAt, isClosedStatus, isReopen, label, makeTicketRef,
  slaState, slaTargetHours, toDate,
  type ActionResult, type DeskStats, type EscalationResult, type TicketAction, type TicketPriority,
  type TicketStatus, type UniversalAppSchema,
} from '@rayfin-app/shared';

/**
 * Server-side desk logic. Each function uses ctx.getDataClient(), which runs
 * with the caller's identity and database permissions (rayfin-guide
 * functions/index.md, "Application authentication"), so a function can never
 * do more than the caller could. What a function adds is trusted rules: the
 * workflow check, the activity trail written alongside each change, and
 * aggregation that does not ship every row to the browser.
 */
const udf = new UserDataFunctions();

type Ctx = RayfinContext<UniversalAppSchema>;

/** Rows a stats or escalation scan reads at most (100-row pages). */
const SCAN_LIMIT = 5000;
const PAGE = 100;

async function actorName(ctx: Ctx): Promise<string> {
  const rows = await ctx.getDataClient().TeamMember.select(['displayName'])
    .where({ user_id: { eq: ctx.user.id } })
    .first(1)
    .execute();
  return rows[0]?.displayName ?? 'Desk member';
}

async function writeEvent(
  ctx: Ctx, ticketId: string, type: UniversalAppSchema['TicketEvent']['type'],
  fromValue: string | null, toValue: string | null, name: string,
): Promise<void> {
  await ctx.getDataClient().TicketEvent.create({
    ticketId, type, fromValue, toValue,
    actor_id: ctx.user.id, actorName: name, createdAt: new Date(),
  });
}

const TICKET_FIELDS = ['id', 'status', 'priority', 'slaPlan', 'createdAt', 'updatedAt', 'assignee_id', 'assigneeName', 'requester_id'] as const;

async function loadTicket(ctx: Ctx, id: string) {
  const rows = await ctx.getDataClient().Ticket.select([...TICKET_FIELDS])
    .where({ id: { eq: id } })
    .first(1)
    .execute();
  return rows[0] ?? null;
}

/**
 * Apply one workflow action to a ticket. The ticket update and its event are
 * two writes and are not atomic: the ticket is written first, then the event.
 */
udf.func(
  'applyTicketAction',
  async (ticketId: string, action: TicketAction, ctx: Ctx): Promise<ActionResult> => {
    const data = ctx.getDataClient();
    const t = await loadTicket(ctx, ticketId);
    if (!t) return { ok: false, error: 'Ticket not found, or you cannot see it.', eventsWritten: 0 };
    const name = await actorName(ctx);
    const now = new Date();
    const status = t.status as TicketStatus;
    let events = 0;

    if (action.kind === 'set_status') {
      if (action.to === status) return { ok: false, error: `Ticket is already ${label(status).toLowerCase()}.`, eventsWritten: 0 };
      if (!canTransition(status, action.to)) {
        return { ok: false, error: `A ticket can't move from ${label(status).toLowerCase()} to ${label(action.to).toLowerCase()}.`, eventsWritten: 0 };
      }
      const patch: Partial<UniversalAppSchema['Ticket']> = { status: action.to, updatedAt: now };
      if (action.to === 'resolved') {
        const summary = (action.resolutionSummary ?? '').trim();
        if (summary.length < 5) return { ok: false, error: 'Add a resolution summary of at least 5 characters.', eventsWritten: 0 };
        patch.resolutionSummary = summary.slice(0, 2000);
        patch.resolvedAt = now;
        patch.resolutionHours = Math.round(((now.getTime() - toDate(t.createdAt).getTime()) / HOUR_MS) * 10) / 10;
      } else if (action.to === 'closed_no_action') {
        patch.resolvedAt = now;
      }
      if (isReopen(status, action.to)) {
        patch.reopened = true;
        patch.resolvedAt = null;
        patch.resolutionHours = null;
      }
      await data.Ticket.update({ id: ticketId }, patch);
      const type = action.to === 'resolved' ? 'resolved' : isReopen(status, action.to) ? 'reopened' : 'status_changed';
      await writeEvent(ctx, ticketId, type, status, action.to, name); events++;
    } else if (action.kind === 'assign') {
      const toName = action.assigneeName?.trim() || null;
      const toId = action.assigneeId?.trim() || null;
      if ((toId ?? '') === (t.assignee_id ?? '')) return { ok: false, error: 'Ticket already has that assignee.', eventsWritten: 0 };
      await data.Ticket.update({ id: ticketId }, { assignee_id: toId, assigneeName: toName, updatedAt: now });
      await writeEvent(ctx, ticketId, 'assigned', t.assigneeName ?? null, toName ?? 'Unassigned', name); events++;
    } else if (action.kind === 'set_priority') {
      if (!TICKET_PRIORITIES.includes(action.to)) return { ok: false, error: 'Unknown priority.', eventsWritten: 0 };
      if (action.to === t.priority) return { ok: false, error: 'Ticket already has that priority.', eventsWritten: 0 };
      // The SLA target follows the priority: due time is recomputed from creation.
      const dueAt = computeDueAt(toDate(t.createdAt), action.to, t.slaPlan);
      await data.Ticket.update({ id: ticketId }, {
        priority: action.to, targetHours: slaTargetHours(action.to, t.slaPlan), dueAt, updatedAt: now,
      });
      await writeEvent(ctx, ticketId, 'priority_changed', t.priority, action.to, name); events++;
    } else if (action.kind === 'rate') {
      const score = Math.round(Number(action.score));
      if (!(score >= 1 && score <= 5)) return { ok: false, error: 'Rating must be 1 to 5.', eventsWritten: 0 };
      if (t.requester_id !== ctx.user.id) return { ok: false, error: 'Only the requester can rate a ticket.', eventsWritten: 0 };
      if (!isClosedStatus(status)) return { ok: false, error: 'Rate a ticket once it is resolved.', eventsWritten: 0 };
      await data.Ticket.update({ id: ticketId }, { csatScore: score, updatedAt: now });
      await writeEvent(ctx, ticketId, 'rated', null, String(score), name); events++;
    } else {
      return { ok: false, error: 'Unknown action.', eventsWritten: 0 };
    }

    const after = await loadTicket(ctx, ticketId);
    return {
      ok: true,
      eventsWritten: events,
      ticket: after ? {
        id: after.id, status: after.status, priority: after.priority,
        assigneeName: after.assigneeName ?? null, updatedAt: toDate(after.updatedAt).toISOString(),
      } : undefined,
    };
  },
  [],
);

async function scanTickets(ctx: Ctx, openOnly: boolean) {
  const data = ctx.getDataClient();
  const rows: {
    id: string; ref: string; status: TicketStatus; priority: TicketPriority; createdAt: Date | string; dueAt: Date | string;
    resolvedAt?: Date | string | null; resolutionHours?: number | null; csatScore?: number | null; assigneeName?: string | null; escalated: boolean | 'true' | 'false';
  }[] = [];
  let cursor: string | undefined;
  let complete = false;
  while (rows.length < SCAN_LIMIT) {
    let q = data.Ticket.select(['id', 'ref', 'status', 'priority', 'createdAt', 'dueAt', 'resolvedAt', 'resolutionHours', 'csatScore', 'assigneeName', 'escalated'])
      .orderBy({ createdAt: 'desc' });
    if (openOnly) q = q.where({ status: { in: ['open', 'in_progress', 'on_hold'] } });
    let pq = q.first(PAGE);
    if (cursor) pq = pq.after(cursor);
    const page = await pq.executePaginated();
    rows.push(...(page.items as typeof rows));
    if (!page.hasNextPage || !page.endCursor) { complete = true; break; }
    cursor = page.endCursor;
  }
  return { rows, complete };
}

/** Desk KPIs computed on the server over live tickets. */
udf.func(
  'getDeskStats',
  async (ctx: Ctx): Promise<DeskStats> => {
    const { rows, complete } = await scanTickets(ctx, false);
    return computeDeskStats(rows, new Date(), complete);
  },
  [],
);

/**
 * Escalation check: open high-priority tickets past due move to urgent, are
 * flagged as escalated and get an event. Run from the Desk page (there are no
 * background timers in v1). Urgent targets are shorter, so the due time is
 * kept as it was: escalation raises attention, not the clock.
 */
udf.func(
  'runEscalationCheck',
  async (ctx: Ctx): Promise<EscalationResult> => {
    const data = ctx.getDataClient();
    const now = new Date();
    const { rows, complete } = await scanTickets(ctx, true);
    const name = await actorName(ctx);
    const escalated: { id: string; ref: string }[] = [];
    for (const t of rows) {
      const isEscalated = t.escalated === true || t.escalated === 'true';
      if (t.priority !== 'high' || isEscalated) continue;
      if (slaState({ status: t.status, createdAt: t.createdAt, dueAt: t.dueAt }, now).state !== 'breached') continue;
      await data.Ticket.update({ id: t.id }, { priority: 'urgent', escalated: true, updatedAt: now });
      await writeEvent(ctx, t.id, 'escalated', 'high', 'urgent', name);
      escalated.push({ id: t.id, ref: t.ref });
      if (escalated.length >= 25) break;
    }
    return { checked: rows.length, escalated, complete };
  },
  [],
);

/** Create a ticket on the server so its reference, SLA target and due time come from one place. */
udf.func(
  'createTicket',
  async (input: {
    title: string; description: string; priority: TicketPriority; slaPlan: (typeof SLA_PLANS)[number];
    productArea: (typeof PRODUCT_AREAS)[number]; issueType: (typeof ISSUE_TYPES)[number];
    channel: (typeof CHANNELS)[number]; region: (typeof REGIONS)[number]; customerSegment: (typeof SEGMENTS)[number];
  }, ctx: Ctx): Promise<{ ok: boolean; id?: string; ref?: string; error?: string }> => {
    const title = input.title?.trim() ?? '';
    if (title.length < 3 || title.length > 160) return { ok: false, error: 'Title must be 3 to 160 characters.' };
    const description = (input.description ?? '').trim().slice(0, 4000);
    if (!TICKET_PRIORITIES.includes(input.priority) || !SLA_PLANS.includes(input.slaPlan) || !PRODUCT_AREAS.includes(input.productArea)
      || !ISSUE_TYPES.includes(input.issueType) || !CHANNELS.includes(input.channel) || !REGIONS.includes(input.region) || !SEGMENTS.includes(input.customerSegment)) {
      return { ok: false, error: 'One of the ticket fields has a value the desk does not know.' };
    }
    const now = new Date();
    const name = await actorName(ctx);
    const ref = makeTicketRef(now, Math.random);
    const created = await ctx.getDataClient().Ticket.create({
      ref, title, description, status: 'open', priority: input.priority, slaPlan: input.slaPlan,
      productArea: input.productArea, issueType: input.issueType, channel: input.channel, region: input.region,
      customerSegment: input.customerSegment, requester_id: ctx.user.id, requesterName: name,
      targetHours: slaTargetHours(input.priority, input.slaPlan), createdAt: now, updatedAt: now,
      dueAt: computeDueAt(now, input.priority, input.slaPlan), reopened: false, escalated: false, isDemo: false,
    });
    await writeEvent(ctx, created.id, 'created', null, 'open', name);
    return { ok: true, id: created.id, ref };
  },
  [],
);
