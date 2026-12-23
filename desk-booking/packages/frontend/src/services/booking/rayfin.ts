import {
  BookingError, DAYS_AHEAD, SPACES, buildBooking, mockBookingsForDay, newRef, workingDays,
  type BookingDraft, type BookingRecord, type BookingRequest,
} from '@rayfin-app/shared';
import { getRayfinClient } from '@/lib/rayfin-client';
import type { BookingService, Me } from './types';

const FIELDS = ['id', 'ref', 'spaceCode', 'level', 'kind', 'day', 'hour', 'slotKey', 'holderKey', 'user_id', 'personName', 'isDemo', 'createdAt'] as const;
const PAGE = 500;

/** The wire can carry dates and booleans as strings (rayfin-data docs, "Projected result types"). */
function normalize(r: unknown): BookingRecord {
  const x = r as BookingRecord & { isDemo: boolean | string; createdAt: Date | string };
  return { ...x, isDemo: String(x.isDemo) === 'true', createdAt: new Date(x.createdAt), hour: Number(x.hour), level: Number(x.level) };
}

const wait = (ms: number) => new Promise<void>((resolve) => { setTimeout(resolve, ms); });

/**
 * Fabric stops answering a user who sends too many data calls in a short time. On 23 Dec 2026 a full-speed load
 * (about 28 calls a second) was cut off after about 950 rows, and reads failed too for some minutes.
 * So bulk work starts one call every `PACE_MS`, and all of it pauses when a call fails.
 */
const PACE_MS = 200;
const PAUSES_MS = [15_000, 60_000, 120_000];

async function paced<T>(items: T[], run: (item: T) => Promise<unknown>, onProgress: (done: number, total: number) => void) {
  const SIZE = 4;
  let next = 0, done = 0, slot = 0, pausedUntil = 0;
  const turn = async () => {
    for (;;) {
      const now = Date.now();
      const at = Math.max(now, slot, pausedUntil);
      if (at === now) { slot = now + PACE_MS; return; }
      await wait(at - now);
    }
  };
  let stopped = false;
  await Promise.all(Array.from({ length: SIZE }, async () => {
    while (!stopped && next < items.length) {
      const item = items[next++]!;
      for (let attempt = 0; ; attempt++) {
        await turn();
        try { await run(item); break; } catch (cause) {
          const pause = PAUSES_MS[attempt];
          if (pause === undefined || stopped) { stopped = true; throw cause; }
          pausedUntil = Math.max(pausedUntil, Date.now() + pause);
        }
      }
      onProgress(++done, items.length);
    }
  }));
}

/** BookingService over the deployed Fabric app's SQL database, through its generated GraphQL API. */
export class RayfinBookingService implements BookingService {
  readonly mode = 'fabric' as const;

  async me(): Promise<Me> {
    const session = (await getRayfinClient()).auth.getSession() as { isAuthenticated?: boolean; user?: { id: string; email?: string } | null };
    if (!session.isAuthenticated || !session.user) throw new Error('You are not signed in. Reload the app to sign in with Fabric.');
    const local = (session.user.email ?? '').split('@')[0] ?? '';
    const name = local.replace(/\d+$/, '').split(/[._-]+/).filter(Boolean).map((p) => p[0]!.toUpperCase() + p.slice(1)).join(' ');
    return { id: session.user.id, name: name || 'Colleague' };
  }

  private async all(where: Record<string, unknown>): Promise<BookingRecord[]> {
    const c = await getRayfinClient();
    const out: BookingRecord[] = [];
    let after: string | undefined;
    for (;;) {
      let q = c.data.Booking.select([...FIELDS]).where(where as never).orderBy({ slotKey: 'asc' }).first(PAGE);
      if (after) q = q.after(after);
      const page = await q.executePaginated();
      out.push(...page.items.map(normalize));
      if (!page.hasNextPage || !page.endCursor) return out;
      after = page.endCursor;
    }
  }

  day(day: string) { return this.all({ day: { eq: day } }); }

  async mine(fromDay: string) {
    const me = await this.me();
    // Past days are dropped here so the query does not lean on range filters over a text column.
    const rows = await this.all({ user_id: { eq: me.id }, isDemo: { eq: false } });
    return rows.filter((r) => r.day >= fromDay).sort((a, b) => a.day.localeCompare(b.day) || a.hour - b.hour);
  }

  async closed() {
    const rows = await (await getRayfinClient()).data.Space.select(['code']).where({ isActive: { eq: false } }).first(PAGE).execute();
    return new Set(rows.map((r) => r.code));
  }

  async book(req: BookingRequest): Promise<BookingRecord[]> {
    const c = await getRayfinClient(), me = await this.me();
    const drafts = buildBooking(req, me, new Date(), newRef());
    const saved: BookingRecord[] = [];
    for (const d of drafts) {
      try {
        const row = await c.data.Booking.create(d);
        saved.push({ ...d, id: row.id });
      } catch (cause) {
        // There is no multi-row transaction in the data API, so undo what was saved.
        for (const s of saved) await c.data.Booking.delete({ id: s.id }).catch(() => undefined);
        throw await this.explain(d, cause);
      }
    }
    return saved;
  }

  /** Asks the database which key was already used, instead of reading the error text. */
  private async explain(d: BookingDraft, cause: unknown): Promise<BookingError> {
    try {
      const [slot] = await this.all({ slotKey: { eq: d.slotKey } });
      if (slot) return new BookingError('space-taken', `${slot.personName} just took that slot. Pick another one.`);
      const [held] = await this.all({ holderKey: { eq: d.holderKey } });
      if (held) return new BookingError('already-have-desk', `You already have ${held.spaceCode} that day.`);
    } catch { /* fall through to the general message */ }
    console.error('Booking failed', cause);
    return new BookingError('failed', 'The booking was not saved. Check your connection and try again.');
  }

  async cancel(ref: string) {
    const c = await getRayfinClient(), me = await this.me();
    for (const r of await this.all({ ref: { eq: ref }, user_id: { eq: me.id } })) await c.data.Booking.delete({ id: r.id });
  }

  private async mockRows() {
    const me = await this.me();
    return this.all({ user_id: { eq: me.id }, isDemo: { eq: true } });
  }
  async mockCount() { return (await this.mockRows()).length; }

  async loadMock(onProgress: (done: number, total: number) => void) {
    const c = await getRayfinClient(), me = await this.me();
    const spaces = await c.data.Space.select(['code']).first(PAGE).execute();
    const haveSpace = new Set(spaces.map((s) => s.code));
    const days = workingDays(new Date(), DAYS_AHEAD);
    const have = new Set<string>();
    for (const d of days) for (const r of await this.day(d)) { have.add(r.slotKey); have.add(r.holderKey); }
    const jobs: (() => Promise<unknown>)[] = [
      ...SPACES.filter((s) => !haveSpace.has(s.code)).map((s) => () =>
        c.data.Space.create({ code: s.code, name: s.name, kind: s.kind, level: s.level, capacity: s.capacity, screens: s.screens, isActive: true })
          .catch(async (cause) => {
            // Already there: the row was saved and only the answer was lost.
            const [there] = await c.data.Space.select(['code']).where({ code: { eq: s.code } }).first(1).execute();
            if (!there) throw cause;
          })),
      ...days.flatMap((d, i) => mockBookingsForDay(d, i, me.id))
        .filter((r) => !have.has(r.slotKey) && !have.has(r.holderKey))
        .map((r) => () => c.data.Booking.create(r).catch(async (cause) => {
          // Saved but the answer was lost, or someone booked it meanwhile. Either way there is nothing to add.
          const there = (await this.all({ slotKey: { eq: r.slotKey } })).length || (await this.all({ holderKey: { eq: r.holderKey } })).length;
          if (!there) throw cause;
        })),
    ];
    await paced(jobs, (job) => job(), onProgress);
  }

  async removeMock(onProgress: (done: number, total: number) => void) {
    const c = await getRayfinClient();
    await paced(await this.mockRows(), (r) => c.data.Booking.delete({ id: r.id }), onProgress);
  }
}
