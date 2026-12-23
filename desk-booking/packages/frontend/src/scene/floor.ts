import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  COFFEE, FLOOR_HALF_X as HX, FLOOR_HALF_Z as HZ, FLOOR_HEIGHT, ROOM_HALF_X as RX, ROOM_HALF_Z as RZ,
  getSpace, rng, spacesOnFloor, type SpaceDef, type SpaceStatus,
} from '@rayfin-app/shared';
import { BOOKED_COLOR, KIND_COLOR } from './palette';
import { glassMaterial, glowByColor } from './shaders';

const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

/** Local frame for a seat: the person sits at +z looking towards -z, the desk is centred on the origin. */
function seatMatrix(s: SpaceDef): THREE.Matrix4 {
  return new THREE.Matrix4().makeRotationY(Math.atan2(-s.fx, -s.fz)).setPosition(s.x, 0, s.z);
}

function outline(hx: number, hz: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-hx + r, -hz); s.lineTo(hx - r, -hz); s.absarc(hx - r, -hz + r, r, -Math.PI / 2, 0, false);
  s.lineTo(hx, hz - r); s.absarc(hx - r, hz - r, r, 0, Math.PI / 2, false);
  s.lineTo(-hx + r, hz); s.absarc(-hx + r, hz - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-hx, -hz + r); s.absarc(-hx + r, -hz + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}
/** Flat slab in the xz plane whose top sits at y = 0. */
export function slabGeometry(hx: number, hz: number, r: number, h: number): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(outline(hx, hz, r), { depth: h, bevelEnabled: false, curveSegments: 6 }).rotateX(Math.PI / 2);
}
/** A vertical ribbon that follows the slab edge: used for glass and for the light line. */
export function ribbonGeometry(hx: number, hz: number, r: number, y0: number, y1: number): THREE.BufferGeometry {
  const pts = outline(hx, hz, r).getPoints(6);
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  pts.forEach((p, i) => {
    const a = pts[(i - 1 + pts.length) % pts.length]!, b = pts[(i + 1) % pts.length]!;
    const n = new THREE.Vector2(b.y - a.y, -(b.x - a.x)).normalize();
    pos.push(p.x, y0, p.y, p.x, y1, p.y); nor.push(n.x, 0, n.y, n.x, 0, n.y);
    const q = ((i + 1) % pts.length) * 2, k = i * 2;
    idx.push(k, q, k + 1, q, q + 1, k + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')!];
}
function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
export const FONT = "'Archivo Variable', Archivo, system-ui, sans-serif";

/** Lavender floor with carpet zones, walkways and pools of light painted in. */
function floorTexture(level: number): THREE.CanvasTexture {
  const k = 44, W = HX * 2 * k, H = HZ * 2 * k;
  const [c, g] = canvas(W, H);
  const X = (x: number) => (x + HX) * k, Z = (z: number) => (z + HZ) * k;
  const base = g.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#4d4867'); base.addColorStop(0.5, '#625c80'); base.addColorStop(1, '#454060');
  g.fillStyle = base; g.fillRect(0, 0, W, H);
  g.strokeStyle = 'rgba(30,22,64,0.13)'; g.lineWidth = 1.5;
  for (let x = -HX; x <= HX; x += 1.2) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), H); g.stroke(); }
  for (let z = -HZ; z <= HZ; z += 1.2) { g.beginPath(); g.moveTo(0, Z(z)); g.lineTo(W, Z(z)); g.stroke(); }
  const rug = (x: number, z: number, w: number, d: number, col: string, r = 0.5) => {
    g.fillStyle = col; g.beginPath(); g.roundRect(X(x - w / 2), Z(z - d / 2), w * k, d * k, r * k); g.fill();
  };
  for (const side of [1, -1]) for (const x of [-9.3, 0, 9.3]) rug(x, side * 6.6, 6.4, 4.7, 'rgba(22,17,42,0.42)');
  for (const side of [1, -1]) for (const x of [-18, 18]) rug(x, side * 8.4, RX * 2, RZ * 2, 'rgba(20,14,38,0.5)', 0.1);
  rug(-17.6, 0, 6.6, 6.4, 'rgba(255,170,90,0.17)', 1.4);
  rug(17.8, 0, 6.2, 6.4, 'rgba(120,70,220,0.22)', 1.4);
  g.globalCompositeOperation = 'lighter';
  const pool = (x: number, z: number, r: number, a: number) => {
    const q = g.createRadialGradient(X(x), Z(z), 0, X(x), Z(z), r * k);
    q.addColorStop(0, `rgba(186,166,255,${a})`); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(X(x - r), Z(z - r), 2 * r * k, 2 * r * k);
  };
  for (const side of [1, -1]) for (const x of [-9.3, 0, 9.3]) pool(x, side * 6.6, 5.4, 0.24);
  for (const x of [-18, 18]) for (const z of [-8.4, 0, 8.4]) pool(x, z, 4.4, 0.22);
  g.globalCompositeOperation = 'source-over';
  g.fillStyle = 'rgba(240,234,255,0.17)';
  g.font = `800 ${2.6 * k}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(String(level), X(11.6), Z(0));
  g.fillText(String(level), X(-11.2), Z(0));
  return texture(c);
}

/** Generic calendar on every monitor. */
function screenTexture(): THREE.CanvasTexture {
  const [c, g] = canvas(256, 144);
  g.fillStyle = '#181236'; g.fillRect(0, 0, 256, 144);
  g.fillStyle = '#2b2160'; g.fillRect(0, 0, 256, 18);
  const cols = ['#7f6bff', '#ff5aa5', '#37b9ff', '#ffb84a', '#3ad6a0'];
  const r = rng('screen');
  for (let d = 0; d < 5; d++) for (let h = 0; h < 6; h++) if (r() < 0.62) { g.fillStyle = cols[Math.floor(r() * 5)]!; g.fillRect(8 + d * 49, 24 + h * 19, 44, 15); }
  return texture(c);
}

function personGeometry(seated: boolean): THREE.BufferGeometry {
  const y = seated ? 0 : 0.42;
  const torso = new THREE.CapsuleGeometry(0.19, 0.34, 4, 10).scale(1.15, 1, 0.8).translate(0, 0.86 + y, 0.76);
  const head = new THREE.SphereGeometry(0.125, 12, 10).scale(0.92, 1.12, 1).translate(0, 1.33 + y, 0.73);
  const arms = [-1, 1].map((s) => new THREE.CapsuleGeometry(0.055, 0.42, 3, 6).rotateX(1.25).translate(s * 0.23, 0.86 + y, 0.5));
  const legs = seated
    ? [-1, 1].map((s) => new THREE.CapsuleGeometry(0.08, 0.36, 3, 6).rotateX(Math.PI / 2).translate(s * 0.11, 0.53, 0.52))
    : [-1, 1].map((s) => new THREE.CapsuleGeometry(0.085, 0.72, 3, 6).translate(s * 0.11, 0.48, 0.78));
  return mergeGeometries([torso, head, ...arms, ...legs].map((q) => q.toNonIndexed()))!;
}

/** Geometry and materials shared by all floors. */
export function sharedKit() {
  const screen = screenTexture();
  const rim = new THREE.MeshStandardMaterial({ color: '#0b0812', roughness: 0.75 });
  rim.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       totalEmissiveRadiance += vec3(0.62, 0.40, 1.0) * pow(1.0 - abs(dot(normal, normalize(vViewPosition))), 2.6) * 0.55;`);
  };
  const deskTop = box(1.52, 0.05, 0.74, 0, 0.74, 0);
  const legs = (h: number) => mergeGeometries([-0.68, 0.68].flatMap((x) => [box(0.05, h, 0.6, x, h / 2, 0)]))!;
  const chair = mergeGeometries([
    box(0.5, 0.09, 0.48, 0, 0.47, 0.8), box(0.48, 0.52, 0.07, 0, 0.8, 1.05), box(0.06, 0.42, 0.06, 0, 0.23, 0.8), box(0.46, 0.04, 0.06, 0, 0.04, 0.8), box(0.06, 0.04, 0.46, 0, 0.04, 0.8),
  ])!;
  const stool = mergeGeometries([new THREE.CylinderGeometry(0.2, 0.2, 0.08, 14).translate(0, 0.74, 0.86).toNonIndexed(), box(0.05, 0.7, 0.05, 0, 0.35, 0.86).toNonIndexed(), new THREE.CylinderGeometry(0.2, 0.22, 0.03, 14).translate(0, 0.02, 0.86).toNonIndexed()])!;
  const LIFT = 0.34;
  return {
    deskTop, deskTopHigh: deskTop.clone().translate(0, LIFT, 0), legs: legs(0.72), legsHigh: legs(0.72 + LIFT), chair, stool,
    monitor: mergeGeometries([box(0.62, 0.37, 0.03, 0, 1.06, -0.24), box(0.05, 0.16, 0.05, 0, 0.83, -0.25), box(0.22, 0.015, 0.16, 0, 0.775, -0.24)])!,
    monitorFace: new THREE.PlaneGeometry(0.59, 0.34).translate(0, 1.06, -0.222),
    laptop: mergeGeometries([box(0.34, 0.016, 0.24, 0, 0.775, 0.02), box(0.34, 0.22, 0.012, 0, 0.885, -0.12)])!,
    laptopFace: new THREE.PlaneGeometry(0.32, 0.2).translate(0, 0.885, -0.112),
    felt: mergeGeometries([box(1.56, 0.5, 0.04, 0, 1.0, -0.39), box(0.04, 0.5, 0.6, -0.8, 1.0, -0.08), box(0.04, 0.5, 0.6, 0.8, 1.0, -0.08)])!,
    person: personGeometry(true), personHigh: personGeometry(false),
    hit: box(1.7, 1.5, 1.7, 0, 0.75, 0.38),
    mats: {
      glow: glowByColor(new THREE.MeshStandardMaterial({ roughness: 0.55 }), 0.62),
      dark: new THREE.MeshStandardMaterial({ color: '#1a1430', roughness: 0.6 }),
      screen: new THREE.MeshBasicMaterial({ map: screen }),
      felt: new THREE.MeshStandardMaterial({ color: '#4a3a86', roughness: 1 }),
      person: rim,
      wood: new THREE.MeshStandardMaterial({ color: '#b98f63', emissive: '#4a2c12', roughness: 0.6 }),
      white: new THREE.MeshStandardMaterial({ color: '#cfc6ee', roughness: 0.5 }),
      plant: new THREE.MeshStandardMaterial({ color: '#2c7a5a', emissive: '#0c2f24', flatShading: true }),
      warm: new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffc98a').multiplyScalar(1.5) }),
      strip: new THREE.MeshBasicMaterial({ color: new THREE.Color('#e9e2ff').multiplyScalar(1.25) }),
      ceiling: new THREE.MeshStandardMaterial({ color: '#4a4076', emissive: '#1d1638', roughness: 1 }),
      core: new THREE.MeshStandardMaterial({ color: '#2a2150', emissive: '#120c28', roughness: 0.8 }),
      edge: new THREE.MeshBasicMaterial({ color: new THREE.Color('#dcd8ff').multiplyScalar(1.7) }),
      slab: new THREE.MeshStandardMaterial({ color: '#1d1732', roughness: 0.9 }),
      glass: glassMaterial(), roomGlass: glassMaterial('#ffd9a0', 0.05, 0.5),
      hit: new THREE.MeshBasicMaterial({ visible: false }),
    },
  };
}
export type Kit = ReturnType<typeof sharedKit>;

interface Painted { mesh: THREE.InstancedMesh; codes: string[] }

/** One storey: furniture, people, rooms and the click targets for its spaces. */
export class FloorView {
  readonly group = new THREE.Group();
  readonly labels = new THREE.Group();
  readonly spaces: SpaceDef[];
  /** Click targets; instanceId maps to `spaces`. */
  readonly hit: THREE.InstancedMesh;
  /** One box for the whole storey, used from outside. */
  readonly bounds: THREE.Mesh;
  private readonly painted: Painted[] = [];
  private readonly people: { mesh: THREE.InstancedMesh; codes: string[] }[] = [];
  private readonly wash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly floorMat: THREE.MeshStandardMaterial;
  private readonly colors = new Map<string, THREE.Color>();

  constructor(readonly level: number, private readonly kit: Kit) {
    this.spaces = spacesOnFloor(level);
    const M = kit.mats, g = this.group;
    const map = floorTexture(level);
    this.floorMat = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.34, roughness: 0.6 });

    const slab = new THREE.Mesh(slabGeometry(HX, HZ, 2, 0.36), M.slab);
    g.add(slab);
    const top = new THREE.Mesh(new THREE.ShapeGeometry(outline(HX - 0.05, HZ - 0.05, 2), 6), this.floorMat);
    top.geometry.rotateX(Math.PI / 2);
    // The shape faces down after the rotation, so flip its winding and map UVs to metres.
    const ix = top.geometry.index!;
    for (let i = 0; i < ix.count; i += 3) { const a = ix.getX(i); ix.setX(i, ix.getX(i + 1)); ix.setX(i + 1, a); }
    const p = top.geometry.getAttribute('position'), uv = top.geometry.getAttribute('uv'), n = top.geometry.getAttribute('normal');
    for (let i = 0; i < p.count; i++) { uv.setXY(i, (p.getX(i) + HX) / (2 * HX), 1 - (p.getZ(i) + HZ) / (2 * HZ)); n.setXYZ(i, 0, 1, 0); }
    top.position.y = 0.01;
    g.add(top);

    const line = new THREE.Mesh(ribbonGeometry(HX + 0.04, HZ + 0.04, 2, -0.22, -0.08), M.edge);
    g.add(line);
    const glass = new THREE.Mesh(ribbonGeometry(HX - 0.02, HZ - 0.02, 2, 0, FLOOR_HEIGHT - 0.36), M.glass);
    glass.renderOrder = 5;
    g.add(glass);

    // Colour wash that fills the storey when it is hovered from outside.
    this.wash = new THREE.Mesh(ribbonGeometry(HX + 0.06, HZ + 0.06, 2, 0, FLOOR_HEIGHT - 0.4), new THREE.MeshBasicMaterial({ color: '#8f5bff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.wash.renderOrder = 6;
    this.wash.visible = false;
    g.add(this.wash);

    const bars: THREE.Matrix4[] = [];
    for (let x = -HX + 2; x <= HX - 2; x += 2.5) for (const z of [-HZ, HZ]) bars.push(new THREE.Matrix4().setPosition(x, 0, z));
    for (let z = -HZ + 2; z <= HZ - 2; z += 2.25) for (const x of [-HX, HX]) bars.push(new THREE.Matrix4().setPosition(x, 0, z));
    this.instanced(box(0.07, FLOOR_HEIGHT - 0.36, 0.07, 0, (FLOOR_HEIGHT - 0.36) / 2, 0), M.dark, bars);

    // Ceiling faces down only, so it disappears when seen from above.
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2 - 0.6, HZ * 2 - 0.6).rotateX(Math.PI / 2), M.ceiling);
    ceiling.position.y = FLOOR_HEIGHT - 0.5;
    g.add(ceiling);
    const strips = new THREE.Mesh(mergeGeometries([-11.4, -9.2, -4.6, 4.6, 9.2, 11.4].map((z) => new THREE.PlaneGeometry(27, 0.14).rotateX(Math.PI / 2).translate(0, FLOOR_HEIGHT - 0.52, z)))!, M.strip);
    g.add(strips);

    const core = new THREE.Mesh(box(11, FLOOR_HEIGHT - 0.6, 5.6, 0, (FLOOR_HEIGHT - 0.6) / 2, 0), M.core);
    g.add(core, new THREE.Mesh(this.coreTop(), new THREE.MeshBasicMaterial({ map: this.coreLabel() })));
    const doors = mergeGeometries([-3.4, -1.15, 1.15, 3.4].flatMap((x) => [-1, 1].map((s) => box(1.5, 2.3, 0.05, x, 1.15, s * 2.81))))!;
    g.add(new THREE.Mesh(doors, M.white));
    g.add(new THREE.Mesh(mergeGeometries([-1, 1].map((s) => box(10.4, 0.05, 0.05, 0, 2.62, s * 2.83)))!, M.warm));

    this.buildDesks();
    this.buildRooms();
    this.buildLounge();

    this.hit = new THREE.InstancedMesh(kit.hit, M.hit, this.spaces.length);
    this.spaces.forEach((s, i) => {
      const mat = s.kind === 'room' ? new THREE.Matrix4().makeScale(RX * 2 / 1.7, 1.4, RZ * 2 / 1.7).setPosition(s.x, 0, s.z - 0.38 * (RZ * 2 / 1.7)) : seatMatrix(s);
      this.hit.setMatrixAt(i, mat);
    });
    g.add(this.hit);
    this.bounds = new THREE.Mesh(new THREE.BoxGeometry(HX * 2, FLOOR_HEIGHT, HZ * 2).translate(0, FLOOR_HEIGHT / 2 - 0.3, 0), M.hit);
    g.add(this.bounds);
  }

  private instanced(geo: THREE.BufferGeometry, mat: THREE.Material, ms: THREE.Matrix4[]): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, ms.length));
    ms.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.count = ms.length;
    this.group.add(mesh);
    return mesh;
  }

  private paintable(geo: THREE.BufferGeometry, list: SpaceDef[], matrices = list.map(seatMatrix), codes = list.map((s) => s.code)) {
    if (!matrices.length) return;
    const mesh = this.instanced(geo, this.kit.mats.glow, matrices);
    codes.forEach((_, i) => mesh.setColorAt(i, new THREE.Color('#333')));
    this.painted.push({ mesh, codes });
  }

  private buildDesks() {
    const K = this.kit, M = K.mats;
    const desks = this.spaces.filter((s) => s.kind !== 'room');
    const low = desks.filter((s) => s.kind !== 'standing'), high = desks.filter((s) => s.kind === 'standing');
    const win = desks.filter((s) => s.kind === 'window'), quiet = desks.filter((s) => s.kind === 'quiet'), team = desks.filter((s) => s.kind === 'team');
    this.paintable(K.deskTop, low);
    this.paintable(K.deskTopHigh, high);
    this.paintable(K.chair, low);
    this.paintable(K.stool, high);
    this.instanced(K.legs, M.dark, low.map(seatMatrix));
    this.instanced(K.legsHigh, M.dark, high.map(seatMatrix));
    this.instanced(K.laptop, M.dark, win.map(seatMatrix));
    this.instanced(K.laptopFace, M.screen, win.map(seatMatrix));
    const mon = [
      ...quiet.map(seatMatrix),
      ...team.flatMap((s) => [-0.35, 0.35].map((dx) => seatMatrix(s).multiply(new THREE.Matrix4().makeTranslation(dx, 0, 0)))),
      ...high.map((s) => seatMatrix(s).multiply(new THREE.Matrix4().makeTranslation(0, 0.34, 0))),
    ];
    this.instanced(K.monitor, M.dark, mon);
    this.instanced(K.monitorFace, M.screen, mon);
    this.instanced(K.felt, M.felt, quiet.map(seatMatrix));
    for (const [geo, list] of [[K.person, low], [K.personHigh, high]] as const) {
      const mesh = new THREE.InstancedMesh(geo, M.person, Math.max(1, list.length));
      mesh.count = 0;
      this.group.add(mesh);
      this.people.push({ mesh, codes: list.map((s) => s.code) });
    }
  }

  private buildRooms() {
    const K = this.kit, M = K.mats;
    const rooms = this.spaces.filter((s) => s.kind === 'room');
    const chairs: THREE.Matrix4[] = [], chairCodes: string[] = [];
    for (const s of rooms) {
      const len = s.capacity <= 4 ? 1.9 : s.capacity <= 6 ? 2.6 : s.capacity <= 8 ? 3.3 : 4.1;
      const inner = -Math.sign(s.x), wallZ = -Math.sign(s.z);
      const table = new THREE.InstancedMesh(new THREE.BoxGeometry(1.25, 0.07, len), M.glow, 1);
      table.setMatrixAt(0, new THREE.Matrix4().setPosition(s.x, 0.74, s.z));
      table.setColorAt(0, new THREE.Color('#333'));
      this.painted.push({ mesh: table, codes: [s.code] });
      this.group.add(table, new THREE.Mesh(box(0.5, 0.7, len * 0.5, s.x, 0.35, s.z), M.dark));
      const per = s.capacity / 2;
      for (let i = 0; i < per; i++) for (const side of [-1, 1]) {
        const z = s.z - len / 2 + (len * (i + 0.5)) / per;
        chairs.push(new THREE.Matrix4().makeRotationY((side * Math.PI) / 2).setPosition(s.x + side * 0.12, 0, z));
        chairCodes.push(s.code);
      }
      const h = 2.9, glass = mergeGeometries([
        new THREE.PlaneGeometry(RZ * 2, h).rotateY(Math.PI / 2).translate(s.x + inner * RX, h / 2, s.z),
        new THREE.PlaneGeometry(RX * 2, h).translate(s.x, h / 2, s.z + wallZ * RZ),
      ])!;
      const walls = new THREE.Mesh(glass, M.roomGlass);
      walls.renderOrder = 4;
      const frame = new THREE.InstancedMesh(mergeGeometries([
        box(0.07, 0.07, RZ * 2, inner * RX, h, 0), box(RX * 2, 0.07, 0.07, 0, h, wallZ * RZ),
        box(0.07, 0.07, RZ * 2, inner * RX, 0.04, 0), box(RX * 2, 0.07, 0.07, 0, 0.04, wallZ * RZ),
        box(0.07, h, 0.07, inner * RX, h / 2, wallZ * RZ), box(0.07, h, 0.07, inner * RX, h / 2, -wallZ * RZ * 0.98), box(0.07, h, 0.07, -inner * RX * 0.98, h / 2, wallZ * RZ),
        box(0.05, h, 0.05, inner * RX, h / 2, 0.55), box(0.05, h, 0.05, inner * RX, h / 2, -0.55),
      ])!, M.glow, 1);
      frame.setMatrixAt(0, new THREE.Matrix4().setPosition(s.x, 0, s.z));
      frame.setColorAt(0, new THREE.Color('#333'));
      this.painted.push({ mesh: frame, codes: [s.code] });
      this.group.add(walls, frame);
      // Room name on the floor, readable from above.
      const [c, q] = canvas(512, 160);
      q.fillStyle = '#fff'; q.textAlign = 'center'; q.textBaseline = 'middle';
      q.font = `800 92px ${FONT}`; q.fillText(s.name, 256, 62, 490);
      q.font = `500 42px ${FONT}`; q.fillText(`Seats ${s.capacity}`, 256, 132);
      const label = new THREE.Mesh(new THREE.PlaneGeometry(3.7, 1.16).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: texture(c), transparent: true, opacity: 0.92, depthWrite: false }));
      label.position.set(s.x, 0.03, s.z + 2.86);
      this.labels.add(label);
    }
    this.group.add(this.labels);
    this.paintable(K.chair, rooms, chairs, chairCodes);
  }

  private buildLounge() {
    const M = this.kit.mats, g = this.group;
    // Coffee bar at the west end, sofas at the east end.
    g.add(new THREE.Mesh(box(0.9, 1.05, 4.2, COFFEE.x - 1.7, 0.52, 0), M.wood), new THREE.Mesh(box(1.0, 0.05, 4.4, COFFEE.x - 1.7, 1.07, 0), M.white));
    g.add(new THREE.Mesh(mergeGeometries([-1.3, 0, 1.3].map((z) => new THREE.SphereGeometry(0.16, 10, 8).translate(COFFEE.x - 1.7, 2.3, z)))!, M.warm));
    g.add(new THREE.Mesh(mergeGeometries([-1.4, 0, 1.4].flatMap((z) => [new THREE.CylinderGeometry(0.42, 0.42, 0.05, 18).translate(COFFEE.x + 0.9, 0.98, z), new THREE.CylinderGeometry(0.04, 0.04, 0.98, 8).translate(COFFEE.x + 0.9, 0.49, z)]))!, M.wood));
    g.add(new THREE.Mesh(mergeGeometries([box(0.9, 0.42, 4.4, 19.7, 0.24, 0), box(0.28, 0.5, 4.4, 20.1, 0.64, 0), box(2.2, 0.42, 0.9, 17.4, 0.24, 2.5), box(2.2, 0.42, 0.9, 17.4, 0.24, -2.5)])!, M.felt));
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.32, 24).translate(17.6, 0.2, 0), M.wood));
    const plants: [number, number][] = [[-14.2, 11.6], [14.2, 11.6], [-14.2, -11.6], [14.2, -11.6], [-6.6, 3.4], [6.6, 3.4], [-6.6, -3.4], [6.6, -3.4], [-4.6, 8.8], [4.6, -8.8], [20.6, 3.3], [-20.6, 3.3]];
    const leaf = mergeGeometries([0, 1, 2, 3, 4].map((i) => new THREE.IcosahedronGeometry(0.34, 0).scale(1, 1.3, 1).translate(Math.cos(i * 1.26) * 0.24, 0.95 + (i % 2) * 0.32, Math.sin(i * 1.26) * 0.24)))!;
    this.instanced(leaf, M.plant, plants.map(([x, z]) => new THREE.Matrix4().makeRotationY(x).setPosition(x, 0, z)));
    this.instanced(new THREE.CylinderGeometry(0.26, 0.2, 0.55, 12).translate(0, 0.28, 0), M.white, plants.map(([x, z]) => new THREE.Matrix4().setPosition(x, 0, z)));
  }

  private coreTop() {
    return new THREE.PlaneGeometry(11, 5.6).rotateX(-Math.PI / 2).translate(0, FLOOR_HEIGHT - 0.58, 0);
  }
  private coreLabel() {
    const [c, g] = canvas(1100, 560);
    g.fillStyle = '#1a1336'; g.fillRect(0, 0, 1100, 560);
    g.strokeStyle = '#4b3a92'; g.lineWidth = 8; g.strokeRect(18, 18, 1064, 524);
    g.fillStyle = '#b9b0dc'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `800 330px ${FONT}`; g.fillText(`L${this.level}`, 550, 290);
    return texture(c);
  }

  /** Recolours the floor for a day. `kinds` limits which types stay lit. */
  paint(status: Map<string, SpaceStatus>, kinds: ReadonlySet<string> | null) {
    for (const s of this.spaces) {
      const st = status.get(s.code)?.state ?? 'closed';
      const col = new THREE.Color(st === 'mine' ? '#ffffff' : st === 'free' ? KIND_COLOR[s.kind] : BOOKED_COLOR);
      if (st === 'free' && kinds && !kinds.has(s.kind)) col.lerp(new THREE.Color('#2a2344'), 0.88);
      this.colors.set(s.code, col);
    }
    for (const p of this.painted) this.recolor(p);
    for (const { mesh, codes } of this.people) {
      let n = 0;
      for (const code of codes) if (status.get(code)?.state === 'booked') mesh.setMatrixAt(n++, seatMatrix(getSpace(code)!));
      mesh.count = n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }
  private recolor(p: Painted, only?: string, override?: THREE.Color) {
    p.codes.forEach((code, i) => {
      if (!only || code === only) p.mesh.setColorAt(i, override ?? this.colors.get(code) ?? new THREE.Color('#333'));
    });
    if (p.mesh.instanceColor) p.mesh.instanceColor.needsUpdate = true;
  }
  /** Turns one space white while it is pointed at. */
  highlight(code: string | null, on: boolean) {
    if (!code) return;
    for (const p of this.painted) if (p.codes.includes(code)) this.recolor(p, code, on ? new THREE.Color(1.5, 1.45, 1.6) : undefined);
  }
  /** Shows the space you are sitting in with natural tones instead of a glowing colour. */
  soften(code: string) {
    const kind = getSpace(code)!.kind;
    const tone = new THREE.Color('#6f6788').lerp(new THREE.Color(KIND_COLOR[kind]), 0.22).multiplyScalar(0.75);
    for (const p of this.painted) if (p.codes.includes(code)) this.recolor(p, code, tone);
  }
  /** Lights the storey from outside: 0 is off, 1 is full. */
  setGlow(v: number) {
    this.wash.visible = v > 0.01;
    this.wash.material.opacity = v * 0.42;
    this.floorMat.emissiveIntensity = 0.34 + v * 0.6;
  }
}
