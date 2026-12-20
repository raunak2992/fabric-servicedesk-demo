import { date, entity, role, set, text, uuid } from '@microsoft/rayfin-core';
import type { TicketEventType } from '@rayfin-app/shared';

/** The activity trail. Append-only: no update or delete is granted to anyone. */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.actor_id),
})
export class TicketEvent {
  @uuid() id!: string;
  @text({ max: 64 }) ticketId!: string;
  @set('created', 'status_changed', 'assigned', 'priority_changed', 'commented', 'attached', 'resolved', 'reopened', 'rated', 'escalated') type!: TicketEventType;
  @text({ optional: true, max: 200 }) fromValue?: string;
  @text({ optional: true, max: 200 }) toValue?: string;
  @text({ max: 200 }) actor_id!: string;
  @text({ max: 120 }) actorName!: string;
  @date() createdAt!: Date;
}
