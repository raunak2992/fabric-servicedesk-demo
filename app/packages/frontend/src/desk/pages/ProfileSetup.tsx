import type { TeamMemberRecord } from '@rayfin-app/shared';
import { useState } from 'react';

import type { DeskService } from '@/services/desk';

/** First run: the session only carries an id and an email, so ask for a display name once. */
export function ProfileSetup({ service, email, onDone }: { service: DeskService; email: string; onDone: (p: TeamMemberRecord) => void }) {
  const [name, setName] = useState('');
  const [team, setTeam] = useState('Tier 1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(undefined);
    try { onDone(await service.saveMyProfile({ displayName: name.trim(), team })); }
    catch (err) { setError(err instanceof Error ? err.message : String(err)); setBusy(false); }
  }

  return (
    <form className="sd-panel" style={{ maxWidth: 520 }} onSubmit={save}>
      <h1 className="sd-h2" style={{ margin: 0 }}>Welcome to the desk</h1>
      <p className="sd-small" style={{ margin: 0 }}>Signed in as <span className="sd-mono">{email}</span>. Pick the name your team will see on tickets.</p>
      <div className="sd-field"><label htmlFor="p-name">Display name</label>
        <input id="p-name" className="sd-input" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} autoFocus /></div>
      <div className="sd-field"><label htmlFor="p-team">Team</label>
        <select id="p-team" className="sd-input" value={team} onChange={(e) => setTeam(e.target.value)}>
          <option>Tier 1</option><option>Tier 2</option><option>Lead</option>
        </select></div>
      {error && <div className="sd-alert" role="alert">{error}</div>}
      <div><button type="submit" className="sd-btn primary" disabled={busy || name.trim().length < 2}>{busy ? 'Saving…' : 'Start'}</button></div>
    </form>
  );
}
