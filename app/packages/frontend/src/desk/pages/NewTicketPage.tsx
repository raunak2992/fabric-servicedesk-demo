import {
  CHANNELS, ISSUE_TYPES, PRODUCT_AREAS, REGIONS, SEGMENTS, SLA_PLANS, TICKET_PRIORITIES, label, slaTargetHours,
} from '@rayfin-app/shared';
import { useState } from 'react';

import type { NewTicketInput } from '@/services/desk';

import { useDesk } from '../context';
import { go } from '../router';
import { ErrorBox } from '../ui';

const START: NewTicketInput = {
  title: '', description: '', priority: 'medium', slaPlan: 'standard', productArea: 'billing', issueType: 'bug',
  channel: 'web_form', region: 'EU', customerSegment: 'small_business',
};

function Select<K extends keyof NewTicketInput>({ k, text, options, form, set }: {
  k: K; text: string; options: readonly string[]; form: NewTicketInput; set: (k: K, v: NewTicketInput[K]) => void;
}) {
  return (
    <div className="sd-field"><label htmlFor={`n-${k}`}>{text}</label>
      <select id={`n-${k}`} className="sd-input" value={String(form[k])} onChange={(e) => set(k, e.target.value as NewTicketInput[K])}>
        {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
      </select></div>
  );
}

export function NewTicketPage() {
  const { service, changed } = useDesk();
  const [form, setForm] = useState<NewTicketInput>(START);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error>();
  const set = <K extends keyof NewTicketInput>(k: K, v: NewTicketInput[K]) => setForm((f) => ({ ...f, [k]: v }));
  const hours = slaTargetHours(form.priority, form.slaPlan);
  const valid = form.title.trim().length >= 4 && form.description.trim().length >= 10;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    setBusy(true); setError(undefined);
    try {
      const r = await service.createTicket({ ...form, title: form.title.trim(), description: form.description.trim() });
      changed();
      go({ page: 'ticket', id: r.id });
    } catch (err) { setError(err instanceof Error ? err : new Error(String(err))); setBusy(false); }
  }

  return (
    <>
      <div>
        <h1 className="sd-h1">New <b>ticket</b></h1>
        <p className="sd-deck">A server function sets the reference, the due time and the first activity entry.</p>
      </div>
      <form className="sd-split" onSubmit={submit}>
        <div className="wide" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="sd-field"><label htmlFor="n-title">Title (at least 4 characters)</label>
            <input id="n-title" className="sd-input" maxLength={200} value={form.title} onChange={(e) => set('title', e.target.value)} required /></div>
          <div className="sd-field"><label htmlFor="n-desc">What happened (at least 10 characters)</label>
            <textarea id="n-desc" className="sd-input" maxLength={4000} value={form.description} onChange={(e) => set('description', e.target.value)} required /></div>
          <div className="sd-grid2">
            <Select k="priority" text="Priority" options={TICKET_PRIORITIES} form={form} set={set} />
            <Select k="slaPlan" text="SLA plan" options={SLA_PLANS} form={form} set={set} />
            <Select k="productArea" text="Product area" options={PRODUCT_AREAS} form={form} set={set} />
            <Select k="issueType" text="Issue type" options={ISSUE_TYPES} form={form} set={set} />
            <Select k="channel" text="Channel" options={CHANNELS} form={form} set={set} />
            <Select k="region" text="Region" options={REGIONS} form={form} set={set} />
            <Select k="customerSegment" text="Customer segment" options={SEGMENTS} form={form} set={set} />
          </div>
          {error && <ErrorBox error={error} />}
          <div><button type="submit" className="sd-btn primary" disabled={!valid || busy}>{busy ? 'Creating…' : 'Create ticket'}</button></div>
        </div>
        <aside className="side">
          <div className="sd-clock">
            <div className="sd-small sd-muted">SLA target for this ticket</div>
            <div style={{ font: '800 44px/1 var(--serif)' }}>{hours} h</div>
            <span className="sd-fx"><i>fx</i>base({form.priority}) × plan({form.slaPlan})</span>
            <p className="sd-small" style={{ margin: 0 }}>Base hours: low 72, medium 48, high 24, urgent 4. Gold plans get 75% of that, platinum 50%. These are demo rules, not a real contract.</p>
          </div>
        </aside>
      </form>
    </>
  );
}
