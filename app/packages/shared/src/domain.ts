/**
 * Service desk domain rules shared by the browser and the server functions.
 * Pure functions only: no Rayfin, no DOM, no clock reads (callers pass `now`).
 * SLA targets are synthetic demo rules, matching the ServiceDesk demo model.
 */

export const TICKET_STATUSES = ['open', 'in_progress', 'on_hold', 'resolved', 'closed_no_action'] as const;
export type TicketStatus = (typeof TICKET_STATUSES)[number];

export const TICKET_PRIORITIES = ['low', 'medium', 'high', 'urgent'] as const;
export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export const SLA_PLANS = ['standard', 'gold', 'platinum'] as const;
export type SlaPlan = (typeof SLA_PLANS)[number];

export const PRODUCT_AREAS = ['billing', 'login_auth', 'mobile_app', 'analytics_dashboard', 'api_integration', 'data_export', 'notifications'] as const;
export type ProductArea = (typeof PRODUCT_AREAS)[number];

export const ISSUE_TYPES = ['bug', 'how_to', 'feature_request', 'billing_problem', 'account_access', 'performance', 'security_concern', 'other'] as const;
export type IssueType = (typeof ISSUE_TYPES)[number];

export const CHANNELS = ['chat', 'email', 'in_app', 'phone_transcript', 'web_form'] as const;
export type Channel = (typeof CHANNELS)[number];

export const REGIONS = ['NA', 'EU', 'APAC', 'LATAM', 'MEA'] as const;
export type Region = (typeof REGIONS)[number];

export const SEGMENTS = ['individual', 'small_business', 'enterprise', 'education', 'non_profit'] as const;
export type CustomerSegment = (typeof SEGMENTS)[number];

export const EVENT_TYPES = ['created', 'status_changed', 'assigned', 'priority_changed', 'commented', 'attached', 'resolved', 'reopened', 'rated', 'escalated'] as const;
export type TicketEventType = (typeof EVENT_TYPES)[number];

export const SLA_STATES = ['on_track', 'at_risk', 'breached', 'met'] as const;
export type SlaState = (typeof SLA_STATES)[number];

const BASE_HOURS: Record<TicketPriority, number> = { low: 72, medium: 48, high: 24, urgent: 4 };
const PLAN_MULTIPLIER: Record<SlaPlan, number> = { standard: 1, gold: 0.75, platinum: 0.5 };

/** Fraction of the target time left below which an open ticket is "at risk". */
export const AT_RISK_FRACTION = 0.25;

export const HOUR_MS = 3_600_000;

export function slaTargetHours(priority: TicketPriority, plan: SlaPlan): number {
  return BASE_HOURS[priority] * PLAN_MULTIPLIER[plan];
}

export function computeDueAt(createdAt: Date, priority: TicketPriority, plan: SlaPlan): Date {
  return new Date(createdAt.getTime() + slaTargetHours(priority, plan) * HOUR_MS);
}

export function isClosedStatus(status: TicketStatus): boolean {
  return status === 'resolved' || status === 'closed_no_action';
}

export interface SlaInput {
  status: TicketStatus;
  createdAt: Date | string;
  dueAt: Date | string;
  resolvedAt?: Date | string | null;
}

export interface SlaView {
  state: SlaState;
  /** Milliseconds left until due; negative when overdue. For closed tickets, the margin at close. */
  msLeft: number;
  /** Fraction of target time left (0..1, negative when overdue). */
  fractionLeft: number;
  targetMs: number;
}

export function toDate(value: Date | string): Date {
  return value instanceof Date ? value : new Date(value);
}

/**
 * SLA state of one ticket at `now`.
 * met: closed on or before due. breached: closed after due, or open past due.
 * at_risk: open with less than 25% of the target time left. on_track: otherwise.
 * A closed_no_action ticket counts as met if closed in time (it left the queue).
 */
export function slaState(t: SlaInput, now: Date): SlaView {
  const created = toDate(t.createdAt).getTime();
  const due = toDate(t.dueAt).getTime();
  const targetMs = Math.max(due - created, 1);
  if (isClosedStatus(t.status)) {
    const closedAt = t.resolvedAt ? toDate(t.resolvedAt).getTime() : now.getTime();
    const msLeft = due - closedAt;
    return { state: msLeft >= 0 ? 'met' : 'breached', msLeft, fractionLeft: msLeft / targetMs, targetMs };
  }
  const msLeft = due - now.getTime();
  const fractionLeft = msLeft / targetMs;
  if (msLeft < 0) return { state: 'breached', msLeft, fractionLeft, targetMs };
  if (fractionLeft < AT_RISK_FRACTION) return { state: 'at_risk', msLeft, fractionLeft, targetMs };
  return { state: 'on_track', msLeft, fractionLeft, targetMs };
}

const TRANSITIONS: Record<TicketStatus, readonly TicketStatus[]> = {
  open: ['in_progress', 'on_hold', 'resolved', 'closed_no_action'],
  in_progress: ['on_hold', 'resolved', 'closed_no_action', 'open'],
  on_hold: ['in_progress', 'resolved', 'closed_no_action'],
  resolved: ['in_progress'],
  closed_no_action: ['open'],
};

export function allowedTransitions(status: TicketStatus): readonly TicketStatus[] {
  return TRANSITIONS[status];
}

export function canTransition(from: TicketStatus, to: TicketStatus): boolean {
  return TRANSITIONS[from].includes(to);
}

/** A move out of a closed state back into work is a reopen. */
export function isReopen(from: TicketStatus, to: TicketStatus): boolean {
  return isClosedStatus(from) && !isClosedStatus(to);
}

/** Human reference like SD-20261220-7K3Q. Not unique by construction: `id` is the key. */
export function makeTicketRef(date: Date, random: () => number): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let tail = '';
  for (let i = 0; i < 4; i++) tail += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return `SD-${y}${m}${d}-${tail}`;
}

/** Labels for UI copy, sentence case. */
export const LABELS: Record<string, string> = {
  open: 'Open', in_progress: 'In progress', on_hold: 'On hold', resolved: 'Resolved', closed_no_action: 'Closed, no action',
  low: 'Low', medium: 'Medium', high: 'High', urgent: 'Urgent',
  standard: 'Standard', gold: 'Gold', platinum: 'Platinum',
  billing: 'Billing', login_auth: 'Login and auth', mobile_app: 'Mobile app', analytics_dashboard: 'Analytics dashboard', api_integration: 'API integration', data_export: 'Data export', notifications: 'Notifications',
  bug: 'Bug', how_to: 'How to', feature_request: 'Feature request', billing_problem: 'Billing problem', account_access: 'Account access', performance: 'Performance', security_concern: 'Security concern', other: 'Other',
  chat: 'Chat', email: 'Email', in_app: 'In app', phone_transcript: 'Phone', web_form: 'Web form',
  NA: 'North America', EU: 'Europe', APAC: 'Asia Pacific', LATAM: 'Latin America', MEA: 'Middle East and Africa',
  individual: 'Individual', small_business: 'Small business', enterprise: 'Enterprise', education: 'Education', non_profit: 'Non-profit',
  on_track: 'On track', at_risk: 'At risk', breached: 'Breached', met: 'Met',
};

export function label(value: string | null | undefined): string {
  if (!value) return '';
  return LABELS[value] ?? value;
}

/** "3h 50m", "2d 06h", "-1h 20m". */
export function formatDuration(ms: number): string {
  const sign = ms < 0 ? '-' : '';
  const total = Math.floor(Math.abs(ms) / 60_000);
  const days = Math.floor(total / 1440);
  const hours = Math.floor((total % 1440) / 60);
  const mins = total % 60;
  if (days > 0) return `${sign}${days}d ${String(hours).padStart(2, '0')}h`;
  return `${sign}${hours}h ${String(mins).padStart(2, '0')}m`;
}
