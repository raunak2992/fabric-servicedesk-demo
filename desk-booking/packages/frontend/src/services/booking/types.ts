import type { BookingRecord, BookingRequest } from '@rayfin-app/shared';

export interface Me { id: string; name: string }

export interface BookingService {
  readonly mode: 'fabric' | 'preview';
  me(): Promise<Me>;
  /** Every booking on one day, all pages. */
  day(day: string): Promise<BookingRecord[]>;
  /** Your own bookings from `fromDay` on, soonest first. */
  mine(fromDay: string): Promise<BookingRecord[]>;
  /** Codes of spaces that facilities have taken out of service. */
  closed(): Promise<Set<string>>;
  /** Saves the booking or throws a BookingError. All rows are saved, or none. */
  book(req: BookingRequest): Promise<BookingRecord[]>;
  cancel(ref: string): Promise<void>;
  /** Number of mock rows you loaded. */
  mockCount(): Promise<number>;
  loadMock(onProgress: (done: number, total: number) => void): Promise<void>;
  removeMock(onProgress: (done: number, total: number) => void): Promise<void>;
}
