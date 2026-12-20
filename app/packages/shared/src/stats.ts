import { HOUR_MS, isClosedStatus, slaState, toDate, type TicketStatus } from './domain.js';
import type { DeskStats } from './records.js';

export interface StatsTicket {
  status: TicketStatus;
  createdAt: Date | string;
  dueAt: Date | string;
  resolvedAt?: Date | string | null;
  resolutionHours?: number | string | null;
  csatScore?: number | string | null;
  assigneeName?: string | null;
  priority: string;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Desk KPIs over live tickets at `now`. Pure: the caller supplies every row it scanned. */
export function computeDeskStats(tickets: StatsTicket[], now: Date, complete: boolean): DeskStats {
  const weekAgo = now.getTime() - 7 * 24 * HOUR_MS;
  let open = 0, unassigned = 0, atRisk = 0, breachedOpen = 0, breachedOpenUrgent = 0, onTrack = 0;
  let resolvedLast7d = 0, metLast7d = 0;
  const resHours: number[] = [];
  const csat: number[] = [];
  const byAgent = new Map<string, number>();
  for (const t of tickets) {
    const sla = slaState(t, now);
    if (!isClosedStatus(t.status)) {
      open++;
      const name = t.assigneeName?.trim() ? t.assigneeName.trim() : 'Unassigned';
      if (name === 'Unassigned') unassigned++;
      byAgent.set(name, (byAgent.get(name) ?? 0) + 1);
      if (sla.state === 'breached') {
        breachedOpen++;
        if (t.priority === 'urgent') breachedOpenUrgent++;
      } else if (sla.state === 'at_risk') atRisk++;
      else onTrack++;
    } else if (t.status === 'resolved' && t.resolvedAt && toDate(t.resolvedAt).getTime() >= weekAgo) {
      resolvedLast7d++;
      if (sla.state === 'met') metLast7d++;
      const h = Number(t.resolutionHours);
      if (Number.isFinite(h)) resHours.push(h);
      const c = Number(t.csatScore);
      if (t.csatScore != null && Number.isFinite(c)) csat.push(c);
    }
  }
  const openByAgent = [...byAgent.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => (a.name === 'Unassigned' ? 1 : b.name === 'Unassigned' ? -1 : b.count - a.count));
  return {
    open, unassigned, atRisk, breachedOpen, breachedOpenUrgent, onTrack,
    resolvedLast7d, metLast7d,
    medianResolutionHours7d: median(resHours),
    csatAvg7d: csat.length ? csat.reduce((a, b) => a + b, 0) / csat.length : null,
    csatCount7d: csat.length,
    openByAgent,
    scanned: tickets.length,
    complete,
    computedAt: now.toISOString(),
  };
}
