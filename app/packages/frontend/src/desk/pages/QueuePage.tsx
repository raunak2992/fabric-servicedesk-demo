import { TICKET_PRIORITIES, TICKET_STATUSES, label, type TicketPriority, type TicketRecord, type TicketStatus } from '@rayfin-app/shared';
import { useEffect, useState } from 'react';

import type { TicketQuery } from '@/services/desk';

import { useDesk, useNow } from '../context';
import { href } from '../router';
import { ErrorBox, Loading } from '../ui';
import { NextTable } from './DeskPage';

type StatusFilter = 'active' | TicketStatus | 'all';

export function QueuePage() {
  const { service, version } = useDesk();
  const now = useNow();
  const [status, setStatus] = useState<StatusFilter>('active');
  const [priority, setPriority] = useState<TicketPriority | 'all'>('all');
  const [assignee, setAssignee] = useState<'any' | 'me' | 'unassigned'>('any');
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<NonNullable<TicketQuery['sort']>>('due_asc');
  const [rows, setRows] = useState<TicketRecord[]>([]);
  const [cursor, setCursor] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error>();

  const query: TicketQuery = {
    status: status === 'all' ? undefined : status === 'active' ? ['open', 'in_progress', 'on_hold'] : [status],
    priority: priority === 'all' ? undefined : [priority],
    assignee, search: search.trim() || undefined, sort, pageSize: 25,
  };
  const key = JSON.stringify(query);

  useEffect(() => {
    let live = true;
    Promise.resolve().then(() => {
      if (live) { setLoading(true); setError(undefined); }
      return service.listTickets(JSON.parse(key) as TicketQuery);
    }).then(
      (p) => { if (live) { setRows(p.items); setCursor(p.nextCursor); setLoading(false); } },
      (e: unknown) => { if (live) { setError(e instanceof Error ? e : new Error(String(e))); setLoading(false); } },
    );
    return () => { live = false; };
  }, [service, key, version]);

  async function more() {
    setLoading(true);
    try {
      const p = await service.listTickets({ ...query, cursor });
      setRows((r) => [...r, ...p.items]); setCursor(p.nextCursor);
    } catch (e) { setError(e instanceof Error ? e : new Error(String(e))); } finally { setLoading(false); }
  }

  return (
    <>
      <div className="sd-titlerow">
        <div>
          <h1 className="sd-h1">The <b>queue</b></h1>
          <p className="sd-deck">Every ticket, read straight from the app's SQL database.</p>
        </div>
        <a className="sd-btn primary" style={{ display: 'inline-flex', alignItems: 'center', textDecoration: 'none' }} href={href({ page: 'new' })}>New ticket</a>
      </div>

      <form className="sd-filters" onSubmit={(e) => e.preventDefault()} aria-label="Filters">
        <div className="sd-field"><label htmlFor="f-status">Status</label>
          <select id="f-status" className="sd-input" value={status} onChange={(e) => setStatus(e.target.value as StatusFilter)}>
            <option value="active">Open, in progress, on hold</option>
            {TICKET_STATUSES.map((s) => <option key={s} value={s}>{label(s)}</option>)}
            <option value="all">All</option>
          </select></div>
        <div className="sd-field"><label htmlFor="f-pri">Priority</label>
          <select id="f-pri" className="sd-input" value={priority} onChange={(e) => setPriority(e.target.value as TicketPriority | 'all')}>
            <option value="all">All</option>
            {TICKET_PRIORITIES.map((p) => <option key={p} value={p}>{label(p)}</option>)}
          </select></div>
        <div className="sd-field"><label htmlFor="f-who">Agent</label>
          <select id="f-who" className="sd-input" value={assignee} onChange={(e) => setAssignee(e.target.value as 'any' | 'me' | 'unassigned')}>
            <option value="any">Anyone</option><option value="me">Mine</option><option value="unassigned">Unassigned</option>
          </select></div>
        <div className="sd-field"><label htmlFor="f-sort">Sort</label>
          <select id="f-sort" className="sd-input" value={sort} onChange={(e) => setSort(e.target.value as NonNullable<TicketQuery['sort']>)}>
            <option value="due_asc">Due soonest</option><option value="created_desc">Newest</option><option value="updated_desc">Recently updated</option>
          </select></div>
        <div className="sd-field" style={{ flex: '1 1 220px' }}><label htmlFor="f-q">Title contains</label>
          <input id="f-q" className="sd-input" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="e.g. invoice" /></div>
      </form>

      {error && <ErrorBox error={error} />}
      {loading && rows.length === 0 && <Loading what="tickets" />}
      {!loading || rows.length > 0 ? <NextTable rows={rows} now={now} /> : null}
      {cursor && <div><button type="button" className="sd-btn" onClick={more} disabled={loading}>{loading ? 'Loading…' : 'Load more'}</button></div>}
    </>
  );
}
