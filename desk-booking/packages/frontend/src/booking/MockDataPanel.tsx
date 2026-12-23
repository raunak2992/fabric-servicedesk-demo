import { useEffect, useState } from 'react';
import type { BookingService } from '@/services/booking/types';

/** Fills an empty deployment with invented bookings, and clears them again. */
export function MockDataPanel({ service, onChanged, onClose }: { service: BookingService; onChanged: () => void; onClose: () => void }) {
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const count$ = () => service.mockCount().then(setCount, () => setFailed(true));
  useEffect(() => { service.mockCount().then(setCount, () => setFailed(true)); }, [service]);

  const run = async (label: string, job: BookingService['loadMock']) => {
    setFailed(false); setBusy(label);
    try { await job((d, t) => setBusy(`${label} ${d} of ${t}`)); } catch (e) { console.error(e); setFailed(true); }
    setBusy(null);
    await count$();
    onChanged();
  };
  return (
    <aside className="lh-sheet" aria-label="Mock data">
      <h2>Mock data</h2>
      <p>Invented people and bookings for the next ten working days, so the building does not look empty. Real bookings are never changed. A full load takes about ten minutes, because Fabric limits how fast an app may write. Keep this page open.</p>
      <p role="status">{busy ?? (count === null ? 'Counting' : `${count} mock bookings loaded`)}</p>
      {failed && <p className="lh-problem" role="alert">Not everything was saved. Run it again to pick up where it stopped.</p>}
      {service.mode === 'fabric' && (
        <>
          <button className="lh-book" disabled={!!busy} onClick={() => void run('Loading', (p) => service.loadMock(p))}>Load mock data</button>
          <button className="lh-ghost" disabled={!!busy || !count} onClick={() => void run('Removing', (p) => service.removeMock(p))}>Remove mock data</button>
        </>
      )}
      <button className="lh-link" onClick={onClose}>Close</button>
    </aside>
  );
}
