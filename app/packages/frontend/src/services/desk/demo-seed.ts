import {
  CHANNELS, ISSUE_TYPES, PRODUCT_AREAS, REGIONS, SEGMENTS, HOUR_MS, computeDueAt, makeTicketRef, slaTargetHours,
  type SlaPlan, type TicketPriority, type TicketRecord, type TicketStatus,
} from '@rayfin-app/shared';

/** Deterministic pseudo-random numbers so previews and tests are stable. */
export function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const TITLES = [
  'Export to CSV times out for a large workspace', 'Single sign-on loop after password reset', 'Invoice shows the wrong VAT rate',
  'Mobile app crashes on dashboard open', 'API returns 429 during nightly sync', 'How do I add a second admin?',
  'Push notifications arrive twice', 'Dashboard tiles show yesterday\u2019s data', 'Cannot change billing email',
  'Webhook retries never stop', 'Two-factor code not accepted', 'Feature request: dark mode for reports',
  'Scheduled export emails are empty', 'Role change not applied for a user', 'Report filter resets on refresh',
  'Refund not visible on statement', 'App login slow from one region', 'Data export misses the last day',
  'Suspicious sign-in alert for a service account', 'How to move a workspace to another team',
];
const PEOPLE = ['Priya Nair', 'Tom Becker', 'Aisha Khan', 'Marco Rossi', 'Yuki Tanaka', 'Sara Lindqvist', 'Daniel Okafor'];
export const DEMO_AGENTS = [
  { id: 'demo-agent-1', name: 'Dana Ruiz' }, { id: 'demo-agent-2', name: 'Omar Haddad' },
  { id: 'demo-agent-3', name: 'Lena Brandt' }, { id: 'demo-agent-4', name: 'Kofi Mensah' },
];

export interface DemoTicketOptions { now: Date; count: number; requesterId: string; seed?: number }

/**
 * Synthetic tickets spread over the last two weeks, in every SLA state.
 * Demo agents are names only: they are not real accounts.
 */
export function makeDemoTickets(opts: DemoTicketOptions): Omit<TicketRecord, 'id'>[] {
  const rnd = seeded(opts.seed ?? 20261220);
  const pick = <T,>(xs: readonly T[]) => xs[Math.floor(rnd() * xs.length)];
  const out: Omit<TicketRecord, 'id'>[] = [];
  for (let i = 0; i < opts.count; i++) {
    const priority: TicketPriority = rnd() < 0.08 ? 'urgent' : rnd() < 0.35 ? 'high' : rnd() < 0.7 ? 'medium' : 'low';
    const slaPlan: SlaPlan = rnd() < 0.6 ? 'standard' : rnd() < 0.75 ? 'gold' : 'platinum';
    const target = slaTargetHours(priority, slaPlan);
    const r = rnd();
    let status: TicketStatus = r < 0.42 ? 'resolved' : r < 0.47 ? 'closed_no_action' : r < 0.62 ? 'open' : r < 0.9 ? 'in_progress' : 'on_hold';
    const closed = status === 'resolved' || status === 'closed_no_action';
    // Open work: about 60% on track, 15% at risk, 25% breached. Closed work: about 72% met,
    // close to the 71.9% the semantic model shows for the historical data.
    const u = rnd();
    let ageH: number;
    let tookH = 0;
    if (closed) {
      tookH = target * (u < 0.72 ? 0.1 + rnd() * 0.85 : 1.05 + rnd() * 1.2);
      ageH = Math.min(tookH + rnd() * 6 * 24, 14 * 24);
      tookH = Math.min(tookH, ageH);
    } else {
      ageH = target * (u < 0.6 ? 0.05 + rnd() * 0.65 : u < 0.75 ? 0.77 + rnd() * 0.2 : 1.03 + rnd() * 1.0);
      ageH = Math.min(ageH, 14 * 24);
    }
    const createdAt = new Date(opts.now.getTime() - ageH * HOUR_MS);
    const dueAt = computeDueAt(createdAt, priority, slaPlan);
    const agent = rnd() < 0.12 && status === 'open' ? null : pick(DEMO_AGENTS);
    let resolvedAt: Date | null = null;
    let resolutionHours: number | null = null;
    if (closed) {
      resolvedAt = new Date(createdAt.getTime() + tookH * HOUR_MS);
      if (resolvedAt > opts.now) { status = 'in_progress'; resolvedAt = null; }
      else if (status === 'resolved') resolutionHours = Math.round(tookH * 10) / 10;
    }
    const requester = pick(PEOPLE);
    out.push({
      ref: makeTicketRef(createdAt, rnd), title: pick(TITLES),
      description: 'Synthetic demo ticket. Not a real customer request.',
      status, priority, slaPlan, productArea: pick(PRODUCT_AREAS), issueType: pick(ISSUE_TYPES), channel: pick(CHANNELS),
      region: pick(REGIONS), customerSegment: pick(SEGMENTS), requester_id: opts.requesterId, requesterName: requester,
      assignee_id: agent?.id ?? null, assigneeName: agent?.name ?? null, targetHours: target, createdAt,
      updatedAt: resolvedAt ?? createdAt, dueAt, resolvedAt, resolutionHours,
      resolutionSummary: status === 'resolved' ? 'Fixed and confirmed with the requester.' : null,
      reopened: false, escalated: false,
      csatScore: status === 'resolved' && rnd() < 0.6 ? Math.min(5, Math.max(1, Math.round(3.4 + rnd() * 2 - 0.5))) : null,
      isDemo: true,
    });
  }
  return out;
}
