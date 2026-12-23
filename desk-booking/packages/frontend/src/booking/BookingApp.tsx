import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BookingError, FLOORS, KINDS, KIND_LABEL, ROOM_HOURS, SPACES, describeSpace, getSpace, hoursLabel, isPastHour, parseDay, spacesOnFloor,
  type BookingRecord, type SpaceDef, type SpaceKind, type SpaceStatus,
} from '@rayfin-app/shared';
import type { OfficeScene, Hover, View } from '@/scene/office-scene';
import { KIND_COLOR } from '@/scene/palette';
import type { BookingService } from '@/services/booking/types';
import { useBooking } from './use-booking';
import { MockDataPanel } from './MockDataPanel';
import './booking.css';

const longDay = (d: string) => parseDay(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
const shortDay = (d: string) => parseDay(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Bars drawn from the booking reference, so each pass looks different. Decorative, not scannable. */
function PassBars({ code }: { code: string }) {
  const bars = [...code.repeat(5)].map((ch, i) => 1 + ((ch.charCodeAt(0) * (i + 3)) % 4));
  let x = 0;
  const rects = bars.map((w, i) => { const r = <rect key={i} x={x} width={w} height="30" />; x += w + 1.6; return r; });
  return <svg className="pass-bars" viewBox={`0 0 ${x} 30`} preserveAspectRatio="none" aria-hidden="true">{rects}</svg>;
}

export function BookingApp({ service, notice }: { service: BookingService; notice?: ReactNode }) {
  const b = useBooking(service);
  const { day, status, loaded } = b;
  const [view, setView] = useState<View>({ at: 'building' });
  const [arrived, setArrived] = useState(true);
  const [hover, setHover] = useState<Hover>(null);
  const [kinds, setKinds] = useState<ReadonlySet<SpaceKind> | null>(null);
  const [hours, setHours] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [pass, setPass] = useState<BookingRecord[] | null>(null);
  const [sheet, setSheet] = useState<'mine' | 'mock' | 'list' | null>(null);
  const [sceneState, setSceneState] = useState<'loading' | 'ready' | 'none'>('loading');

  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<OfficeScene | null>(null);
  const tip = useRef<HTMLDivElement>(null);
  const go = useCallback((v: View) => {
    setView(v); setArrived(!scene.current); setHours([]); setProblem(null); setPass(null); setHover(null);
    setSheet((s) => (s === 'list' && v.at === 'floor' ? s : null));
    scene.current?.go(v);
  }, []);
  const pick = useCallback((h: Exclude<Hover, null>) => {
    if (h.type === 'floor') go({ at: 'floor', level: h.level });
    else go({ at: 'space', code: h.code });
  }, [go]);
  const pickRef = useRef(pick);
  useEffect(() => { pickRef.current = pick; }, [pick]);

  useEffect(() => {
    let dead = false;
    void (async () => {
      try {
        const [{ OfficeScene }] = await Promise.all([
          import('@/scene/office-scene'),
          Promise.all(['800 40px', '600 40px', '500 40px'].map((f) => document.fonts.load(`${f} "Archivo Variable"`))).catch(() => undefined),
        ]);
        if (dead || !canvas.current) return;
        scene.current = new OfficeScene(canvas.current, {
          onHover: setHover,
          onPick: (h) => pickRef.current(h),
          onArrive: () => setArrived(true),
          onAnchor: (x, y) => {
            const el = tip.current;
            if (!el) return;
            const w = el.offsetWidth, h = el.offsetHeight;
            const left = x + 22 + w > innerWidth - 12 ? x - w - 22 : x + 22;
            el.style.transform = `translate(${Math.max(12, left)}px, ${Math.min(Math.max(12, y - h / 2), innerHeight - h - 12)}px)`;
          },
        }, reduced());
        setSceneState('ready');
      } catch (e) {
        console.error('3D view unavailable', e);
        if (!dead) { setSceneState('none'); setArrived(true); }
      }
    })();
    return () => { dead = true; scene.current?.dispose(); scene.current = null; };
  }, []);

  useEffect(() => { if (sceneState === 'ready') scene.current?.setStatus(status, kinds); }, [status, kinds, sceneState]);

  const space = view.at === 'space' ? getSpace(view.code)! : null;
  const spaceStatus = space ? status.get(space.code)! : null;
  const passHere = pass && space && pass[0]!.spaceCode === space.code ? pass : null;

  useEffect(() => {
    if (!space || sceneState !== 'ready') return;
    const line2 = !loaded ? 'Checking' : spaceStatus!.state === 'mine' ? 'Yours' : spaceStatus!.state === 'free' ? 'Free' : 'Not available';
    scene.current?.setSign(space.name, shortDay(day), space.kind === 'room' && spaceStatus!.state === 'free' ? `${spaceStatus!.freeHours.length} h still free` : line2, KIND_COLOR[space.kind]);
  }, [space, spaceStatus, day, sceneState, loaded]);

  const freeByKind = useMemo(() => {
    const m = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<SpaceKind, number>;
    for (const s of view.at === 'floor' ? spacesOnFloor(view.level) : SPACES) if (status.get(s.code)?.state === 'free') m[s.kind]++;
    return m;
  }, [status, view]);
  const freeOnFloor = (level: number, room: boolean) => spacesOnFloor(level).filter((s) => (s.kind === 'room') === room && status.get(s.code)?.state === 'free').length;
  const peopleIn = SPACES.filter((s) => s.kind !== 'room' && ['booked', 'mine'].includes(status.get(s.code)!.state)).length;

  const step = view.at === 'building' ? 1 : view.at === 'floor' ? 2 : passHere ? 4 : 3;
  const level = view.at === 'floor' ? view.level : space?.level;
  const floor = FLOORS.find((f) => f.level === level);

  const confirm = async (swap?: BookingRecord) => {
    if (!space || saving) return;
    setSaving(true); setProblem(null);
    try {
      setPass(await b.book({ spaceCode: space.code, day, hours }, swap));
      setHours([]);
    } catch (e) {
      setProblem(e instanceof BookingError ? e.message : 'The booking was not saved. Try again.');
      setHours([]);
    } finally { setSaving(false); }
  };

  /** Nearest room on the same floor that still has a free hour. */
  const nextRoom = space && space.kind !== 'room'
    ? spacesOnFloor(space.level).filter((s) => s.kind === 'room' && status.get(s.code)?.state === 'free')
      .sort((p, q) => Math.hypot(p.x - space.x, p.z - space.z) - Math.hypot(q.x - space.x, q.z - space.z))[0]
    : undefined;

  const toggleKind = (k: SpaceKind) => setKinds((cur) => (cur?.has(k) && cur.size === 1 ? null : new Set([k])));
  const back = () => go(view.at === 'space' ? { at: 'floor', level: space!.level } : { at: 'building' });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (sheet) setSheet(null);
      else if (view.at !== 'building') back();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  });

  return (
    <div className="lh" data-view={view.at} data-settled={arrived && loaded && sceneState !== 'loading'}>
      <canvas ref={canvas} className="lh-canvas" aria-hidden="true" />
      {sceneState === 'loading' && <p className="lh-loading">Opening Lantern House</p>}

      <header className="lh-top">
        <button className="lh-brand" onClick={() => go({ at: 'building' })} aria-label="Lantern House, show the whole building">
          <strong>Lantern House</strong>
          <span>{longDay(day)}</span>
        </button>
        <ol className="lh-steps" aria-label="Booking steps">
          {['Pick a floor', 'Pick your space', 'Book'].map((label, i) => (
            <li key={label} data-state={step > i + 1 ? 'done' : step === i + 1 ? 'now' : 'next'} aria-current={step === i + 1 ? 'step' : undefined}>
              <i aria-hidden="true">{step > i + 1 ? '✓' : i + 1}</i><span>{label}</span>
            </li>
          ))}
        </ol>
        <div className="lh-actions">
          <span className="lh-chip" role="status">{loaded ? `${plural(peopleIn, 'person', 'people')} in` : 'Loading bookings'}</span>
          <button className="lh-pill" onClick={() => setSheet(sheet === 'mine' ? null : 'mine')} aria-expanded={sheet === 'mine'}>
            My bookings{b.mine.length ? ` (${new Set(b.mine.map((r) => r.ref)).size})` : ''}
          </button>
        </div>
      </header>

      {b.error && <div className="lh-alert" role="alert">{b.error} <button onClick={() => void b.refresh()}>Try again</button></div>}

      {view.at !== 'space' && (
        <aside className="lh-key" aria-label="Free spaces by type">
          <h2>{view.at === 'floor' ? `Free on level ${view.level}` : 'Free in the building'}</h2>
          {KINDS.map((k) => (
            <button key={k} aria-pressed={!!kinds?.has(k)} data-dim={kinds ? !kinds.has(k) : false} onClick={() => toggleKind(k)}>
              <i style={{ background: KIND_COLOR[k] }} />{KIND_LABEL[k]}<b>{loaded ? freeByKind[k] : ''}</b>
            </button>
          ))}
          <p><i className="taken" />Booked</p>
        </aside>
      )}

      {view.at === 'building' && (
        <>
          <nav className="lh-floors" aria-label="Floors">
            {FLOORS.map((f) => (
              <button key={f.level} data-hot={hover?.type === 'floor' && hover.level === f.level}
                onClick={() => go({ at: 'floor', level: f.level })}
                onPointerEnter={() => scene.current?.pointAtFloor(f.level)} onPointerLeave={() => scene.current?.pointAtFloor(null)}
                onFocus={() => scene.current?.pointAtFloor(f.level)} onBlur={() => scene.current?.pointAtFloor(null)}>
                <b>{f.level}</b><span>{f.name}<small>{loaded ? `${plural(freeOnFloor(f.level, false), 'desk')}, ${plural(freeOnFloor(f.level, true), 'room')} free` : ''}</small></span>
              </button>
            ))}
          </nav>
          <p className="lh-hint">Point at a floor, then click to fly in</p>
        </>
      )}

      {view.at !== 'space' && (
        <div className="lh-days" role="group" aria-label="Day">
          {b.days.map((d) => (
            <button key={d} aria-pressed={d === day} onClick={() => b.setDay(d)} aria-label={longDay(d)}>
              <span>{parseDay(d).toLocaleDateString('en-GB', { weekday: 'short' })}</span><b>{parseDay(d).getDate()}</b>
              {b.mine.some((m) => m.day === d) && <i title="You have a booking" />}
            </button>
          ))}
        </div>
      )}

      {view.at === 'floor' && floor && (
        <div className="lh-dock">
          <div><b className="num">{floor.level}</b><span><strong>{floor.name}</strong><small>{floor.blurb}</small></span></div>
          <span className="lh-dock-free">{loaded ? `${plural(freeOnFloor(floor.level, false), 'desk')} and ${plural(freeOnFloor(floor.level, true), 'room')} free` : 'Loading'}</span>
          <button className="lh-link" onClick={() => setSheet(sheet === 'list' ? null : 'list')} aria-expanded={sheet === 'list'}>Show as a list</button>
          <button className="lh-link" onClick={back}>Back to the building</button>
        </div>
      )}

      {hover && arrived && view.at !== 'space' && <div ref={tip} className="lh-tip"><Tip hover={hover} status={status} freeOnFloor={freeOnFloor} loaded={loaded} /></div>}

      {space && spaceStatus && (
        <section className="lh-panel" data-show={arrived} aria-label={`${space.name}, ${KIND_LABEL[space.kind]}`}>
          <SpaceDetails space={space} day={day} />
          {passHere ? (
            <>
              <div className="lh-pass" role="status">
                <p>{service.mode === 'preview' ? 'Preview pass' : 'Day pass'}</p>
                <h3>You’re in!</h3>
                <span>{longDay(day)}</span>
                <span>{space.name}, {hoursLabel(passHere.map((r) => r.hour))}</span>
                <PassBars code={passHere[0]!.ref} />
                <small>{passHere[0]!.ref}</small>
              </div>
              {nextRoom && <button className="lh-ghost" onClick={() => go({ at: 'space', code: nextRoom.code })}>Add a meeting room: {nextRoom.name}, seats {nextRoom.capacity}</button>}
            </>
          ) : (
            <Booker space={space} st={spaceStatus} day={day} hours={hours} setHours={(h) => { setHours(h); setProblem(null); }} saving={saving} loaded={loaded}
              myDesk={b.myDesk} mine={b.mine} onBook={confirm} onCancel={(ref) => { setProblem(null); void b.cancel(ref); }} />
          )}
          {problem && <p className="lh-problem" role="alert">{problem}</p>}
          <button className="lh-link" onClick={back}>{passHere ? `Back to level ${space.level}` : 'Change space'}</button>
          <button className="lh-link" onClick={() => go({ at: 'building' })}>Back to the building</button>
        </section>
      )}
      {space && arrived && sceneState === 'ready' && <p className="lh-hint">Drag to look around</p>}

      {sheet === 'list' && view.at === 'floor' && (
        <aside className="lh-sheet" aria-label={`Spaces on level ${view.level}`}>
          <h2>Free on level {view.level}, {shortDay(day)}</h2>
          {KINDS.map((k) => {
            const list = spacesOnFloor(view.level).filter((s) => s.kind === k && status.get(s.code)?.state === 'free');
            return list.length > 0 && (
              <div key={k}><h3><i style={{ background: KIND_COLOR[k] }} />{KIND_LABEL[k]}</h3>
                <div className="lh-codes">{list.map((s) => <button key={s.code} onClick={() => go({ at: 'space', code: s.code })}>{s.kind === 'room' ? s.name : s.code.split('-')[1]}</button>)}</div>
              </div>
            );
          })}
          <button className="lh-link" onClick={() => setSheet(null)}>Close the list</button>
        </aside>
      )}

      {sheet === 'mine' && (
        <aside className="lh-sheet" aria-label="My bookings">
          <h2>My bookings</h2>
          {b.mine.length === 0 && <p>Nothing booked yet. Pick a floor to find a desk or a room.</p>}
          {[...new Set(b.mine.map((r) => r.ref))].map((ref) => {
            const rows = b.mine.filter((r) => r.ref === ref), s = getSpace(rows[0]!.spaceCode);
            return s && (
              <div className="lh-row" key={ref}>
                <button onClick={() => { b.setDay(rows[0]!.day); go({ at: 'space', code: s.code }); }}>
                  <i style={{ background: KIND_COLOR[s.kind] }} /><span><strong>{s.name}</strong><small>{shortDay(rows[0]!.day)}, {hoursLabel(rows.map((r) => r.hour))}</small></span>
                </button>
                <CancelButton onCancel={() => b.cancel(ref)} />
              </div>
            );
          })}
          <button className="lh-link" onClick={() => setSheet('mock')}>Mock data</button>
          <button className="lh-link" onClick={() => setSheet(null)}>Close</button>
        </aside>
      )}
      {sheet === 'mock' && <MockDataPanel service={service} onChanged={() => void b.refresh()} onClose={() => setSheet(null)} />}
      {notice}
    </div>
  );
}

function CancelButton({ onCancel }: { onCancel: () => Promise<void> }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  return (
    <button className="lh-cancel" disabled={state === 'busy'} onClick={() => { setState('busy'); onCancel().catch(() => setState('failed')); }}>
      {state === 'busy' ? 'Cancelling' : state === 'failed' ? 'Not cancelled. Try again' : 'Cancel booking'}
    </button>
  );
}

function Tip({ hover, status, freeOnFloor, loaded }: { hover: Exclude<Hover, null>; status: Map<string, SpaceStatus>; freeOnFloor: (l: number, room: boolean) => number; loaded: boolean }) {
  if (hover.type === 'floor') {
    const f = FLOORS.find((x) => x.level === hover.level)!;
    return <><strong>Level {f.level}, {f.name}</strong><span>{f.blurb}</span>{loaded && <b>{plural(freeOnFloor(f.level, false), 'desk')} and {plural(freeOnFloor(f.level, true), 'room')} free</b>}</>;
  }
  const s = getSpace(hover.code)!, st = status.get(s.code)!;
  const who = [...st.takenBy.values()][0]?.name;
  return (
    <>
      <strong>{s.name}</strong>
      <span><i style={{ background: KIND_COLOR[s.kind] }} />{KIND_LABEL[s.kind]}{s.kind === 'room' ? `, seats ${s.capacity}` : ''}</span>
      <b>{!loaded ? 'Checking' : st.state === 'mine' ? 'Yours. Click to open' : st.state === 'closed' ? 'Out of service' : st.state === 'booked' ? (s.kind === 'room' ? 'Full for the day' : `Booked by ${who}`) : s.kind === 'room' ? `${plural(st.freeHours.length, 'hour')} free. Click to step in` : 'Free. Click to sit here'}</b>
    </>
  );
}

function SpaceDetails({ space, day }: { space: SpaceDef; day: string }) {
  const { headline, facts } = describeSpace(space);
  return (
    <>
      <div className="lh-title">
        <h2 data-long={space.name.length > 3 && space.kind === 'room'}>{space.kind === 'room' ? space.name : space.code.split('-')[1]}</h2>
        <span>{KIND_LABEL[space.kind]}<b>Level {space.level}, {shortDay(day)}</b></span>
      </div>
      <p className="lh-headline">{headline}</p>
      <ul className="lh-facts">{facts.map((f) => <li key={f}>{f}</li>)}</ul>
    </>
  );
}

function Booker({ space, st, day, hours, setHours, saving, loaded, myDesk, mine, onBook, onCancel }: {
  space: SpaceDef; st: SpaceStatus; day: string; hours: number[]; setHours: (h: number[]) => void; saving: boolean; loaded: boolean;
  myDesk?: BookingRecord; mine: BookingRecord[]; onBook: (swap?: BookingRecord) => void; onCancel: (ref: string) => void;
}) {
  if (!loaded) return <p>Checking who is in</p>;
  if (st.state === 'closed') return <p>This space is out of service. Pick another one.</p>;

  if (space.kind === 'room') {
    const toggle = (h: number) => {
      if (!hours.length || hours.includes(h)) return setHours(hours.length === 1 || !hours.includes(h) ? (hours.includes(h) ? [] : [h]) : [h]);
      const lo = Math.min(h, ...hours), hi = Math.max(h, ...hours);
      const run = ROOM_HOURS.filter((x) => x >= lo && x <= hi);
      setHours(run.every((x) => st.freeHours.includes(x)) ? run : [h]);
    };
    const mineHere = [...new Set(mine.filter((m) => m.spaceCode === space.code && m.day === day).map((m) => m.ref))];
    return (
      <>
        <div className="lh-hours" role="group" aria-label="Hours">
          {ROOM_HOURS.map((h) => {
            const by = st.takenBy.get(h), past = isPastHour(day, h, new Date());
            const note = by ? (by.mine ? 'Yours' : by.name) : past ? 'Started' : 'Free';
            return <button key={h} disabled={!!by || past} data-mine={by?.mine} aria-pressed={hours.includes(h)} title={note} aria-label={`${h}:00, ${note}`} onClick={() => toggle(h)}>{String(h).padStart(2, '0')}</button>;
          })}
        </div>
        <button className="lh-book" disabled={!hours.length || saving} onClick={() => onBook()}>
          {saving ? 'Booking' : hours.length ? `Book ${hoursLabel(hours)}` : st.freeHours.length ? 'Pick your hours' : 'No free hours left'}
        </button>
        {mineHere.map((ref) => <button key={ref} className="lh-ghost" onClick={() => onCancel(ref)}>Cancel my {hoursLabel(mine.filter((m) => m.ref === ref).map((m) => m.hour))} booking</button>)}
      </>
    );
  }

  if (st.state === 'mine') return <><p className="lh-yours">This desk is yours all day.</p>{myDesk && <button className="lh-ghost" onClick={() => onCancel(myDesk.ref)}>Cancel booking</button>}</>;
  if (st.state === 'booked') return <p className="lh-yours">Booked by {[...st.takenBy.values()][0]?.name} for the day.</p>;
  return (
    <>
      <p className="lh-when">All day<small>08:00 to 18:00</small></p>
      {myDesk
        ? <><p>You already have {myDesk.spaceCode} that day. You can hold one desk a day.</p><button className="lh-book" disabled={saving} onClick={() => onBook(myDesk)}>{saving ? 'Switching' : `Switch to ${space.code.split('-')[1]}`}</button></>
        : <button className="lh-book" disabled={saving} onClick={() => onBook()}>{saving ? 'Booking' : `Book ${space.code.split('-')[1]}`}</button>}
    </>
  );
}
