import { describe, expect, it } from 'vitest';
import {
  BookingError, SPACES, buildBooking, mockBookingsForDay, statusForDay, workingDays, getSpace,
} from '@rayfin-app/shared';

const now = new Date(2026, 11, 23, 9, 30);
const me = { id: 'u1', name: 'Test Person' };
const build = (spaceCode: string, day: string, hours: number[] = []) => buildBooking({ spaceCode, day, hours }, me, now, 'LH-AAAAAA');

describe('booking rules', () => {
  it('has unique space codes and nothing outside the floor', () => {
    expect(new Set(SPACES.map((s) => s.code)).size).toBe(SPACES.length);
    expect(SPACES.every((s) => Math.abs(s.x) < 22 && Math.abs(s.z) < 13)).toBe(true);
  });
  it('skips weekends and closed days', () => {
    expect(workingDays(now, 4)).toEqual(['2026-12-23', '2026-12-24', '2026-12-28', '2026-12-29']);
  });
  it('makes one row for a desk, keyed on the person and the day', () => {
    const [row, ...rest] = build('L5-W03', '2026-12-24');
    expect(rest).toHaveLength(0);
    expect(row).toMatchObject({ slotKey: 'L5-W03|2026-12-24', holderKey: 'u1|2026-12-24', hour: -1 });
  });
  it('makes one row per hour for a room, each with a unique holder key', () => {
    const rows = build('L5-R1', '2026-12-24', [11, 10]);
    expect(rows.map((r) => r.slotKey)).toEqual(['L5-R1|2026-12-24|10', 'L5-R1|2026-12-24|11']);
    expect(new Set(rows.map((r) => r.holderKey)).size).toBe(2);
  });
  it.each([
    ['a gap in the hours', 'L5-R1', '2026-12-24', [9, 11]],
    ['no hours', 'L5-R1', '2026-12-24', []],
    ['an hour that has started', 'L5-R1', '2026-12-23', [9]],
    ['an hour outside opening times', 'L5-R1', '2026-12-24', [18]],
    ['a past day', 'L5-W01', '2026-12-22', []],
    ['a weekend', 'L5-W01', '2026-12-26', []],
    ['a day too far ahead', 'L5-W01', '2027-02-01', []],
    ['an unknown space', 'L9-W01', '2026-12-24', []],
  ])('refuses %s', (_n, code, day, hours) => {
    expect(() => build(code, day, hours)).toThrow(BookingError);
  });
  it('gives the same mock day every time, with no key used twice', () => {
    const a = mockBookingsForDay('2026-12-24', 1, 'x'), b = mockBookingsForDay('2026-12-24', 1, 'x');
    expect(a).toEqual(b);
    expect(new Set(a.map((r) => r.slotKey)).size).toBe(a.length);
    expect(new Set(a.map((r) => r.holderKey)).size).toBe(a.length);
  });
  it('shows a room as free until every hour is gone, and closed spaces as closed', () => {
    const room = getSpace('L5-R1')!, desk = getSpace('L5-W01')!;
    const rows = build('L5-R1', '2026-12-24', [10]).map((r) => ({ ...r, user_id: 'other' }));
    const st = statusForDay([room, desk], rows, new Set(['L5-W01']), 'u1', '2026-12-24', now);
    expect(st.get('L5-R1')).toMatchObject({ state: 'free' });
    expect(st.get('L5-R1')!.freeHours).not.toContain(10);
    expect(st.get('L5-W01')!.state).toBe('closed');
  });
  it('does not treat mock rows you loaded as your own', () => {
    const row = { ...mockBookingsForDay('2026-12-24', 1, 'u1')[0]! };
    const st = statusForDay([getSpace(row.spaceCode)!], [row], new Set(), 'u1', '2026-12-24', now);
    expect(st.get(row.spaceCode)!.state).not.toBe('mine');
  });
});
