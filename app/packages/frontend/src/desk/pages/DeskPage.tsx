import { slaState, type TicketRecord } from '@rayfin-app/shared';
import { useState } from 'react';

import { useDesk, useNow } from '../context';
import { href } from '../router';
import { Bars, ErrorBox, Kpi, Loading, SlaChip, TimeLeft } from '../ui';
import { useAsync } from '../use-async';

function pct(n: number, d: number) { return d === 0 ? '–' : `${((n / d) * 100).toFixed(1)}%`; }

/** Desk: what needs attention before it breaches. */
export function DeskPage() {
  const { service, version, changed } = useDesk();
  const now = useNow();
  const stats = useAsync(() => service.getDeskStats(), [service, version]);
  const next = useAsync(
    () => service.listTickets({ status: ['open', 'in_progress', 'on_hold'], dueAfter: new Date(), sort: 'due_asc', pageSize: 8 }),
    [service, version],
  );
  const [esc, setEsc] = useState<string>();
  const [busy, setBusy] = useState(false);

  async function escalate() {
    setBusy(true); setEsc(undefined);
    try {
      const r = await service.runEscalationCheck();
      setEsc(r.escalated.length === 0
        ? `Checked ${r.checked} open tickets. Nothing to escalate.`
        : `Escalated ${r.escalated.length} high-priority breached ticket${r.escalated.length === 1 ? '' : 's'} to urgent: ${r.escalated.map((e) => e.ref).join(', ')}.`);
      changed();
    } catch (e) { setEsc(e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  }

  const s = stats.data;
  const stackTotal = s ? s.onTrack + s.atRisk + s.breachedOpen : 0;

  return (
    <>
      <div className="sd-titlerow">
        <div>
          <h1 className="sd-h1">SLA <b>today</b></h1>
          <p className="sd-deck">What breaches next, who is holding it, and how the last seven days went.</p>
        </div>
        <span className="sd-fx"><i>fx</i>at risk = open with less than 25% of target time left</span>
      </div>

      {stats.error && <ErrorBox error={stats.error} retry={stats.reload} />}
      {!s && !stats.error && <Loading what="desk numbers" />}
      {s && (
        <>
          <div className="sd-kpis" aria-label="Desk numbers">
            <Kpi label="Open" value={s.open.toLocaleString('en-GB')} sub={`${s.unassigned} unassigned`} />
            <Kpi label="At risk" value={s.atRisk} sub="under 25% time left" hl />
            <Kpi label="Breached, still open" value={s.breachedOpen} sub={`${s.breachedOpenUrgent} urgent`} bad />
            <Kpi label="SLA met, last 7 days" value={pct(s.metLast7d, s.resolvedLast7d)} sub={`${s.metLast7d} of ${s.resolvedLast7d} closed`} />
            <Kpi label="Median resolution, 7d" value={s.medianResolutionHours7d == null ? '–' : `${s.medianResolutionHours7d.toFixed(1)} h`} sub="closed in last 7 days" />
            <Kpi label="CSAT, 7d" value={s.csatAvg7d == null ? '–' : s.csatAvg7d.toFixed(2)} sub={`of 5, ${s.csatCount7d} ratings`} />
          </div>
          {!s.complete && <p className="sd-small sd-muted">Counted from the first {s.scanned.toLocaleString('en-GB')} tickets only.</p>}
        </>
      )}

      <div className="sd-split">
        <section className="wide" aria-labelledby="next-h">
          <h2 className="sd-h2" id="next-h">Next to breach</h2>
          {next.error && <ErrorBox error={next.error} retry={next.reload} />}
          {!next.data && !next.error && <Loading what="queue" />}
          {next.data && <NextTable rows={next.data.items} now={now} />}
          <p className="sd-small">Not yet breached, due soonest first.{s && s.breachedOpen > 0 ? ` ${s.breachedOpen} more are already past due: ` : ' '}<a href={href({ page: 'queue' })}>{s && s.breachedOpen > 0 ? 'see them in the queue' : 'Open the full queue'}</a>.</p>
        </section>

        <aside className="side">
          {s && (
            <section aria-labelledby="state-h">
              <h2 className="sd-h2" id="state-h">Open work by SLA state</h2>
              <div className="sd-stack" role="img" aria-label={`On track ${s.onTrack}, at risk ${s.atRisk}, breached ${s.breachedOpen}`}>
                <div style={{ flex: s.onTrack, background: 'var(--slate)' }} />
                <div style={{ flex: s.atRisk, background: 'var(--ochre)' }} />
                <div style={{ flex: s.breachedOpen, background: 'var(--terracotta)' }} />
              </div>
              <div className="sd-legend">
                <span>● On track {pct(s.onTrack, stackTotal)}</span>
                <span>▲ At risk {pct(s.atRisk, stackTotal)}</span>
                <span>■ Breached {pct(s.breachedOpen, stackTotal)}</span>
              </div>
            </section>
          )}
          {s && (
            <section aria-labelledby="agent-h">
              <h2 className="sd-h2" id="agent-h">Open work by agent</h2>
              <Bars rows={s.openByAgent.slice(0, 6).map((a) => ({ name: a.name, value: a.count }))} hotKey="Unassigned" />
            </section>
          )}
          <section className="sd-panel" aria-labelledby="esc-h">
            <h2 className="sd-h2" id="esc-h" style={{ margin: 0 }}>Escalation check</h2>
            <p className="sd-small" style={{ margin: 0 }}>A server function finds high-priority tickets past due and moves them to urgent. It runs when someone presses the button: Fabric Apps have no timers yet.</p>
            <div><button type="button" className="sd-btn hot" onClick={escalate} disabled={busy}>{busy ? 'Checking…' : 'Run escalation check'}</button></div>
            {esc && <div className="sd-ok" role="status">{esc}</div>}
          </section>
        </aside>
      </div>
    </>
  );
}

export function NextTable({ rows, now }: { rows: TicketRecord[]; now: Date }) {
  if (rows.length === 0) return <p className="sd-muted">Nothing open. Enjoy it.</p>;
  return (
    <div className="sd-scroll">
      <table className="sd-table">
        <thead><tr><th>Ticket</th><th>Title</th><th>Priority</th><th>Agent</th><th>Time left</th><th>SLA</th></tr></thead>
        <tbody>
          {rows.map((t) => (
            <tr key={t.id}>
              <td className="sd-mono"><a href={href({ page: 'ticket', id: t.id })}>{t.ref}</a></td>
              <td>{t.title}</td>
              <td>{t.priority}{t.escalated ? ' ↑' : ''}</td>
              <td>{t.assigneeName ?? <span className="sd-muted">Unassigned</span>}</td>
              <td><TimeLeft ticket={t} now={now} /></td>
              <td><SlaChip state={slaState(t, now).state} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
