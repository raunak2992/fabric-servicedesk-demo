/**
 * Browser-safe contracts and rules shared by the data package, the frontend and
 * the mock-data script. Do not import decorated entity classes here.
 */
export * from './layout.js';
export * from './booking.js';
export * from './mock-data.js';
import type { BookingRecord, SpaceRecord } from './booking.js';

export type UniversalAppSchema = {
  Booking: BookingRecord;
  Space: SpaceRecord;
};
