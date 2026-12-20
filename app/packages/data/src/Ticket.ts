import { boolean, date, decimal, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';
import type {
  Channel, CustomerSegment, IssueType, ProductArea, Region, SlaPlan, TicketPriority, TicketStatus,
} from '@rayfin-app/shared';

/**
 * A service desk ticket. Every desk member (anyone who can run the app) reads
 * and works every ticket: there is no server-side split between requesters and
 * agents in v1, and the About page says so. Creating a ticket stamps the caller
 * as requester; nobody can delete a ticket.
 * Every @text has an explicit max (MSSQL would otherwise use NVARCHAR(MAX)).
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.requester_id),
})
@role('authenticated', 'update')
export class Ticket {
  @uuid() id!: string;
  @text({ min: 3, max: 20 }) ref!: string;
  @text({ min: 3, max: 160 }) title!: string;
  @text({ max: 4000 }) description!: string;
  @set('open', 'in_progress', 'on_hold', 'resolved', 'closed_no_action') status!: TicketStatus;
  @set('low', 'medium', 'high', 'urgent') priority!: TicketPriority;
  @set('standard', 'gold', 'platinum') slaPlan!: SlaPlan;
  @set('billing', 'login_auth', 'mobile_app', 'analytics_dashboard', 'api_integration', 'data_export', 'notifications') productArea!: ProductArea;
  @set('bug', 'how_to', 'feature_request', 'billing_problem', 'account_access', 'performance', 'security_concern', 'other') issueType!: IssueType;
  @set('chat', 'email', 'in_app', 'phone_transcript', 'web_form') channel!: Channel;
  @set('NA', 'EU', 'APAC', 'LATAM', 'MEA') region!: Region;
  @set('individual', 'small_business', 'enterprise', 'education', 'non_profit') customerSegment!: CustomerSegment;
  @text({ max: 200 }) requester_id!: string;
  @text({ max: 120 }) requesterName!: string;
  @text({ optional: true, max: 200 }) assignee_id?: string;
  @text({ optional: true, max: 120 }) assigneeName?: string;
  @decimal() targetHours!: number;
  @date() createdAt!: Date;
  @date() updatedAt!: Date;
  @date() dueAt!: Date;
  @date({ optional: true }) resolvedAt?: Date;
  @decimal({ optional: true }) resolutionHours?: number;
  @text({ optional: true, max: 2000 }) resolutionSummary?: string;
  @boolean({ default: false }) reopened!: boolean;
  @boolean({ default: false }) escalated!: boolean;
  @int({ optional: true }) csatScore?: number;
  @boolean({ default: false }) isDemo!: boolean;
}
