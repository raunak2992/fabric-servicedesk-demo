import { date, entity, role, text, uuid } from '@microsoft/rayfin-core';

/** A comment on a ticket. Append-only: everyone reads, you can only post as yourself. */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.author_id),
})
export class TicketComment {
  @uuid() id!: string;
  /** Ticket id as text. Deliberately not a navigation: one-way lookups only. */
  @text({ max: 64 }) ticketId!: string;
  @text({ min: 1, max: 4000 }) body!: string;
  @text({ max: 200 }) author_id!: string;
  @text({ max: 120 }) authorName!: string;
  @date() createdAt!: Date;
}
