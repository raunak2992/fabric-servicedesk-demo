import { formatDuration, label, slaState, type SlaState, type TicketRecord } from '@rayfin-app/shared';
import type { ReactNode } from 'react';

const GLYPH: Record<SlaState, string> = { on_track: '\u25CF', at_risk: '\u25B2', breached: '\u25A0', met: '\u2713' };

/** SLA state as text plus a shape, never colour alone. */
export function SlaChip({ state }: { state: SlaState }) {
  return <span className={`sd-chip ${state}`}><span aria-hidden="true">{GLYPH[state]}</span>{label(state)}</span>;
}

export function TimeLeft({ ticket, now }: { ticket: TicketRecord; now: Date }) {
  const s = slaState(ticket, now);
  if (s.state === 'met') return <span className="sd-mono sd-muted">met</span>;
  return <span className="sd-mono" style={s.msLeft < 0 ? { color: 'var(--terracotta-text)' } : undefined}>{formatDuration(s.msLeft)}</span>;
}

export function Kpi({ label: l, value, sub, hl, bad }: { label: string; value: ReactNode; sub?: ReactNode; hl?: boolean; bad?: boolean }) {
  return (
    <div className={`sd-kpi${hl ? ' hl' : ''}`}>
      <div className="l">{l}</div>
      <div className={`v${bad ? ' bad' : ''}`}>{value}</div>
      {sub != null && <div className="s">{sub}</div>}
    </div>
  );
}

export function Bars({ rows, hotKey }: { rows: { name: string; value: number; display?: string }[]; hotKey?: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="sd-bars">
      {rows.map((r) => (
        <div className="sd-bar" key={r.name}>
          <span>{r.name}</span>
          <div className="track"><div className={`fill${r.name === hotKey ? ' hot' : ''}`} style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <span className="n">{r.display ?? r.value.toLocaleString('en-GB')}</span>
        </div>
      ))}
    </div>
  );
}

export function Loading({ what }: { what: string }) {
  return <p className="sd-skeleton" role="status">Loading {what}…</p>;
}

export function ErrorBox({ error, retry }: { error: Error; retry?: () => void }) {
  return (
    <div className="sd-alert" role="alert">
      <div>{error.message || 'Something went wrong.'}</div>
      {retry && <button type="button" className="sd-btn" style={{ marginTop: 10 }} onClick={retry}>Try again</button>}
    </div>
  );
}
