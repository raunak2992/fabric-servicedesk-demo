import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import {
  FLOORS, FLOOR_HALF_X as HX, FLOOR_HALF_Z as HZ, FLOOR_HEIGHT as FH, ROOM_HALF_X as RX, ROOM_HALF_Z as RZ, getSpace, type SpaceDef, type SpaceStatus,
} from '@rayfin-app/shared';
import { buildCity, type City } from './city';
import { FONT, FloorView, ribbonGeometry, sharedKit, slabGeometry } from './floor';
import { beamMaterial, FlightShader, FOG, glassMaterial, lanternMaterial } from './shaders';

export type View = { at: 'building' } | { at: 'floor'; level: number } | { at: 'space'; code: string };
export type Hover = { type: 'floor'; level: number } | { type: 'space'; code: string } | null;

export interface SceneEvents {
  onHover(h: Hover): void;
  onPick(h: Exclude<Hover, null>): void;
  onArrive(v: View): void;
  /** Screen position for the tooltip, every frame while something is hovered. */
  onAnchor(x: number, y: number): void;
}

interface Pose { pos: THREE.Vector3; yaw: number; pitch: number; fov: number }

/** Floor 2 is the lowest bookable level; the lobby fills the space below it. */
const levelY = (level: number) => (level - 1) * FH;
const TOP = levelY(8);
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const clamp = THREE.MathUtils.clamp;

export class OfficeScene {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly flight: ShaderPass;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(40, 1, 0.08, 1400);
  private readonly floors = new Map<number, FloorView>();
  private readonly roof = new THREE.Group();
  private readonly city: City;
  private readonly lantern = lanternMaterial();
  private readonly beams: THREE.Mesh[] = [];
  private readonly pin: THREE.Group;
  private readonly sign: { mesh: THREE.Mesh; canvas: HTMLCanvasElement; tex: THREE.CanvasTexture };
  private readonly ray = new THREE.Raycaster();
  private readonly pointer = new THREE.Vector2(9, 9);
  private readonly parallax = new THREE.Vector2();
  private pointerInside = false;
  private view: View = { at: 'building' };
  private pose: Pose;
  private look = { yaw: 0, pitch: 0, zoom: 1 };
  private lookGoal = { yaw: 0, pitch: 0, zoom: 1 };
  private fly: { from: Pose; to: Pose; mid: THREE.Vector3; t: number; dur: number; bank: number; lift: number; liftTo: number; aim: THREE.Vector3 | null } | null = null;
  private lift = 0;
  private liftLevel = 0;
  private hover: Hover = null;
  private glow = new Map<number, number>();
  private forcedFloor: number | null = null;
  private drag: { x: number; y: number; moved: number; yaw: number; pitch: number } | null = null;
  private last = 0;
  private time = 0;
  private raf = 0;
  private slow = 0;
  private quality = 2;
  private readonly cleanup: (() => void)[] = [];

  constructor(private readonly canvas: HTMLCanvasElement, private readonly events: SceneEvents, private readonly calm: boolean) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.scene.background = FOG;
    this.scene.fog = new THREE.FogExp2(FOG, 0.0016);
    this.scene.add(new THREE.HemisphereLight('#a996ff', '#2a1a4a', 1.5));
    const key = new THREE.DirectionalLight('#d6ccff', 1.5);
    key.position.set(-30, 80, 46);
    this.scene.add(key);
    const pinkFill = new THREE.DirectionalLight('#ff5ab0', 0.5);
    pinkFill.position.set(60, 18, -30);
    this.scene.add(pinkFill);

    this.city = buildCity();
    this.scene.add(this.city.group);
    const kit = sharedKit();
    for (const f of FLOORS) {
      const v = new FloorView(f.level, kit);
      v.group.position.y = levelY(f.level);
      this.floors.set(f.level, v);
      this.scene.add(v.group);
    }
    this.buildLobby(kit);
    this.buildRoof(kit);
    this.pin = this.buildPin();
    this.sign = this.buildSign();

    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, target);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), 0.5, 0.55, 0.82);
    this.composer.addPass(this.bloom);
    this.flight = new ShaderPass(FlightShader);
    this.composer.addPass(this.flight);
    this.composer.addPass(new OutputPass());

    this.resize();
    this.pose = this.poseFor(this.view);
    this.listen();
    this.raf = requestAnimationFrame(this.frame);
  }

  // ---- public API used by the React shell -------------------------------

  setStatus(status: Map<string, SpaceStatus>, kinds: ReadonlySet<string> | null) {
    for (const f of this.floors.values()) f.paint(status, kinds);
    if (this.hover?.type === 'space') this.markSpace(this.hover.code, true);
    if (this.view.at === 'space') this.seat(this.view.code);
  }

  /** Room names on the floor help from above and get in the way from inside. */
  private nameRooms(on: boolean) { for (const f of this.floors.values()) f.labels.visible = on; }

  private seat(code: string) { this.floors.get(getSpace(code)!.level)?.soften(code); }

  /** Lights a storey from the floor list, as if it were pointed at. */
  pointAtFloor(level: number | null) { this.forcedFloor = level; }

  /** Text on the monitor or wall screen of the space you are sitting in. */
  setSign(title: string, line1: string, line2: string, accent: string) {
    const { canvas: c, tex } = this.sign, g = c.getContext('2d')!;
    g.fillStyle = '#120c26'; g.fillRect(0, 0, 640, 360);
    g.fillStyle = accent; g.fillRect(0, 0, 640, 12);
    g.fillStyle = '#fff'; g.textBaseline = 'alphabetic';
    g.font = `800 92px ${FONT}`; g.fillText(title, 36, 142, 570);
    g.font = `600 38px ${FONT}`; g.fillStyle = '#d9cffa'; g.fillText(line1, 38, 218, 570);
    g.font = `500 34px ${FONT}`; g.fillStyle = accent; g.fillText(line2, 38, 284, 570);
    tex.needsUpdate = true;
  }

  go(view: View) {
    const from = this.currentPose();
    const prev = this.view;
    this.setHover(null);
    if (prev.at === 'space') this.markSpace(prev.code, false);
    if (view.at === 'space') this.seat(view.code);
    this.nameRooms(view.at !== 'space');
    this.view = view;
    this.look = { yaw: 0, pitch: 0, zoom: 1 };
    this.lookGoal = { yaw: 0, pitch: 0, zoom: 1 };
    const to = this.poseFor(view);
    const level = view.at === 'building' ? this.liftLevel : view.at === 'floor' ? view.level : getSpace(view.code)!.level;
    const same = level === this.liftLevel || prev.at === 'building';
    if (view.at !== 'building') this.liftLevel = level;
    const d = from.pos.distanceTo(to.pos);
    to.yaw = from.yaw + Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
    const mid = from.pos.clone().lerp(to.pos, 0.5);
    if (view.at === 'space') mid.set(THREE.MathUtils.lerp(from.pos.x, to.pos.x, 0.72), THREE.MathUtils.lerp(from.pos.y, to.pos.y, 0.35), THREE.MathUtils.lerp(from.pos.z, to.pos.z, 0.6));
    else if (view.at === 'floor' && prev.at === 'building') { mid.x += (to.pos.x - from.pos.x) * 0.35; mid.y += 9; }
    else mid.y = Math.max(from.pos.y, to.pos.y) + d * 0.12;
    this.placeSign(view);
    this.fly = {
      from, to, mid, t: 0,
      dur: this.calm ? 0.01 : clamp(1.35 + d * 0.012, 1.5, 2.3),
      bank: clamp((from.pos.x - to.pos.x) * 0.012, -0.2, 0.2) || 0.07,
      lift: same ? this.lift : 1, liftTo: view.at === 'building' ? 0 : 1,
      aim: view.at === 'space' ? this.sign.mesh.position.clone() : null,
    };
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.cleanup.forEach((f) => f());
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      for (const mat of m.material ? [m.material].flat() : []) {
        (mat as THREE.MeshBasicMaterial).map?.dispose();
        mat.dispose();
      }
    });
    this.composer.dispose();
    this.renderer.dispose();
  }

  // ---- set dressing ------------------------------------------------------

  private buildLobby(kit: ReturnType<typeof sharedKit>) {
    const h = levelY(2), M = kit.mats, g = new THREE.Group();
    g.add(new THREE.Mesh(ribbonGeometry(HX - 1.6, HZ - 1.6, 2, 0, h - 0.3), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb566').multiplyScalar(0.62) })));
    const cols: THREE.Matrix4[] = [];
    for (let x = -20; x <= 20; x += 5) for (const z of [-12.2, 12.2]) cols.push(new THREE.Matrix4().setPosition(x, 0, z));
    const m = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.28, 0.28, h, 12).translate(0, h / 2, 0), M.slab, cols.length);
    cols.forEach((c, i) => m.setMatrixAt(i, c));
    g.add(m, new THREE.Mesh(new THREE.BoxGeometry(6, 2.8, 0.3).translate(0, 1.4, HZ - 1.5), new THREE.MeshBasicMaterial({ color: new THREE.Color('#fff0d8').multiplyScalar(1.3) })));
    this.scene.add(g);
  }

  private buildRoof(kit: ReturnType<typeof sharedKit>) {
    const M = kit.mats, g = this.roof;
    g.add(new THREE.Mesh(slabGeometry(HX, HZ, 2, 0.36), M.slab));
    g.add(new THREE.Mesh(ribbonGeometry(HX + 0.04, HZ + 0.04, 2, -0.24, 0.02), M.edge));
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(38, 21).rotateX(-Math.PI / 2).translate(0, 0.02, 0), new THREE.MeshStandardMaterial({ color: '#3b2f63', emissive: '#1b1238', roughness: 0.9 }));
    g.add(deck);
    const rail = new THREE.Mesh(ribbonGeometry(HX - 0.3, HZ - 0.3, 2, 0, 1.1), glassMaterial('#cbbcff', 0.08, 0.6));
    rail.renderOrder = 5;
    g.add(rail);
    for (const [w, h, x, z, ry] of [[15, 5, 0, 3.6, 0], [15, 5, 0, -3.6, Math.PI], [7.2, 5, 7.5, 0, Math.PI / 2], [7.2, 5, -7.5, 0, -Math.PI / 2]] as const) {
      const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.lantern);
      s.position.set(x, h / 2 + 0.5, z);
      s.rotation.y = ry;
      g.add(s);
    }
    g.add(new THREE.Mesh(new THREE.BoxGeometry(15.6, 0.3, 7.8).translate(0, 5.65, 0), M.dark));
    const trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.8, 0), M.plant, 16);
    for (let i = 0; i < 16; i++) trees.setMatrixAt(i, new THREE.Matrix4().makeRotationY(i).setPosition(i % 2 ? -18.6 + (i >> 1) * 5.3 : -18.6 + (i >> 1) * 5.3, 0.8, i % 2 ? 9.6 : -9.6));
    g.add(trees);
    const bulbs = new Float32Array(120);
    for (let i = 0; i < 40; i++) bulbs.set([(i < 20 ? -1 : 1) * 13.5, 2.6 + Math.cos(((i % 20) / 19) * Math.PI * 4) * 0.25, -9 + ((i % 20) / 19) * 18], i * 3);
    g.add(new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(bulbs, 3)), new THREE.PointsMaterial({ color: new THREE.Color('#ffd08a').multiplyScalar(1.6), size: 0.34 })));
    const cols = ['#20c4ff', '#ff2e8a', '#7a4dff', '#f2ecff', '#20c4ff', '#ff2e8a', '#7a4dff', '#f2ecff'];
    cols.forEach((c, i) => {
      const geo = new THREE.CylinderGeometry(3.4, 0.28, 74, 20, 1, true).translate(0, 37, 0);
      // Cylinder v runs top to bottom; flip so the beam fades away from the roof.
      const beam = new THREE.Mesh(geo, beamMaterial(c));
      beam.position.set(-6.6 + i * 1.9, 5.8, -1);
      beam.renderOrder = 8;
      this.beams.push(beam);
      g.add(beam);
    });
    g.position.y = TOP;
    this.scene.add(g);
  }

  private buildPin(): THREE.Group {
    const g = new THREE.Group();
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const q = c.getContext('2d')!;
    q.shadowColor = 'rgba(255,255,255,0.9)'; q.shadowBlur = 12;
    q.fillStyle = '#fff';
    q.beginPath(); q.arc(64, 48, 28, Math.PI * 0.86, Math.PI * 0.14); q.lineTo(64, 112); q.closePath(); q.fill();
    q.shadowBlur = 0; q.fillStyle = '#7a4dff'; q.beginPath(); q.arc(64, 48, 11, 0, 7); q.fill();
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false, transparent: true }));
    s.scale.setScalar(2.3);
    s.center.set(0.5, 0.12);
    s.renderOrder = 20;
    g.add(s);
    g.visible = false;
    this.scene.add(g);
    return g;
  }

  private buildSign() {
    const c = document.createElement('canvas');
    c.width = 640; c.height = 360;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 0.5625), new THREE.MeshBasicMaterial({ map: tex, color: '#b4b0c0' }));
    mesh.visible = false;
    this.scene.add(mesh);
    return { mesh, canvas: c, tex };
  }

  private placeSign(view: View) {
    const m = this.sign.mesh;
    m.visible = view.at === 'space';
    if (view.at !== 'space') return;
    const s = getSpace(view.code)!, y = levelY(s.level);
    if (s.kind === 'room') {
      const wall = -Math.sign(s.z);
      m.scale.setScalar(2.7);
      m.position.set(s.x + s.fx * 0.5, y + 1.75, s.z + wall * (RZ - 0.1));
      m.rotation.set(0, wall > 0 ? Math.PI : 0, 0);
      return;
    }
    const yaw = Math.atan2(-s.fx, -s.fz);
    const [w, h, d, dx] = s.kind === 'window' ? [0.32, 0.885, -0.108, 0] : [0.59, s.kind === 'standing' ? 1.4 : 1.06, -0.218, s.kind === 'team' ? -0.35 : 0];
    m.scale.setScalar(w);
    m.rotation.set(0, yaw, 0);
    m.position.set(dx, h, d).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(new THREE.Vector3(s.x, y, s.z));
  }

  // ---- camera ------------------------------------------------------------

  private aimed(pos: THREE.Vector3, target: THREE.Vector3, fov: number): Pose {
    const d = target.clone().sub(pos);
    return { pos, yaw: Math.atan2(-d.x, -d.z), pitch: Math.atan2(d.y, Math.hypot(d.x, d.z)), fov };
  }

  private poseFor(view: View): Pose {
    const aspect = this.camera.aspect, tall = aspect < 0.85;
    if (view.at === 'building') {
      const a = -0.52 + this.look.yaw, el = clamp(0.47 - this.look.pitch, 0.1, 1.2);
      const dist = (tall ? 128 : clamp(150 / aspect, 86, 118)) * this.look.zoom;
      const target = new THREE.Vector3(0, tall ? 17 : 18.5, 0);
      const pos = new THREE.Vector3(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el)).multiplyScalar(dist).add(target);
      return this.aimed(pos, target, 36);
    }
    if (view.at === 'floor') {
      const y = levelY(view.level), fov = 38, t = Math.tan((fov * Math.PI) / 360);
      // On a phone the long side of the floor runs up the screen.
      const need = tall ? Math.max(29 / t, 15.5 / (t * aspect)) : Math.max(20 / t, 24.5 / (t * aspect));
      const dist = need * this.look.zoom, a = (tall ? Math.PI / 2 : 0) + this.look.yaw, el = clamp(1.02 - this.look.pitch, 0.62, 1.45);
      const target = new THREE.Vector3(tall ? 6 : 0, y, tall ? 0 : 3.6);
      const pos = new THREE.Vector3(Math.sin(a) * Math.cos(el), Math.sin(el), Math.cos(a) * Math.cos(el)).multiplyScalar(dist).add(target);
      return this.aimed(pos, target, fov);
    }
    const s = getSpace(view.code)!, y = levelY(s.level);
    const pos = this.eye(s, y);
    let yaw = Math.atan2(-s.fx, -s.fz), pitch = s.kind === 'window' ? -0.05 : -0.1;
    if (s.kind === 'room') {
      const wall = new THREE.Vector3(s.x + s.fx * 0.5, y + 1.55, s.z - Math.sign(s.z) * RZ);
      ({ yaw, pitch } = this.aimed(pos, wall, 0));
      if (aspect > 1.2) yaw -= 0.16;
    }
    // On a phone the panel covers the lower half, so look down to bring the desk above it.
    if (tall) pitch -= 0.3;
    // Shift the subject left of the detail panel on wide screens.
    if (aspect > 1.2) yaw -= 0.12;
    return { pos, yaw: yaw + this.look.yaw, pitch: clamp(pitch + this.look.pitch, -0.9, 0.7), fov: (tall ? 78 : 62) * this.look.zoom };
  }

  private eye(s: SpaceDef, y: number): THREE.Vector3 {
    if (s.kind === 'room') return new THREE.Vector3(s.x - s.fx * (RX - 0.9), y + 1.95, s.z + Math.sign(s.z) * (RZ - 0.35));
    const back = s.kind === 'window' ? 1.25 : 1.15, h = s.kind === 'standing' ? 1.78 : 1.42;
    return new THREE.Vector3(s.x - s.fx * back, y + h, s.z - s.fz * back);
  }

  private currentPose(): Pose {
    const e = new THREE.Euler().setFromQuaternion(this.camera.quaternion, 'YXZ');
    return { pos: this.camera.position.clone(), yaw: e.y, pitch: e.x, fov: this.camera.fov };
  }

  private applyPose(p: Pose, roll = 0) {
    this.camera.position.copy(p.pos);
    this.camera.rotation.set(p.pitch, p.yaw, roll, 'YXZ');
    if (Math.abs(this.camera.fov - p.fov) > 0.001) { this.camera.fov = p.fov; this.camera.updateProjectionMatrix(); }
    this.camera.updateMatrixWorld();
  }

  // ---- input -------------------------------------------------------------

  private listen() {
    const on = <K extends keyof HTMLElementEventMap>(t: EventTarget, k: K | string, f: (e: never) => void, o?: AddEventListenerOptions) => {
      t.addEventListener(k, f as EventListener, o);
      this.cleanup.push(() => t.removeEventListener(k, f as EventListener));
    };
    const c = this.canvas;
    const place = (e: PointerEvent) => {
      const r = c.getBoundingClientRect();
      this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, 1 - ((e.clientY - r.top) / r.height) * 2);
    };
    on(c, 'pointermove', (e: PointerEvent) => {
      place(e);
      this.pointerInside = true;
      if (!this.drag) return;
      const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
      this.drag.moved = Math.max(this.drag.moved, Math.hypot(dx, dy));
      if (this.drag.moved < 6) return;
      const sit = this.view.at === 'space';
      this.lookGoal.yaw = this.drag.yaw + dx * (sit ? 0.0036 : -0.0045);
      this.lookGoal.pitch = this.drag.pitch + dy * (sit ? 0.0028 : -0.003);
      if (this.view.at === 'floor') this.lookGoal.yaw = clamp(this.lookGoal.yaw, -0.7, 0.7);
      this.lookGoal.pitch = clamp(this.lookGoal.pitch, -0.75, 0.7);
    });
    on(c, 'pointerdown', (e: PointerEvent) => {
      place(e);
      this.pointerInside = true;
      c.setPointerCapture(e.pointerId);
      this.drag = { x: e.clientX, y: e.clientY, moved: 0, yaw: this.lookGoal.yaw, pitch: this.lookGoal.pitch };
    });
    on(c, 'pointerup', (e: PointerEvent) => {
      place(e);
      const click = this.drag && this.drag.moved < 6;
      this.drag = null;
      if (click && !this.fly) {
        const h = this.pick();
        this.setHover(h);
        if (h) this.events.onPick(h);
      }
      if (e.pointerType !== 'mouse') this.pointerInside = false;
    });
    on(c, 'pointercancel', () => { this.drag = null; });
    on(c, 'pointerleave', () => { if (!this.drag) this.pointerInside = false; });
    on(c, 'wheel', (e: WheelEvent) => {
      e.preventDefault();
      this.lookGoal.zoom = clamp(this.lookGoal.zoom * (1 + e.deltaY * 0.0008), 0.6, 1.2);
    }, { passive: false });
    const ro = new ResizeObserver(() => this.resize());
    ro.observe(c);
    this.cleanup.push(() => ro.disconnect());
  }

  private pick(): Hover {
    if (this.view.at === 'space') return null;
    this.ray.setFromCamera(this.pointer, this.camera);
    if (this.view.at === 'building') {
      const hit = this.ray.intersectObjects([...this.floors.values()].map((f) => f.bounds), false)[0];
      const f = hit && [...this.floors.values()].find((v) => v.bounds === hit.object);
      return f ? { type: 'floor', level: f.level } : null;
    }
    const f = this.floors.get(this.view.level)!;
    const hit = this.ray.intersectObject(f.hit, false)[0];
    return hit?.instanceId !== undefined ? { type: 'space', code: f.spaces[hit.instanceId]!.code } : null;
  }

  private markSpace(code: string, on: boolean) {
    this.floors.get(getSpace(code)!.level)?.highlight(code, on);
  }

  private setHover(h: Hover) {
    const a = this.hover, same = a?.type === h?.type && (a?.type === 'floor' ? a.level === (h as { level: number }).level : a?.type === 'space' ? a.code === (h as { code: string }).code : true);
    if (same) return;
    if (a?.type === 'space') this.markSpace(a.code, false);
    this.hover = h;
    if (h?.type === 'space') {
      this.markSpace(h.code, true);
      const s = getSpace(h.code)!;
      this.pin.position.set(s.x, levelY(s.level) + (s.kind === 'room' ? 3 : 1.5), s.z);
    }
    this.pin.visible = h?.type === 'space';
    this.canvas.style.cursor = h ? 'pointer' : 'grab';
    this.events.onHover(h);
  }

  // ---- frame loop --------------------------------------------------------

  private resize() {
    const w = Math.max(1, this.canvas.clientWidth), h = Math.max(1, this.canvas.clientHeight);
    const ratio = Math.min(window.devicePixelRatio || 1, this.quality);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(ratio);
    this.composer.setSize(w, h);
  }

  /** Drops resolution, then bloom, when a machine cannot hold about 35 frames a second. */
  private adapt(dt: number) {
    this.slow = this.slow * 0.96 + (dt > 0.028 ? 0.04 : 0);
    if (this.slow < 0.75 || this.time < 2) return;
    this.slow = 0;
    if (this.quality > 1) { this.quality = 1; this.resize(); }
    else if (this.quality > 0.7) { this.quality = 0.7; this.resize(); }
    else this.bloom.enabled = false;
  }

  private readonly frame = (now: number) => {
    this.raf = requestAnimationFrame(this.frame);
    const dt = Math.min((now - (this.last || now)) / 1000, 0.1);
    this.last = now;
    this.time += dt;
    this.adapt(dt);
    this.update(dt);
    this.composer.render(dt);
  };

  private update(dt: number) {
    const t = this.calm ? 0 : this.time;
    this.city.update(t, this.renderer.getPixelRatio());
    this.lantern.uniforms.t!.value = t;
    this.beams.forEach((b, i) => {
      b.rotation.z = -(i - 3.5) * 0.105 + Math.sin(t * 0.5 + i * 0.9) * 0.05;
      b.rotation.x = -0.3 + Math.sin(t * 0.37 + i) * 0.05;
    });

    const k = 1 - Math.exp(-dt * 9);
    this.look.yaw += (this.lookGoal.yaw - this.look.yaw) * k;
    this.look.pitch += (this.lookGoal.pitch - this.look.pitch) * k;
    this.look.zoom += (this.lookGoal.zoom - this.look.zoom) * k;

    let speed = 0;
    if (this.fly) {
      const f = this.fly;
      f.t = Math.min(1, f.t + dt / f.dur);
      const e = ease(f.t), a = 1 - e;
      const pos = f.from.pos.clone().multiplyScalar(a * a).addScaledVector(f.mid, 2 * a * e).addScaledVector(f.to.pos, e * e);
      const L = THREE.MathUtils.lerp;
      const hump = Math.sin(Math.PI * f.t);
      this.pose = { pos, yaw: L(f.from.yaw, f.to.yaw, e), pitch: L(f.from.pitch, f.to.pitch, e), fov: L(f.from.fov, f.to.fov, e) + hump * 9 };
      if (f.aim) {
        // Keep the chosen space in sight on the way down, and only turn to face its view at the end.
        const at = this.aimed(pos, f.aim, 0), near = this.pose.yaw;
        const yaw = near + Math.atan2(Math.sin(at.yaw - near), Math.cos(at.yaw - near));
        const on = THREE.MathUtils.smoothstep(e, 0, 0.3), off = THREE.MathUtils.smoothstep(e, 0.62, 1);
        this.pose.yaw = L(L(f.from.yaw, yaw, on), f.to.yaw, off);
        this.pose.pitch = L(L(f.from.pitch, at.pitch, on), f.to.pitch, off);
      }
      this.applyPose(this.pose, this.calm ? 0 : hump * f.bank);
      speed = this.calm ? 0 : Math.pow(hump, 2) * 0.1;
      this.lift = L(f.lift, f.liftTo, f.liftTo ? clamp(f.t * 2.4, 0, 1) : clamp(f.t * 1.5 - 0.5, 0, 1));
      if (f.t >= 1) { this.fly = null; this.events.onArrive(this.view); }
    } else {
      const drift = this.calm || this.drag ? 0 : 1;
      this.parallax.lerp(this.pointerInside ? this.pointer : new THREE.Vector2(), 1 - Math.exp(-dt * 3));
      const p = this.poseFor(this.view);
      if (this.view.at === 'space') { p.yaw -= this.parallax.x * 0.045 * drift; p.pitch += this.parallax.y * 0.03 * drift; }
      else {
        const s = this.view.at === 'building' ? 1 : 0.35;
        p.yaw += Math.sin(t * 0.16) * 0.006 * s; p.pitch += Math.sin(t * 0.21) * 0.003 * s;
        p.yaw -= this.parallax.x * 0.012 * drift; p.pitch += this.parallax.y * 0.008 * drift;
      }
      this.pose = p;
      this.applyPose(p);
    }
    this.flight.uniforms.amount!.value = speed;

    // Storeys above the open one rise out of the way, then hide.
    for (const [level, f] of this.floors) {
      const above = level > this.liftLevel && this.liftLevel > 0;
      f.group.position.y = levelY(level) + (above ? ease(this.lift) * (70 + (level - this.liftLevel) * 9) : 0);
      f.group.visible = !(above && this.lift > 0.97);
    }
    this.roof.position.y = TOP + (this.liftLevel ? ease(this.lift) * 130 : 0);
    this.roof.visible = this.liftLevel === 0 || this.lift < 0.97;

    if (!this.fly && this.pointerInside && !(this.drag && this.drag.moved >= 6)) this.setHover(this.pick());
    else if (!this.fly && !this.pointerInside && this.hover && matchMedia('(hover: hover)').matches) this.setHover(null);
    const lit = this.view.at === 'building' ? (this.hover?.type === 'floor' ? this.hover.level : this.forcedFloor) : null;
    for (const [level, f] of this.floors) {
      const g = this.glow.get(level) ?? 0, n = g + ((lit === level ? 1 : 0) - g) * (1 - Math.exp(-dt * 12));
      this.glow.set(level, n);
      f.setGlow(n);
    }

    if (this.hover) {
      // Floors carry the tooltip at the pointer; desks and rooms carry it at the pin.
      const at = this.hover.type === 'floor' ? this.pointer : this.pin.position.clone().project(this.camera);
      this.events.onAnchor(((at.x + 1) / 2) * this.canvas.clientWidth, ((1 - at.y) / 2) * this.canvas.clientHeight);
    }
  }
}
