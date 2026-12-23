import {
  BookingError, DAYS_AHEAD, buildBooking, mockBookingsForDay, newRef, toDay, workingDays,
  type BookingRecord, type BookingRequest,
} from '@rayfin-app/shared';
import type { BookingService, Me } from './types';

/**
 * Preview only: mock data held in the page and lost on reload. It applies the
 * same two unique keys as the database. Production builds never import it.
 */
export class MemoryBookingService implements BookingService {
  readonly mode = 'preview' as const;
  private rows: BookingRecord[] = [];
  private seq = 0;

  constructor(private readonly now: () => Date = () => new Date(), private readonly user: Me = { id: 'preview-user', name: 'You' }) {
    workingDays(this.now(), DAYS_AHEAD).forEach((d, i) => {
      this.rows.push(...mockBookingsForDay(d, i, 'mock-loader').map((r) => ({ ...r, id: `m${this.seq++}` })));
    });
  }
  async me() { return this.user; }
  async day(day: string) { return this.rows.filter((r) => r.day === day); }
  async mine(fromDay: string) {
    return this.rows.filter((r) => r.user_id === this.user.id && !r.isDemo && r.day >= fromDay)
      .sort((a, b) => a.day.localeCompare(b.day) || a.hour - b.hour);
  }
  async closed() { return new Set(['L3-S04']); }
  async book(req: BookingRequest) {
    const drafts = buildBooking(req, this.user, this.now(), newRef());
    for (const d of drafts) {
      if (this.rows.some((r) => r.slotKey === d.slotKey)) throw new BookingError('space-taken', 'Someone just took that slot. Pick another one.');
      if (this.rows.some((r) => r.holderKey === d.holderKey)) throw new BookingError('already-have-desk', 'You already have a desk that day.');
    }
    const saved = drafts.map((d) => ({ ...d, id: `b${this.seq++}` }));
    this.rows.push(...saved);
    return saved;
  }
  async cancel(ref: string) { this.rows = this.rows.filter((r) => !(r.ref === ref && r.user_id === this.user.id)); }
  async mockCount() { return this.rows.filter((r) => r.isDemo && r.day >= toDay(this.now())).length; }
  async loadMock() {}
  async removeMock() {}
}
