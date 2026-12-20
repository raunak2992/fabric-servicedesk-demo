import type { TeamMemberRecord } from '@rayfin-app/shared';
import { createContext, useContext, useEffect, useState } from 'react';

import type { DeskService, DeskUser } from '@/services/desk';

export interface DeskContextValue {
  service: DeskService;
  user: DeskUser;
  profile: TeamMemberRecord;
  /** Bumped after any write so pages can reload. */
  version: number;
  changed: () => void;
}

export const DeskContext = createContext<DeskContextValue | null>(null);

export function useDesk(): DeskContextValue {
  const v = useContext(DeskContext);
  if (!v) throw new Error('useDesk outside DeskContext');
  return v;
}

/** A clock that ticks every `ms`, so SLA timers move without reloading data. */
export function useNow(ms = 30_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), ms);
    return () => window.clearInterval(t);
  }, [ms]);
  return now;
}
