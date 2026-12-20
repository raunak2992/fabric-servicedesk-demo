import type { TeamMemberRecord } from '@rayfin-app/shared';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { getDeskService, isPreviewMode, type DeskService, type DeskUser } from '@/services/desk';

import { DeskContext, type DeskContextValue } from './context';
import { AboutPage } from './pages/AboutPage';
import { DeskPage } from './pages/DeskPage';
import { InsightsPage } from './pages/InsightsPage';
import { NewTicketPage } from './pages/NewTicketPage';
import { ProfileSetup } from './pages/ProfileSetup';
import { QueuePage } from './pages/QueuePage';
import { TeamPage } from './pages/TeamPage';
import { TicketPage } from './pages/TicketPage';
import { href, useRoute, type Route } from './router';
import { ErrorBox, Loading } from './ui';
import { errorText } from './use-async';

const NAV: { page: Route['page']; text: string }[] = [
  { page: 'desk', text: 'SLA today' }, { page: 'queue', text: 'Queue' }, { page: 'new', text: 'New ticket' },
  { page: 'insights', text: 'Insights' }, { page: 'team', text: 'Team' }, { page: 'about', text: 'About' },
];

export function DeskApp({ service: injected }: { service?: DeskService }) {
  const service = useMemo(() => injected ?? getDeskService(), [injected]);
  const route = useRoute();
  const [user, setUser] = useState<DeskUser>();
  const [profile, setProfile] = useState<TeamMemberRecord | null | undefined>(undefined);
  const [error, setError] = useState<Error>();
  const [version, setVersion] = useState(0);
  const changed = useCallback(() => setVersion((v) => v + 1), []);

  const [attempt, setAttempt] = useState(0);
  const load = useCallback(() => { setError(undefined); setAttempt((a) => a + 1); }, []);
  useEffect(() => {
    let live = true;
    Promise.all([service.getCurrentUser(), service.getMyProfile()]).then(
      ([u, p]) => { if (live) { setUser(u); setProfile(p); } },
      (e: unknown) => { if (live) setError(e instanceof Error ? e : new Error(errorText(e))); },
    );
    return () => { live = false; };
  }, [service, attempt]);

  const ctx: DeskContextValue | null = user && profile ? { service, user, profile, version, changed } : null;
  const active = route.page === 'ticket' ? 'queue' : route.page;

  return (
    <div className="sd-app">
      {isPreviewMode() && <div className="sd-banner" role="note">Preview mode: in-memory demo data in your browser. Nothing is saved to Fabric.</div>}
      <header className="sd-header">
        <a className="sd-brand" href={href({ page: 'desk' })}>ServiceDesk <span>Ops</span></a>
        {ctx && (
          <nav className="sd-nav" aria-label="Main">
            {NAV.map((n) => <a key={n.page} href={href({ page: n.page } as Route)} aria-current={active === n.page ? 'page' : undefined}>{n.text}</a>)}
          </nav>
        )}
        {ctx && <span className="sd-who">{ctx.profile.displayName} · {ctx.profile.team ?? 'Desk'}</span>}
      </header>
      <div className="sd-parquet" aria-hidden="true" />
      <main className="sd-main">
        {error && <ErrorBox error={error} retry={load} />}
        {!error && profile === undefined && <Loading what="your profile" />}
        {!error && user && profile === null && <ProfileSetup service={service} email={user.email} onDone={setProfile} />}
        {ctx && (
          <DeskContext.Provider value={ctx}>
            {route.page === 'desk' && <DeskPage />}
            {route.page === 'queue' && <QueuePage />}
            {route.page === 'new' && <NewTicketPage />}
            {route.page === 'ticket' && <TicketPage id={route.id} />}
            {route.page === 'insights' && <InsightsPage />}
            {route.page === 'team' && <TeamPage />}
            {route.page === 'about' && <AboutPage />}
          </DeskContext.Provider>
        )}
      </main>
      <footer className="sd-footer">
        <span>ServiceDesk Ops · a Microsoft Fabric App</span>
        <span>Synthetic demo data. Not a production system.</span>
      </footer>
    </div>
  );
}
