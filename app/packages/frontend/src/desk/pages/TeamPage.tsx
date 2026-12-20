import { useState } from 'react';

import { useDesk } from '../context';
import { fmtDateTime } from '../format';
import { ErrorBox, Loading } from '../ui';
import { useAsync } from '../use-async';

export function TeamPage() {
  const { service, version, changed } = useDesk();
  const team = useAsync(() => service.listTeam(), [service, version]);
  const stats = useAsync(() => service.getDeskStats(), [service, version]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string>();
  const open = new Map(stats.data?.openByAgent.map((a) => [a.name, a.count]));

  async function seed() {
    setBusy(true); setMsg(undefined);
    try { const n = await service.seedDemoTickets(40); setMsg(`Added ${n} demo tickets, marked as demo data.`); changed(); }
    catch (e) { setMsg(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  return (
    <>
      <div>
        <h1 className="sd-h1">The <b>team</b></h1>
        <p className="sd-deck">Everyone who has opened the app and set a display name. Sign-in is Fabric single sign-on, so there are no passwords here.</p>
      </div>
      {team.error && <ErrorBox error={team.error} retry={team.reload} />}
      {!team.data && !team.error && <Loading what="team" />}
      {team.data && (
        <div className="sd-scroll">
          <table className="sd-table">
            <thead><tr><th>Name</th><th>Team</th><th>Open tickets</th><th>Joined</th></tr></thead>
            <tbody>{team.data.map((m) => (
              <tr key={m.id}><td>{m.displayName}</td><td>{m.team ?? '–'}</td><td className="sd-mono">{open.get(m.displayName) ?? 0}</td><td>{fmtDateTime(m.createdAt)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <section className="sd-panel" style={{ maxWidth: 560 }}>
        <h2 className="sd-h2" style={{ margin: 0 }}>Demo data</h2>
        <p className="sd-small" style={{ margin: 0 }}>Adds 40 synthetic tickets with a spread of due times, so the SLA views have something to show. Each one is flagged as demo data.</p>
        <div><button type="button" className="sd-btn" disabled={busy} onClick={seed}>{busy ? 'Adding…' : 'Add 40 demo tickets'}</button></div>
        {msg && <div className="sd-ok" role="status">{msg}</div>}
      </section>
    </>
  );
}
