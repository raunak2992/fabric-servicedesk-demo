import { boolean, entity, int, role, set, text, uuid } from '@microsoft/rayfin-core';
import type { SpaceKind } from '@rayfin-app/shared';

/**
 * The desk and room register. The app draws the floor plan from code, and reads
 * this table to learn which spaces are out of service. It is also the dimension
 * to join bookings to in a report. App users can add missing rows (the mock data
 * loader does) but cannot change or delete them; facilities edits happen in SQL.
 */
@entity()
@role('authenticated', 'read')
@role('authenticated', 'create')
export class Space {
  @uuid() id!: string;
  @text({ max: 20, unique: true }) code!: string;
  @text({ max: 60 }) name!: string;
  @set('window', 'quiet', 'team', 'standing', 'room') kind!: SpaceKind;
  @int() level!: number;
  @int() capacity!: number;
  @int() screens!: number;
  @boolean({ default: true }) isActive!: boolean;
}
