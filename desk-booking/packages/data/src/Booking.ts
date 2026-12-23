import { boolean, date, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';
import type { SpaceKind } from '@rayfin-app/shared';

/**
 * One row per desk-day or room-hour. `slotKey` and `holderKey` are unique in the
 * SQL database, so when two people press Book at the same moment the database
 * accepts one and refuses the other. The browser check is only a courtesy.
 *
 * Everyone who can open the app sees who sits where. You can create and delete
 * only your own rows. Nobody updates a booking: to change it, cancel and rebook.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
@role('authenticated', 'delete', {
  policy: (claims, item) => claims.sub.eq(item.user_id),
})
export class Booking {
  @uuid() id!: string;
  @text({ min: 4, max: 20 }) ref!: string;
  @text({ min: 4, max: 20 }) spaceCode!: string;
  @int() level!: number;
  @set('window', 'quiet', 'team', 'standing', 'room') kind!: SpaceKind;
  @text({ min: 10, max: 10 }) day!: string;
  @int() hour!: number;
  @text({ max: 60, unique: true }) slotKey!: string;
  @text({ max: 240, unique: true }) holderKey!: string;
  @text({ max: 200 }) user_id!: string;
  @text({ min: 1, max: 120 }) personName!: string;
  @boolean({ default: false }) isDemo!: boolean;
  @date() createdAt!: Date;
}
