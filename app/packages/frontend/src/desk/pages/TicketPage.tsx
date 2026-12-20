import {
  TICKET_PRIORITIES, allowedTransitions, formatDuration, isClosedStatus, label, slaState,
  type TicketAction, type TicketAttachmentRecord, type TicketEventRecord, type TicketPriority, type TicketRecord, type TicketStatus,
} from '@rayfin-app/shared';
import { useRef, useState } from 'react';

import { useDesk, useNow } from '../context';
import { href } from '../router';
import { fmtBytes, fmtDateTime } from '../format';
import { ErrorBox, Loading, SlaChip } from '../ui';
import { useAsync } from '../use-async';

export function TicketPage({ id }: { id: string }) {
  const { service, version } = useDesk();
  const t = useAsync(() => service.getTicket(id), [service, id, version]);
  if (t.error) return <ErrorBox error={t.error} retry={t.reload} />;
  if (!t.data && t.loading) return <Loading what="ticket" />;
  if (!t.data) return <div className="sd-alert" role="alert">No ticket with that id. <a href={href({ page: 'queue' })}>Back to the queue</a></div>;
  return <TicketView ticket={t.data} />;
}

function TicketView({ ticket: t }: { ticket: TicketRecord }) {
  const now = useNow(15_000);
  const sla = slaState(t, now);
  const elapsed = Math.min(1.25, 1 - sla.fractionLeft);
  return (
    <>
      <div className="sd-titlerow">
        <div>
          <p className="sd-mono sd-small" style={{ margin: 0 }}><a href={href({ page: 'queue' })}>Queue</a> / {t.ref}</p>
          <h1 className="sd-h1" style={{ marginTop: 8 }}>{t.title}</h1>
          <div className="sd-row" style={{ marginTop: 12 }}>
            <SlaChip state={sla.state} />
            <span className="sd-tag">{label(t.status)}</span>
            <span className="sd-tag">{label(t.priority)}{t.escalated ? ', escalated' : ''}</span>
            <span className="sd-tag">{label(t.slaPlan)} plan</span>
            {t.reopened && <span className="sd-tag">Reopened</span>}
          </div>
        </div>
      </div>

      <div className="sd-split">
        <div className="wide" style={{ display: 'flex', flexDirection: 'column', gap: 28 }}>
          <section className="sd-clock" aria-labelledby="clock-h">
            <div className="sd-row" style={{ justifyContent: 'space-between' }}>
              <h2 className="sd-h2" id="clock-h" style={{ margin: 0 }}>SLA clock</h2>
              <span className="sd-mono">{isClosedStatus(t.status)
                ? `${sla.state === 'met' ? 'closed' : 'closed late,'} ${formatDuration(Math.abs(sla.msLeft))} ${sla.msLeft >= 0 ? 'before' : 'after'} due`
                : sla.msLeft >= 0 ? `${formatDuration(sla.msLeft)} left` : `${formatDuration(-sla.msLeft)} overdue`}</span>
            </div>
            <div className="sd-clockbar" role="img" aria-label={`${Math.round(Math.min(elapsed, 1) * 100)}% of target time used`}>
              <div className={`el${elapsed >= 1 ? ' late' : ''}`} style={{ width: `${Math.min(elapsed, 1) * 100}%` }} />
              <div className="mark" title="At-risk line, 75% used" />
            </div>
            <div className="sd-row sd-small sd-muted" style={{ justifyContent: 'space-between' }}>
              <span>Opened {fmtDateTime(t.createdAt)}</span>
              <span>Target {t.targetHours} h</span>
              <span>Due {fmtDateTime(t.dueAt)}</span>
            </div>
          </section>

          <section aria-labelledby="desc-h">
            <h2 className="sd-h2" id="desc-h">Description</h2>
            <p style={{ margin: 0, lineHeight: 1.55, whiteSpace: 'pre-wrap' }}>{t.description}</p>
            <p className="sd-small sd-muted">From {t.requesterName} via {label(t.channel)}. {label(t.productArea)}, {label(t.issueType)}, {t.region}, {label(t.customerSegment)}.</p>
            {t.resolutionSummary && <div className="sd-ok"><b>Resolution:</b> {t.resolutionSummary}</div>}
          </section>

          <Comments ticketId={t.id} />
          <Attachments ticketId={t.id} />
        </div>

        <aside className="side">
          <WorkPanel ticket={t} />
          <Activity ticketId={t.id} />
        </aside>
      </div>
    </>
  );
}

function WorkPanel({ ticket: t }: { ticket: TicketRecord }) {
  const { service, user, profile, changed } = useDesk();
  const team = useAsync(() => service.listTeam(), [service]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string }>();
  const [summary, setSummary] = useState('');
  const [resolving, setResolving] = useState(false);

  async function act(action: TicketAction, done: string) {
    setBusy(true); setMsg(undefined);
    try {
      const r = await service.applyAction(t.id, action);
      if (r.ok) { setMsg({ ok: true, text: done }); setResolving(false); setSummary(''); changed(); }
      else setMsg({ ok: false, text: r.error ?? 'The server refused that change.' });
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : String(e) }); } finally { setBusy(false); }
  }

  const moves = allowedTransitions(t.status);
  const statusMove = (to: TicketStatus) => {
    if (to === 'resolved') { setResolving(true); return; }
    void act({ kind: 'set_status', to }, `Moved to ${label(to)}.`);
  };

  return (
    <section className="sd-panel" aria-labelledby="work-h">
      <h2 className="sd-h2" id="work-h" style={{ margin: 0 }}>Work this ticket</h2>
      <p className="sd-small sd-muted" style={{ margin: 0 }}>Every change goes through a server function that checks the workflow and writes the activity log.</p>

      <div className="sd-field"><span className="sd-small sd-muted">Status: {label(t.status)}</span>
        <div className="sd-row">
          {moves.map((to) => (
            <button key={to} type="button" className={`sd-btn${to === 'resolved' ? ' primary' : ''}`} disabled={busy} onClick={() => statusMove(to)}>
              {isClosedStatus(t.status) && !isClosedStatus(to) ? `Reopen (${label(to)})` : label(to)}
            </button>
          ))}
        </div></div>

      {resolving && (
        <form className="sd-field" onSubmit={(e) => { e.preventDefault(); void act({ kind: 'set_status', to: 'resolved', resolutionSummary: summary.trim() }, 'Resolved.'); }}>
          <label htmlFor="w-sum">Resolution summary (required)</label>
          <textarea id="w-sum" className="sd-input" maxLength={2000} value={summary} onChange={(e) => setSummary(e.target.value)} />
          <div className="sd-row">
            <button type="submit" className="sd-btn primary" disabled={busy || summary.trim().length < 5}>Resolve</button>
            <button type="button" className="sd-btn" onClick={() => setResolving(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="sd-field"><label htmlFor="w-assign">Agent</label>
        <div className="sd-row">
          <select id="w-assign" className="sd-input" style={{ flex: '1 1 160px', width: 'auto' }} disabled={busy || !team.data}
            value={t.assignee_id ?? ''}
            onChange={(e) => {
              const m = team.data?.find((x) => x.user_id === e.target.value);
              void act({ kind: 'assign', assigneeId: m?.user_id ?? null, assigneeName: m?.displayName ?? null }, m ? `Assigned to ${m.displayName}.` : 'Unassigned.');
            }}>
            <option value="">Unassigned</option>
            {team.data?.map((m) => <option key={m.user_id} value={m.user_id}>{m.displayName}</option>)}
          </select>
          {t.assignee_id !== profile.user_id && (
            <button type="button" className="sd-btn" disabled={busy} onClick={() => void act({ kind: 'assign', assigneeId: profile.user_id, assigneeName: profile.displayName }, 'Assigned to you.')}>Take it</button>
          )}
        </div></div>

      <div className="sd-field"><label htmlFor="w-pri">Priority</label>
        <select id="w-pri" className="sd-input" disabled={busy} value={t.priority}
          onChange={(e) => void act({ kind: 'set_priority', to: e.target.value as TicketPriority }, `Priority set to ${label(e.target.value)}. The due time moved with it.`)}>
          {TICKET_PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
        </select></div>

      {t.status === 'resolved' && t.requester_id === user.id && (
        <div className="sd-field"><span className="sd-small sd-muted">Your rating as the requester{t.csatScore != null ? `: ${t.csatScore} of 5` : ''}</span>
          <div className="sd-row">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} type="button" className={`sd-btn${t.csatScore === n ? ' primary' : ''}`} style={{ minWidth: 44, padding: 0 }} disabled={busy}
                aria-label={`Rate ${n} of 5`} onClick={() => void act({ kind: 'rate', score: n }, `Rated ${n} of 5.`)}>{n}</button>
            ))}
          </div></div>
      )}

      {msg && <div className={msg.ok ? 'sd-ok' : 'sd-alert'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</div>}
    </section>
  );
}

function Comments({ ticketId }: { ticketId: string }) {
  const { service, version, changed } = useDesk();
  const list = useAsync(() => service.listComments(ticketId), [service, ticketId, version]);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setBusy(true); setError(undefined);
    try { await service.addComment(ticketId, body.trim()); setBody(''); changed(); }
    catch (err) { setError(err instanceof Error ? err : new Error(String(err))); } finally { setBusy(false); }
  }

  return (
    <section aria-labelledby="com-h">
      <h2 className="sd-h2" id="com-h">Comments</h2>
      <div className="sd-comments">
        {list.error && <ErrorBox error={list.error} retry={list.reload} />}
        {list.data?.length === 0 && <p className="sd-muted">No comments yet.</p>}
        {list.data?.map((c) => (
          <div className="sd-comment" key={c.id}>
            <div className="sd-small"><b>{c.authorName}</b> <span className="sd-muted">{fmtDateTime(c.createdAt)}</span></div>
            <p>{c.body}</p>
          </div>
        ))}
      </div>
      <form onSubmit={add} className="sd-field" style={{ marginTop: 14 }}>
        <label htmlFor="c-body">Add a comment</label>
        <textarea id="c-body" className="sd-input" maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} />
        {error && <ErrorBox error={error} />}
        <div><button type="submit" className="sd-btn primary" disabled={busy || !body.trim()}>{busy ? 'Posting…' : 'Post comment'}</button></div>
      </form>
    </section>
  );
}

const MAX_BYTES = 10 * 1024 * 1024;

function Attachments({ ticketId }: { ticketId: string }) {
  const { service, version, changed } = useDesk();
  const list = useAsync(() => service.listAttachments(ticketId), [service, ticketId, version]);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) { setError(`${file.name} is ${fmtBytes(file.size)}. The limit is 10 MB.`); return; }
    setBusy(true); setError(undefined);
    try { await service.uploadAttachment(ticketId, file); changed(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); if (input.current) input.current.value = ''; }
  }

  async function open(a: TicketAttachmentRecord) {
    try {
      const blob = await service.downloadAttachment(a);
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url; link.download = a.fileName; link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }

  return (
    <section aria-labelledby="att-h">
      <h2 className="sd-h2" id="att-h">Attachments</h2>
      <p className="sd-small sd-muted" style={{ marginTop: 0 }}>Stored in OneLake through the app's file storage. Up to 10 MB each.</p>
      <div className="sd-files">
        {list.data?.map((a) => (
          <button type="button" className="sd-file" key={a.id} onClick={() => void open(a)}>
            <div><b>{a.fileName}</b></div>
            <div className="sd-small sd-muted">{fmtBytes(a.sizeBytes)}, {a.uploaderName}, {fmtDateTime(a.createdAt)}</div>
          </button>
        ))}
        {list.data?.length === 0 && <p className="sd-muted" style={{ margin: 0 }}>No files yet.</p>}
      </div>
      <div className="sd-row" style={{ marginTop: 12 }}>
        <label className="sd-btn" style={{ display: 'inline-flex', alignItems: 'center' }}>
          {busy ? 'Uploading…' : 'Attach a file'}
          <input ref={input} type="file" style={{ position: 'absolute', width: 1, height: 1, opacity: 0 }} disabled={busy} onChange={(e) => void upload(e.target.files?.[0])} />
        </label>
      </div>
      {error && <div className="sd-alert" role="alert" style={{ marginTop: 10 }}>{error}</div>}
    </section>
  );
}

function eventText(e: TicketEventRecord): string {
  switch (e.type) {
    case 'created': return 'opened the ticket';
    case 'status_changed': return `moved it from ${label(e.fromValue)} to ${label(e.toValue)}`;
    case 'assigned': return e.toValue ? `assigned it to ${e.toValue}` : 'unassigned it';
    case 'priority_changed': return `changed priority from ${label(e.fromValue)} to ${label(e.toValue)}`;
    case 'commented': return 'commented';
    case 'attached': return `attached ${e.toValue ?? 'a file'}`;
    case 'resolved': return 'resolved it';
    case 'reopened': return `reopened it as ${label(e.toValue)}`;
    case 'rated': return `rated it ${e.toValue} of 5`;
    case 'escalated': return `escalated it to ${label(e.toValue)} (breached)`;
    default: return e.type;
  }
}

function Activity({ ticketId }: { ticketId: string }) {
  const { service, version } = useDesk();
  const list = useAsync(() => service.listEvents(ticketId), [service, ticketId, version]);
  return (
    <section aria-labelledby="act-h">
      <h2 className="sd-h2" id="act-h">Activity</h2>
      {list.error && <ErrorBox error={list.error} retry={list.reload} />}
      <ol className="sd-trail">
        {list.data?.map((e) => (
          <li key={e.id}><b>{e.actorName}</b> {eventText(e)}<div className="sd-small sd-muted">{fmtDateTime(e.createdAt)}</div></li>
        ))}
      </ol>
    </section>
  );
}
