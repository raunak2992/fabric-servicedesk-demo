import { Booking } from './Booking.js';
import { Space } from './Space.js';
import type { UniversalAppSchema } from '@rayfin-app/shared';

/** Keep in step with `UniversalAppSchema` in @rayfin-app/shared, which types the client. */
export type { UniversalAppSchema };
export { Booking, Space };

export const schema = [Booking, Space];
