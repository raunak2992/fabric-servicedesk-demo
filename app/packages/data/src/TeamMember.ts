import { date, entity, role, text, uuid } from '@microsoft/rayfin-core';

/** Desk directory. Everyone reads; you create and edit only your own row. */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
@role('authenticated', 'update', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class TeamMember {
  @uuid() id!: string;
  @text({ max: 200, unique: true }) user_id!: string;
  @text({ min: 1, max: 120 }) displayName!: string;
  @text({ optional: true, max: 80 }) team?: string;
  @date() createdAt!: Date;
}
