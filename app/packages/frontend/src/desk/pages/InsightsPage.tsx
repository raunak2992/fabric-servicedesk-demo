import { useSemanticModelQuery } from '@/hooks/use-semantic-model-query';
import { INSIGHTS_CONNECTION, insightsQueries } from '@/queries/insights';

import { useDesk } from '../context';
import { Bars, Kpi, Loading } from '../ui';
import { rowsOf, type Row } from '../insights-rows';


interface InsightsData {
  kpis: Row | undefined;
  byPriority: Row[];
  backlog: Row[];
}

/** Recorded from the live model on 20 Dec 2026 (docs/insights-queries.md). Used only in preview, where no connector exists. */
const RECORDED: InsightsData = {
  kpis: { Tickets: 100000, Resolved: 60113, Breach: 0.281, AvgRes: 45.0, CSAT: 3.2, Reopen: 0.05, Backlog: 39943 },
  byPriority: [
    { priority: 'urgent', Breach: 0.64, Tickets: 5087 }, { priority: 'high', Breach: 0.272, Tickets: 19865 },
    { priority: 'medium', Breach: 0.264, Tickets: 35313 }, { priority: 'low', Breach: 0.254, Tickets: 39735 },
  ],
  backlog: [{ year: 2022, Backlog: 9890 }, { year: 2023, Backlog: 19886 }, { year: 2024, Backlog: 29832 }, { year: 2025, Backlog: 39943 }],
};

export function InsightsPage() {
  const { service } = useDesk();
  return (
    <>
      <div className="sd-titlerow">
        <div>
          <h1 className="sd-h1">History, from the <b>semantic model</b></h1>
          <p className="sd-deck">The same app reads the Power BI model through a connector. The desk tabs show live work; this tab shows four years of history.</p>
        </div>
        <span className="sd-fx"><i>fx</i>connector: {INSIGHTS_CONNECTION}</span>
      </div>
      {service.mode === 'preview' ? (
        <>
          <div className="sd-note">Preview mode has no connector. These are the numbers the same DAX returned from the live model on 20 Dec 2026.</div>
          <InsightsView data={RECORDED} />
        </>
      ) : <LiveInsights />}
      <p className="sd-small sd-muted">Data: synthetic public Kaggle service desk dataset, 100,000 tickets, 2022 to 2025. Separate from the tickets in this app.</p>
    </>
  );
}

function LiveInsights() {
  const k = useSemanticModelQuery({ connection: INSIGHTS_CONNECTION, query: insightsQueries.kpis });
  const p = useSemanticModelQuery({ connection: INSIGHTS_CONNECTION, query: insightsQueries.breachByPriority });
  const b = useSemanticModelQuery({ connection: INSIGHTS_CONNECTION, query: insightsQueries.backlogByYear });
  const err = k.error ?? p.error ?? b.error;
  if (err) {
    return (
      <div className="sd-alert" role="alert">
        <div>The semantic model connector did not answer: {err.message}</div>
        <div className="sd-small" style={{ marginTop: 6 }}>If it says the connector is missing, add it with <code>npx rayfin connector add</code> and deploy again (see DEPLOY.md).</div>
      </div>
    );
  }
  if (k.isLoading || p.isLoading || b.isLoading) return <Loading what="model numbers" />;
  return <InsightsView data={{ kpis: rowsOf(k.data)[0], byPriority: rowsOf(p.data), backlog: rowsOf(b.data) }} />;
}

const num = (v: unknown) => (typeof v === 'number' ? v : Number(v ?? NaN));
const pct = (v: unknown) => (Number.isFinite(num(v)) ? `${(num(v) * 100).toFixed(1)}%` : '–');
const int = (v: unknown) => (Number.isFinite(num(v)) ? Math.round(num(v)).toLocaleString('en-GB') : '–');

function InsightsView({ data }: { data: InsightsData }) {
  const k = data.kpis ?? {};
  return (
    <>
      <div className="sd-kpis" aria-label="Model numbers">
        <Kpi label="Tickets" value={int(k.Tickets)} sub={`${int(k.Resolved)} resolved`} />
        <Kpi label="SLA met" value={Number.isFinite(num(k.Breach)) ? `${((1 - num(k.Breach)) * 100).toFixed(1)}%` : '–'} sub="1 minus breach rate" />
        <Kpi label="SLA breach" value={pct(k.Breach)} bad hl />
        <Kpi label="Avg resolution" value={Number.isFinite(num(k.AvgRes)) ? `${num(k.AvgRes).toFixed(1)} h` : '–'} />
        <Kpi label="CSAT" value={Number.isFinite(num(k.CSAT)) ? num(k.CSAT).toFixed(2) : '–'} sub="of 5" />
        <Kpi label="Backlog, end of period" value={int(k.Backlog)} sub={`reopen rate ${pct(k.Reopen)}`} />
      </div>
      <div className="sd-split">
        <section className="wide" aria-labelledby="bp-h">
          <h2 className="sd-h2" id="bp-h">Breach rate by priority</h2>
          <Bars hotKey="urgent" rows={data.byPriority.map((r) => ({ name: String(r.priority), value: num(r.Breach), display: pct(r.Breach) }))} />
          <p className="sd-small sd-muted">Urgent tickets breach most: the 4-hour target is the hardest to hit.</p>
        </section>
        <section className="side" aria-labelledby="bl-h">
          <h2 className="sd-h2" id="bl-h">Backlog at year end</h2>
          <Bars rows={data.backlog.map((r) => ({ name: String(r.year), value: num(r.Backlog), display: int(r.Backlog) }))} />
        </section>
      </div>
    </>
  );
}
