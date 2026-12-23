import * as THREE from 'three';
import { rng } from '@rayfin-app/shared';
import { cityMaterial, skyMaterial, trafficMaterial } from './shaders';

const BLOCK = 60;
const ROAD = 13;

/** One street block seen from above, tiled across the ground. */
function groundTexture(): THREE.CanvasTexture {
  const S = 1024, k = S / BLOCK;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const rand = rng('ground');
  g.fillStyle = '#0c0915';
  g.fillRect(0, 0, S, S);
  const r = (ROAD / 2) * k;
  g.fillStyle = '#17131f';
  g.fillRect(0, 0, S, r); g.fillRect(0, S - r, S, r); g.fillRect(0, 0, r, S); g.fillRect(S - r, 0, r, S);
  g.strokeStyle = '#4a3523'; g.lineWidth = 3;
  g.strokeRect(r, r, S - 2 * r, S - 2 * r);
  g.globalCompositeOperation = 'lighter';
  const pool = (x: number, y: number, rad: number, col: string) => {
    const q = g.createRadialGradient(x, y, 0, x, y, rad);
    q.addColorStop(0, col); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  };
  for (let i = 0; i < 6; i++) {
    const t = r + ((S - 2 * r) * (i + 0.5)) / 6;
    for (const [x, y] of [[t, r], [t, S - r], [r, t], [S - r, t]] as const) {
      pool(x, y, 86, 'rgba(255,150,48,0.42)');
      pool(x, y, 12, 'rgba(255,214,150,0.95)');
    }
  }
  g.globalCompositeOperation = 'source-over';
  g.setLineDash([18, 22]); g.strokeStyle = 'rgba(230,220,255,0.20)'; g.lineWidth = 2;
  for (const e of [1, S - 1]) { g.beginPath(); g.moveTo(r, e); g.lineTo(S - r, e); g.moveTo(e, r); g.lineTo(e, S - r); g.stroke(); }
  g.setLineDash([]);
  g.fillStyle = 'rgba(225,215,245,0.20)';
  for (let i = 0; i < 6; i++) {
    const o = (i + 0.5) * (r / 6);
    for (const [x, y, w, h] of [[o, r + 6, 6, 26], [S - o, r + 6, 6, 26], [o, S - r - 32, 6, 26], [S - o, S - r - 32, 6, 26], [r + 6, o, 26, 6], [r + 6, S - o, 26, 6], [S - r - 32, o, 26, 6], [S - r - 32, S - o, 26, 6]] as const) g.fillRect(x, y, w, h);
  }
  for (let i = 0; i < 46; i++) {
    g.fillStyle = `rgba(${150 + rand() * 90},${140 + rand() * 80},${170 + rand() * 80},0.20)`;
    const along = r + rand() * (S - 2 * r - 40), edge = rand() < 0.5 ? r - 26 : S - r + 6;
    if (rand() < 0.5) g.fillRect(along, edge, 38, 17); else g.fillRect(edge, along, 17, 38);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Warm forecourt around the tower with paths, trees and people. */
function plazaTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 1024;
  const g = c.getContext('2d')!;
  const rand = rng('plaza');
  g.fillStyle = '#5a3a1c'; g.fillRect(0, 0, 1024, 1024);
  g.strokeStyle = 'rgba(20,10,5,0.35)'; g.lineWidth = 2;
  for (let i = 0; i <= 32; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 1024); g.moveTo(0, i * 32); g.lineTo(1024, i * 32); g.stroke(); }
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 60; i++) {
    const e = rand() * 1024, side = Math.floor(rand() * 4), o = 60 + rand() * 90;
    const [x, y] = [[e, o], [e, 1024 - o], [o, e], [1024 - o, e]][side]!;
    const q = g.createRadialGradient(x!, y!, 0, x!, y!, 70);
    q.addColorStop(0, 'rgba(255,190,90,0.55)'); q.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = q; g.fillRect(x! - 70, y! - 70, 140, 140);
  }
  g.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 170; i++) {
    g.fillStyle = rand() < 0.8 ? '#120a08' : '#e8d9c4';
    const e = rand() * 1024, side = Math.floor(rand() * 4), o = 20 + rand() * 150;
    const [x, y] = [[e, o], [e, 1024 - o], [o, e], [1024 - o, e]][side]!;
    g.beginPath(); g.ellipse(x!, y!, 5, 3.4, rand() * 3, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export interface City { group: THREE.Group; update(t: number, pixelRatio: number): void }

export function buildCity(): City {
  const group = new THREE.Group();
  const rand = rng('city');

  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 32, 20), skyMaterial());
  sky.renderOrder = -10;
  group.add(sky);

  const map = groundTexture();
  map.repeat.set(16, 16);
  // The tower's block is centred on the origin, so roads fall half a block away.
  map.offset.set(0.5, 0.5);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK * 16, BLOCK * 16), new THREE.MeshBasicMaterial({ map }));
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  const plaza = new THREE.Mesh(new THREE.PlaneGeometry(BLOCK - ROAD - 1, BLOCK - ROAD - 1), new THREE.MeshBasicMaterial({ map: plazaTexture() }));
  plaza.rotation.x = -Math.PI / 2;
  plaza.position.y = 0.06;
  group.add(plaza);

  const boxes: { x: number; z: number; w: number; d: number; h: number }[] = [];
  const N = 7;
  for (let i = -N; i <= N; i++) for (let j = -N; j <= N; j++) {
    if (i === 0 && j === 0) continue;
    const ring = Math.max(Math.abs(i), Math.abs(j));
    const cx = i * BLOCK, cz = j * BLOCK, inner = BLOCK - ROAD - 4;
    // Keep the first ring low on the south and east so the tower reads clearly.
    const cap = ring === 1 ? (j > 0 || i > 0 ? 9 : 20) : ring === 2 ? 30 : 74;
    const split = ring < 3 ? 3 : 2;
    const cell = inner / split;
    for (let a = 0; a < split; a++) for (let b = 0; b < split; b++) {
      if (rand() < (ring === 1 ? 0.24 : 0.1)) continue;
      const w = cell * (0.55 + rand() * 0.35), d = cell * (0.55 + rand() * 0.35);
      const h = 5 + cap * Math.pow(rand(), 1.7);
      const x = cx - inner / 2 + cell * (a + 0.5), z = cz - inner / 2 + cell * (b + 0.5);
      boxes.push({ x, z, w, d, h });
      if (h > 34 && rand() < 0.6) boxes.push({ x, z, w: w * 0.62, d: d * 0.62, h: h * 1.28 });
    }
  }
  const geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const seeds = new Float32Array(boxes.map(() => rand()));
  geo.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
  const blocks = new THREE.InstancedMesh(geo, cityMaterial(), boxes.length);
  const m = new THREE.Matrix4();
  boxes.forEach((b, i) => blocks.setMatrixAt(i, m.makeScale(b.w, b.h, b.d).setPosition(b.x, 0, b.z)));
  blocks.frustumCulled = false;
  group.add(blocks);

  // Red aircraft-warning lights on the tall ones.
  const tall = boxes.filter((b) => b.h > 48);
  const tip = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(tall.flatMap((b) => [b.x, b.h + 1, b.z]), 3));
  const tipMat = new THREE.PointsMaterial({ color: '#ff2a3c', size: 2.6, transparent: true, fog: false });
  group.add(new THREE.Points(tip, tipMat));

  const cars = 900, pos = new Float32Array(cars * 3), lane = new Float32Array(cars * 4);
  for (let i = 0; i < cars; i++) {
    const road = (Math.floor(rand() * 9) - 4.5) * BLOCK, dir = rand() < 0.5 ? 1 : -1, axis = rand() < 0.5 ? 1 : 0;
    pos[i * 3] = (rand() * 2 - 1) * 420;
    lane.set([road + dir * (axis ? 2.6 : -2.6), axis, dir * (7 + rand() * 7), 0], i * 4);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  cg.setAttribute('lane', new THREE.BufferAttribute(lane, 4));
  const traffic = trafficMaterial();
  const pts = new THREE.Points(cg, traffic);
  pts.frustumCulled = false;
  group.add(pts);

  const treeGeo = new THREE.IcosahedronGeometry(1, 1);
  const trees = new THREE.InstancedMesh(treeGeo, new THREE.MeshStandardMaterial({ color: '#4d3a22', emissive: '#3a2410', emissiveIntensity: 0.7, flatShading: true }), 44);
  for (let i = 0; i < 44; i++) {
    const side = i % 4, t = -20 + ((i >> 2) / 10) * 40, s = 0.9 + rand() * 0.7;
    const [x, z] = side === 0 ? [t, 20] : side === 1 ? [t, -20] : side === 2 ? [25 * 0.92, t] : [-25 * 0.92, t];
    trees.setMatrixAt(i, m.makeScale(s, s * 1.25, s).setPosition(x!, 1.5, z!));
  }
  group.add(trees);

  return {
    group,
    update(t, pixelRatio) {
      traffic.uniforms.t!.value = t;
      traffic.uniforms.px!.value = pixelRatio;
      tipMat.opacity = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.8));
    },
  };
}
