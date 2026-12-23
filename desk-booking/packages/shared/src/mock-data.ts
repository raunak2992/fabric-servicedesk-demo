import { DESK_HOUR, ROOM_HOURS, holderKey, parseDay, slotKey, type BookingDraft } from './booking.js';
import { SPACES } from './layout.js';

/**
 * Deterministic mock bookings: the same day always gives the same rows, so the
 * preview, the in-app loader and the CSV files agree, and loading twice adds
 * nothing (the unique keys reject repeats). Every person is invented.
 */
const FIRST = [
  'Maya', 'Jonas', 'Priya', 'Tomas', 'Ines', 'Omar', 'Lena', 'Kofi', 'Sofia', 'Ravi', 'Elise', 'Mateo', 'Aiko', 'Femi', 'Clara', 'Idris', 'Noor', 'Pavel', 'Ruth', 'Diego',
];
const LAST = [
  'Lindqvist', 'Okafor', 'Marchetti', 'Novak', 'Banerjee', 'Duarte', 'Hoffmann', 'Osei', 'Tanaka', 'Moreau', 'Kowalski', 'Haddad', 'Eriksen', 'Silva', 'Petrov', 'Adeyemi',
];
export const PEOPLE: readonly string[] = LAST.flatMap((l) => FIRST.map((f) => `${f} ${l}`));

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export function rng(seed: string): () => number {
  let a = hash(seed);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Hybrid offices fill up midweek and empty on Friday. Index is Date.getDay(). */
const WEEKDAY_FILL = [0, 0.46, 0.68, 0.63, 0.7, 0.3, 0];
/** Window seats go first; standing desks go last. */
const KIND_PULL: Record<string, number> = { window: 1.25, quiet: 1.05, team: 0.95, standing: 0.72 };

/** `leadDays` is how many working days ahead of today the day is; later days are emptier. */
export function mockBookingsForDay(day: string, leadDays: number, loaderId: string): BookingDraft[] {
  const rand = rng(`lantern|${day}`);
  const date = parseDay(day);
  const fill = WEEKDAY_FILL[date.getDay()]! * Math.max(0.3, 1 - Math.max(0, leadDays) * 0.075);
  const people = [...PEOPLE];
  for (let i = people.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [people[i], people[j]] = [people[j]!, people[i]!];
  }
  let next = 0;
  const createdAt = new Date(date.getTime() - 3 * 86400000);
  const rows: BookingDraft[] = [];
  const add = (s: (typeof SPACES)[number], hour: number, person: string, ref: string) => {
    rows.push({
      ref, spaceCode: s.code, level: s.level, kind: s.kind, day, hour,
      slotKey: slotKey(s.code, day, hour), holderKey: holderKey(s, `mock:${person}`, day, hour),
      user_id: loaderId, personName: person, isDemo: true, createdAt,
    });
  };
  const ref = () => `MK-${Math.floor(rand() * 0xffffff).toString(16).toUpperCase().padStart(6, '0')}`;
  for (const s of SPACES) {
    if (s.kind === 'room') {
      let h = ROOM_HOURS[0]!;
      while (h <= ROOM_HOURS[ROOM_HOURS.length - 1]!) {
        const lunch = h === 12;
        const len = rand() < 0.35 ? 2 : 1;
        if (rand() < fill * (lunch ? 0.4 : 0.95)) {
          const person = people[Math.floor(rand() * people.length)]!;
          const r = ref();
          for (let k = 0; k < len && h + k <= 17; k++) add(s, h + k, person, r);
          h += len;
        } else h += 1;
      }
    } else if (rand() < fill * KIND_PULL[s.kind]! && next < people.length) {
      add(s, DESK_HOUR, people[next++]!, ref());
    }
  }
  return rows;
}
