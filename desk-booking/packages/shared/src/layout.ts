/**
 * The floor plan of Lantern House, a fictional office. One source of truth for
 * the 3D scene, the booking rules, the mock data and the Space table.
 * Units are metres. x runs along the long side, z along the short side.
 */
export type SpaceKind = 'window' | 'quiet' | 'team' | 'standing' | 'room';

export interface SpaceDef {
  /** Stable key used in bookings, e.g. "L5-W03" or "L5-R2". */
  code: string;
  name: string;
  kind: SpaceKind;
  level: number;
  x: number;
  z: number;
  /** Unit vector the person faces. */
  fx: number;
  fz: number;
  capacity: number;
  screens: number;
}

export interface FloorDef {
  level: number;
  name: string;
  blurb: string;
}

export const FLOOR_HALF_X = 22;
export const FLOOR_HALF_Z = 13;
export const FLOOR_HEIGHT = 4.4;
/** Rooms are 6.2 m by 7.4 m boxes in the four corners. */
export const ROOM_HALF_X = 3.1;
export const ROOM_HALF_Z = 3.7;
/** Coffee bar, between the two rooms at the west end. */
export const COFFEE = { x: -17.6, z: 0 };

export const KINDS: readonly SpaceKind[] = ['window', 'quiet', 'team', 'standing', 'room'];

export const KIND_LABEL: Record<SpaceKind, string> = {
  window: 'Window desk',
  quiet: 'Quiet desk',
  team: 'Team desk',
  standing: 'Standing desk',
  room: 'Meeting room',
};

const PLAN: { level: number; name: string; blurb: string; south: SpaceKind; north: SpaceKind }[] = [
  { level: 7, name: 'Library floor', blurb: 'Phones off, heads down', south: 'quiet', north: 'quiet' },
  { level: 6, name: 'Studio floor', blurb: 'Teams south, quiet north', south: 'team', north: 'quiet' },
  { level: 5, name: 'Workshop floor', blurb: 'Standing desks and team benches', south: 'standing', north: 'team' },
  { level: 4, name: 'Project floor', blurb: 'Team benches on both sides', south: 'team', north: 'team' },
  { level: 3, name: 'Mixed floor', blurb: 'Quiet south, standing north', south: 'quiet', north: 'standing' },
  { level: 2, name: 'Garden floor', blurb: 'Closest to the street and the café', south: 'team', north: 'standing' },
];

export const FLOORS: readonly FloorDef[] = PLAN.map(({ level, name, blurb }) => ({ level, name, blurb }));

const ROOM_NAMES = [
  'Ember', 'Halo', 'Prism', 'Beacon', 'Flare', 'Wick', 'Comet', 'Aurora', 'Spark', 'Lumen', 'Dusk', 'Dawn',
  'Candela', 'Filament', 'Torch', 'Vesper', 'Corona', 'Solstice', 'Kindle', 'Mirage', 'Nova', 'Zenith', 'Twilight', 'Gleam',
];
const ROOM_SEATS = [8, 6, 10, 4];
const PREFIX: Record<Exclude<SpaceKind, 'room'>, string> = { window: 'W', quiet: 'Q', team: 'T', standing: 'S' };
const BENCH_X = [-11, -9.3, -7.6, -1.7, 0, 1.7, 7.6, 9.3, 11];

function buildSpaces(): SpaceDef[] {
  const out: SpaceDef[] = [];
  PLAN.forEach((p, floorIndex) => {
    const count: Record<string, number> = {};
    const desk = (kind: Exclude<SpaceKind, 'room'>, x: number, z: number, fz: number) => {
      const n = (count[kind] = (count[kind] ?? 0) + 1);
      const code = `L${p.level}-${PREFIX[kind]}${String(n).padStart(2, '0')}`;
      out.push({
        code, name: code, kind, level: p.level, x, z, fx: 0, fz, capacity: 1,
        screens: kind === 'team' ? 2 : 1,
      });
    };
    for (const side of [1, -1]) {
      for (let i = 0; i < 11; i++) desk('window', -12 + i * 2.4, side * 12, side);
    }
    for (const side of [1, -1]) {
      const kind = (side === 1 ? p.south : p.north) as Exclude<SpaceKind, 'room'>;
      for (const x of BENCH_X) desk(kind, x, side * 6.6 - 0.42, 1);
      for (const x of BENCH_X) desk(kind, x, side * 6.6 + 0.42, -1);
    }
    const corners: [number, number][] = [[-18, 8.4], [18, 8.4], [-18, -8.4], [18, -8.4]];
    corners.forEach(([x, z], i) => {
      out.push({
        code: `L${p.level}-R${i + 1}`,
        name: ROOM_NAMES[floorIndex * 4 + i]!,
        kind: 'room', level: p.level, x, z, fx: Math.sign(x), fz: 0,
        capacity: ROOM_SEATS[(i + floorIndex) % 4]!, screens: 1,
      });
    });
  });
  return out;
}

export const SPACES: readonly SpaceDef[] = buildSpaces();
const BY_CODE = new Map(SPACES.map((s) => [s.code, s]));

export function getSpace(code: string): SpaceDef | undefined {
  return BY_CODE.get(code);
}
export function spacesOnFloor(level: number): SpaceDef[] {
  return SPACES.filter((s) => s.level === level);
}

/** Facts for the detail panel, worked out from the plan rather than typed in. */
export function describeSpace(s: SpaceDef): { headline: string; facts: string[] } {
  const toGlass = Math.min(FLOOR_HALF_X - Math.abs(s.x), FLOOR_HALF_Z - Math.abs(s.z));
  const coffee = Math.max(5, Math.round(Math.hypot(s.x - COFFEE.x, s.z - COFFEE.z) / 1.3 / 5) * 5);
  const side = s.z > 0 ? 'South side' : 'North side';
  const facts = [side];
  if (s.kind === 'room') facts.push(`Seats ${s.capacity}`, 'Wall screen');
  else facts.push(s.kind === 'window' ? 'Laptop spot' : s.screens === 2 ? 'Two monitors' : 'One monitor');
  facts.push(`Coffee ${coffee} s away`);
  const headline: Record<SpaceKind, string> = {
    window: `Faces the glass, ${Math.max(1, Math.round(toGlass))} m from the skyline`,
    quiet: 'Felt screens and no calls',
    team: 'Face to face with your team',
    standing: 'Raised desk with a perch stool',
    room: 'Corner room with glass on two sides',
  };
  return { headline: headline[s.kind], facts };
}
