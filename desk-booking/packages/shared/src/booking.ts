import { getSpace, type SpaceDef, type SpaceKind } from './layout.js';

/** Rooms are booked in one-hour blocks. 8 means 08:00 to 09:00. */
export const ROOM_HOURS: readonly number[] = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17];
export const DAYS_AHEAD = 10;

/**
 * One row per thing that can only happen once: a desk for a day, or a room for
 * one hour. A two-hour meeting is two rows that share `ref`.
 */
export interface BookingRecord {
  id: string;
  ref: string;
  spaceCode: string;
  level: number;
  kind: SpaceKind;
  /** Office-local calendar day, YYYY-MM-DD. Text on purpose: a datetime would shift with the viewer's time zone. */
  day: string;
  /** Start hour for a room, -1 for a desk (whole day). */
  hour: number;
  /** UNIQUE in the database. This is what stops a double booking. */
  slotKey: string;
  /** UNIQUE in the database. Stops one person holding two desks on one day. */
  holderKey: string;
  user_id: string;
  personName: string;
  isDemo: boolean;
  createdAt: Date;
}

export interface SpaceRecord {
  id: string;
  code: string;
  name: string;
  kind: SpaceKind;
  level: number;
  capacity: number;
  screens: number;
  /** Set to false in the SQL database to take a space out of service. */
  isActive: boolean;
}

export type BookingDraft = Omit<BookingRecord, 'id'>;

export const DESK_HOUR = -1;

export function slotKey(code: string, day: string, hour: number): string {
  return hour === DESK_HOUR ? `${code}|${day}` : `${code}|${day}|${String(hour).padStart(2, '0')}`;
}

/** SQL Server allows a single NULL in a unique column, so rooms get a harmless unique value instead of NULL. */
export function holderKey(space: SpaceDef, holder: string, day: string, hour: number): string {
  return space.kind === 'room' ? `room|${slotKey(space.code, day, hour)}` : `${holder}|${day}`;
}

export interface BookingRequest {
  spaceCode: string;
  day: string;
  /** Empty for a desk; one or more consecutive start hours for a room. */
  hours: number[];
}

export class BookingError extends Error {
  constructor(
    readonly reason: 'space-taken' | 'already-have-desk' | 'invalid' | 'failed',
    message: string
  ) {
    super(message);
    this.name = 'BookingError';
  }
}

export function toDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y!, m! - 1, d!);
}

/** Days the office is shut every year, as MM-DD. */
export const CLOSED_DAYS: readonly string[] = ['01-01', '12-25'];

/** The next days the office is open, starting today if it is open today. */
export function workingDays(from: Date, count: number): string[] {
  const out: string[] = [];
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  while (out.length < count) {
    const day = toDay(d);
    if (d.getDay() !== 0 && d.getDay() !== 6 && !CLOSED_DAYS.includes(day.slice(5))) out.push(day);
    d.setDate(d.getDate() + 1);
  }
  return out;
}

/** True once a room block has started, so it can no longer be booked. */
export function isPastHour(day: string, hour: number, now: Date): boolean {
  const today = toDay(now);
  return day < today || (day === today && hour <= now.getHours());
}

/** Turns a request into rows, or throws a BookingError the UI can show as is. */
export function buildBooking(
  req: BookingRequest,
  who: { id: string; name: string },
  now: Date,
  ref: string
): BookingDraft[] {
  const space = getSpace(req.spaceCode);
  if (!space) throw new BookingError('invalid', 'That space is not on the floor plan.');
  if (!workingDays(now, DAYS_AHEAD).includes(req.day)) {
    throw new BookingError('invalid', `You can book the next ${DAYS_AHEAD} working days. Pick another day.`);
  }
  let hours = [DESK_HOUR];
  if (space.kind === 'room') {
    hours = [...new Set(req.hours)].sort((a, b) => a - b);
    if (!hours.length) throw new BookingError('invalid', 'Pick at least one hour.');
    if (hours.some((h) => !ROOM_HOURS.includes(h))) throw new BookingError('invalid', 'Rooms are open 08:00 to 18:00.');
    if (hours.some((h, i) => i > 0 && h !== hours[i - 1]! + 1)) throw new BookingError('invalid', 'Pick hours that follow each other.');
    if (hours.some((h) => isPastHour(req.day, h, now))) throw new BookingError('invalid', 'That hour has already started.');
  }
  return hours.map((hour) => ({
    ref,
    spaceCode: space.code,
    level: space.level,
    kind: space.kind,
    day: req.day,
    hour,
    slotKey: slotKey(space.code, req.day, hour),
    holderKey: holderKey(space, who.id, req.day, hour),
    user_id: who.id,
    personName: who.name.slice(0, 120),
    isDemo: false,
    createdAt: now,
  }));
}

const REF_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export function newRef(random: () => number = Math.random): string {
  let s = 'LH-';
  for (let i = 0; i < 6; i++) s += REF_CHARS[Math.floor(random() * REF_CHARS.length)];
  return s;
}

export function hoursLabel(hours: number[]): string {
  if (!hours.length || hours[0] === DESK_HOUR) return 'All day';
  const sorted = [...hours].sort((a, b) => a - b);
  const f = (h: number) => `${String(h).padStart(2, '0')}:00`;
  return `${f(sorted[0]!)} to ${f(sorted[sorted.length - 1]! + 1)}`;
}

export interface SpaceStatus {
  state: 'free' | 'booked' | 'mine' | 'closed';
  /** Room hours still bookable. Empty for desks. */
  freeHours: number[];
  takenBy: Map<number, { name: string; mine: boolean }>;
}

/** Collapses a day's rows into one status per space. */
export function statusForDay(
  spaces: readonly SpaceDef[],
  rows: readonly Pick<BookingRecord, 'spaceCode' | 'hour' | 'personName' | 'user_id' | 'isDemo'>[],
  closed: ReadonlySet<string>,
  meId: string,
  day: string,
  now: Date
): Map<string, SpaceStatus> {
  const map = new Map<string, SpaceStatus>();
  for (const s of spaces) map.set(s.code, { state: 'free', freeHours: [], takenBy: new Map() });
  for (const r of rows) {
    map.get(r.spaceCode)?.takenBy.set(r.hour, { name: r.personName, mine: r.user_id === meId && !r.isDemo });
  }
  for (const s of spaces) {
    const st = map.get(s.code)!;
    const mine = [...st.takenBy.values()].some((t) => t.mine);
    if (s.kind === 'room') st.freeHours = ROOM_HOURS.filter((h) => !st.takenBy.has(h) && !isPastHour(day, h, now));
    if (closed.has(s.code)) st.state = 'closed';
    else if (mine) st.state = 'mine';
    else if (s.kind === 'room') st.state = st.freeHours.length ? 'free' : 'booked';
    else st.state = st.takenBy.size ? 'booked' : 'free';
  }
  return map;
}
