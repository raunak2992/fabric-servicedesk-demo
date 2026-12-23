import { beforeEach, describe, expect, it, vi } from 'vitest';
import { SPACES, workingDays, type BookingRecord } from '@rayfin-app/shared';

/** A stand-in data API that enforces the two unique columns and pages at 100 rows. */
const db: { rows: BookingRecord[]; spaces: { code: string; isActive: boolean }[]; seq: number } = { rows: [], spaces: [], seq: 0 };
const match = (r: object, where: Record<string, { eq: unknown }>) => Object.entries(where).every(([k, v]) => (r as Record<string, unknown>)[k] === v.eq);
function query(list: () => object[]) {
  let where = {}, after = 0;
  const q = {
    where: (w: object) => { where = w; return q; }, orderBy: () => q, first: () => q, after: (c: string) => { after = Number(c); return q; },
    execute: async () => list().filter((r) => match(r, where as never)),
    executePaginated: async () => {
      const all = list().filter((r) => match(r, where as never));
      return { items: all.slice(after, after + 100), hasNextPage: after + 100 < all.length, endCursor: String(after + 100) };
    },
  };
  return q;
}
vi.mock('@/lib/rayfin-client', () => ({
  getRayfinClient: async () => ({
    auth: { getSession: () => ({ isAuthenticated: true, user: { id: 'me', email: 'sam.jones@example.com' } }) },
    data: {
      Booking: {
        select: () => query(() => db.rows),
        create: async (d: BookingRecord) => {
          if (db.rows.some((r) => r.slotKey === d.slotKey || r.holderKey === d.holderKey)) throw new Error('constraint');
          const row = { ...d, id: String(db.seq++) };
          db.rows.push(row);
          return row;
        },
        delete: async ({ id }: { id: string }) => { db.rows = db.rows.filter((r) => r.id !== id); },
      },
      Space: { select: () => query(() => db.spaces), create: async (s: never) => { db.spaces.push(s); } },
    },
  }),
}));
import { RayfinBookingService } from './rayfin';

const day = workingDays(new Date(), 2)[1]!;
const s = new RayfinBookingService();

describe('booking against the database', () => {
  beforeEach(() => { db.rows = []; db.spaces = []; });

  it('saves a desk under a readable name', async () => {
    await s.book({ spaceCode: 'L5-W03', day, hours: [] });
    expect(db.rows).toHaveLength(1);
    expect(db.rows[0]).toMatchObject({ personName: 'Sam Jones', user_id: 'me' });
  });
  it('undoes the first hours when a later hour was just taken', async () => {
    await s.book({ spaceCode: 'L5-R1', day, hours: [11] });
    db.rows[0]!.user_id = 'other'; db.rows[0]!.personName = 'Ann';
    await expect(s.book({ spaceCode: 'L5-R1', day, hours: [10, 11] })).rejects.toMatchObject({ reason: 'space-taken', message: expect.stringContaining('Ann') });
    expect(db.rows).toHaveLength(1);
  });
  it('explains a second desk on the same day', async () => {
    await s.book({ spaceCode: 'L5-W03', day, hours: [] });
    await expect(s.book({ spaceCode: 'L5-W04', day, hours: [] })).rejects.toMatchObject({ reason: 'already-have-desk' });
  });
  it('loads mock data, reads past one page, and adds nothing the second time', async () => {
    await s.loadMock(() => {});
    const n = db.rows.length;
    expect(n).toBeGreaterThan(500);
    expect(db.spaces).toHaveLength(SPACES.length);
    expect(await s.mockCount()).toBe(n);
    await s.loadMock(() => {});
    expect(db.rows).toHaveLength(n);
    await s.book({ spaceCode: SPACES.find((x) => x.kind !== 'room' && !db.rows.some((r) => r.spaceCode === x.code && r.day === day))!.code, day, hours: [] });
    await s.removeMock(() => {});
    expect(db.rows).toHaveLength(1);
  });
  it('cancels every hour of a meeting', async () => {
    const [row] = await s.book({ spaceCode: 'L5-R1', day, hours: [10, 11] });
    await s.cancel(row!.ref);
    expect(db.rows).toHaveLength(0);
  });
});
