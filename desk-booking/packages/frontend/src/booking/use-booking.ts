import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookingError, DAYS_AHEAD, SPACES, statusForDay, toDay, workingDays, type BookingRecord, type BookingRequest,
} from '@rayfin-app/shared';
import type { BookingService, Me } from '@/services/booking/types';

const REFRESH_MS = 30_000;

/** Loads a day, keeps it fresh, and saves or cancels bookings. */
export function useBooking(service: BookingService) {
  const [days] = useState(() => workingDays(new Date(), DAYS_AHEAD));
  const [day, setDay] = useState(days[0]!);
  const [me, setMe] = useState<Me | null>(null);
  const [rows, setRows] = useState<{ day: string; list: BookingRecord[] } | null>(null);
  const [mine, setMine] = useState<BookingRecord[]>([]);
  const [closed, setClosed] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const wanted = useRef(day);

  const refresh = useCallback(async (d: string) => {
    try {
      const [list, own, shut, who] = await Promise.all([service.day(d), service.mine(toDay(new Date())), service.closed(), service.me()]);
      // A slower answer for a day the person has already left is dropped.
      if (wanted.current !== d) return;
      setRows({ day: d, list }); setMine(own); setClosed(shut); setMe(who); setError(null);
    } catch (e) {
      console.error(e);
      if (wanted.current === d) setError('Bookings could not be loaded. Check your connection, then try again.');
    }
  }, [service]);

  useEffect(() => {
    wanted.current = day;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading from the database is the point
    void refresh(day);
    const timer = setInterval(() => { if (!document.hidden) void refresh(day); }, REFRESH_MS);
    const onShow = () => { if (!document.hidden) void refresh(day); };
    document.addEventListener('visibilitychange', onShow);
    return () => { clearInterval(timer); document.removeEventListener('visibilitychange', onShow); };
  }, [day, refresh]);

  const loaded = rows?.day === day;
  const status = useMemo(
    () => statusForDay(SPACES, loaded ? rows.list : [], closed, me?.id ?? '', day, new Date()),
    [rows, loaded, closed, me, day]
  );

  const myDesk = mine.find((b) => b.day === day && b.kind !== 'room');

  /** `swap` gives up the desk you hold that day first, and takes it back if the new one fails. */
  const book = useCallback(async (req: BookingRequest, swap?: BookingRecord) => {
    if (swap) await service.cancel(swap.ref);
    try {
      return await service.book(req);
    } catch (e) {
      if (swap) await service.book({ spaceCode: swap.spaceCode, day: swap.day, hours: [] }).catch(() => undefined);
      throw e instanceof BookingError ? e : new BookingError('failed', 'The booking was not saved. Check your connection and try again.');
    } finally {
      await refresh(req.day);
    }
  }, [service, refresh]);

  const cancel = useCallback(async (ref: string) => {
    await service.cancel(ref);
    await refresh(wanted.current);
  }, [service, refresh]);

  return { days, day, setDay, me, mine, myDesk, status, loaded, error, book, cancel, refresh: () => refresh(wanted.current) };
}
