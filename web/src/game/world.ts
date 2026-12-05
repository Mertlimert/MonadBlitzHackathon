import * as THREE from 'three';
import { bake, bakedModel, blobShadow, box, cloneModel, cyl, glowSprite, glowTexture, mat, mesh, rng } from './assets';

export interface Collider {
  x: number;
  z: number;
  r: number;
}

export const FOG_COLOR = 0xf3c594;
export const BOUND_R = 15.2;
export const SQUARE_R = 11.2;
const FORGE_POS = new THREE.Vector3(-6.6, 0, -7.2);
const FORGE_YAW = 0.38;
export const STONE_POSITIONS: Array<[number, number]> = [
  [9.6, 6.4],
  [12.6, -3.2],
  [-10.2, 8.6],
];
const HOUSES: Array<[number, number, number, number, number, number]> = [
  // x, z, width, depth, wall height, roof colour index
  [-17.5, -2.0, 5.0, 4.2, 2.9, 0],
  [-13.0, -15.0, 4.4, 4.0, 2.7, 1],
  [0.8, -19.5, 5.6, 4.4, 3.2, 0],
  [12.8, -14.4, 4.6, 4.0, 2.8, 2],
  [18.0, -2.6, 4.8, 4.2, 3.0, 1],
  [17.4, 9.4, 4.0, 3.8, 2.6, 0],
  [-17.6, 10.4, 4.2, 3.8, 2.6, 2],
];
const ROOFS = [0xb4533a, 0x8e3f33, 0x4d5f6b];

// ---------------------------------------------------------------------------

function pavingTexture(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(7);
  g.fillStyle = '#8d7a62';
  g.fillRect(0, 0, S, S);
  const rows = 8;
  const rh = S / rows;
  for (let row = 0; row < rows; row++) {
    let x = -r() * 60;
    while (x < S) {
      const w = 54 + r() * 58;
      const l = 60 + r() * 14;
      const hue = 28 + r() * 12;
      const sat = 14 + r() * 12;
      for (const ox of [0, S]) {
        g.fillStyle = `hsl(${hue} ${sat}% ${l}%)`;
        const px = x + 3 - ox + (x + w > S ? 0 : ox === S ? 99999 : 0);
        g.beginPath();
        g.roundRect(ox === 0 ? x + 3 : x + 3 - S, row * rh + 3, w - 6, rh - 6, 7);
        void px;
        g.fill();
        g.fillStyle = 'rgba(255,240,210,0.10)';
        g.fillRect(ox === 0 ? x + 6 : x + 6 - S, row * rh + 5, w - 12, 3);
      }
      x += w;
    }
  }
  // a little grime so it does not look tiled
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(60,40,20,${0.03 + r() * 0.05})`;
    g.beginPath();
    g.arc(r() * S, r() * S, 4 + r() * 22, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(6, 6);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function skyDome(): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#4f7fb2');
  grad.addColorStop(0.22, '#86a6bd');
  grad.addColorStop(0.36, '#e6c09a');
  grad.addColorStop(0.47, '#f8c98f');
  grad.addColorStop(0.5, '#f3c594');
  grad.addColorStop(1.0, '#f3c594');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.SphereGeometry(120, 20, 12), new THREE.MeshBasicMaterial({ map: t, side: THREE.BackSide, fog: false, depthWrite: false }));
  m.renderOrder = -10;
  return m;
}

function makeHouse(w: number, d: number, h: number, roofColor: number): THREE.Group {
  const glb = bakedModel('house');
  if (glb) {
    glb.scale.set(w / 5.2, (h + 1.9) / 4.68, d / 4.6); // house.glb is ~5.7 x 4.7 x 5.2 m
    return glb;
  }
  const g = new THREE.Group();
  const plaster = 0xeadcbd;
  const timber = 0x5a3b24;
  g.add(box(w + 0.16, 0.5, d + 0.16, 0x8c7c6c, 0, 0.25, 0));
  g.add(box(w, h, d, plaster, 0, h / 2 + 0.3, 0));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.2, h + 0.3, 0.2, timber, (sx * w) / 2, h / 2 + 0.3, (sz * d) / 2));
  g.add(box(w + 0.1, 0.16, d + 0.1, timber, 0, h * 0.55 + 0.3, 0));
  g.add(box(w + 0.1, 0.18, d + 0.1, timber, 0, h + 0.28, 0));
  // flared eaves + pyramid roof
  const S2 = Math.SQRT2;
  const eave = mesh(new THREE.CylinderGeometry(0.74, 1, 0.45, 4), mat(roofColor), 0, h + 0.55, 0);
  eave.rotation.y = Math.PI / 4;
  eave.scale.set((w + 1.7) / S2, 1, (d + 1.7) / S2);
  const roof = mesh(new THREE.ConeGeometry(0.76, 1.55, 4), mat(roofColor), 0, h + 1.55, 0);
  roof.rotation.y = Math.PI / 4;
  roof.scale.set((w + 1.7) / S2, 1, (d + 1.7) / S2);
  const cap = box(0.3, 0.3, 0.3, timber, 0, h + 2.35, 0);
  g.add(eave, roof, cap);
  g.add(box(0.5, 1.2, 0.5, 0x8c7c6c, w * 0.26, h + 1.5, -d * 0.18));
  // door + lit windows (front is +Z)
  g.add(box(1.0, 1.8, 0.12, timber, -w * 0.18, 1.2, d / 2 + 0.02));
  g.add(box(0.8, 1.6, 0.14, 0x7a5232, -w * 0.18, 1.15, d / 2 + 0.03));
  const lit = mat(0xffd98a, 0xffb648, 1.0);
  const win = (x: number, y: number, z: number, ry: number) => {
    const fr = box(0.86, 0.86, 0.1, timber, x, y, z);
    fr.rotation.y = ry;
    const gl = mesh(new THREE.BoxGeometry(0.66, 0.66, 0.14), lit, x, y, z);
    gl.rotation.y = ry;
    g.add(fr, gl);
  };
  win(w * 0.24, 1.75, d / 2 + 0.02, 0);
  win(w / 2 + 0.02, 1.75, 0, Math.PI / 2);
  win(-w / 2 - 0.02, 1.75, 0, Math.PI / 2);
  return bake(g);
}

const FOLIAGE = [0x6a8f3a, 0x86a040, 0xc98b2e, 0xb0a23c, 0x557d45, 0xd2a03a];

function makeTree(r: () => number): THREE.Group {
  const variant = Math.floor(r() * 4);
  const glb = bakedModel('tree', String(variant), (o) => {
    // autumn variants: shift the hue of the Leaves* materials
    const shift = [0, 0, -0.1, -0.19][variant];
    if (!shift) return;
    o.traverse((c) => {
      const m = c as THREE.Mesh;
      const src = m.material as THREE.MeshLambertMaterial | undefined;
      if (m.isMesh && src && /^Leaves/.test(src.name)) {
        const cl = src.clone();
        cl.color.offsetHSL(shift, 0.12, 0.05);
        m.material = cl;
      }
    });
  });
  if (glb) {
    const sc = 0.9 + r() * 0.5;
    glb.scale.set(sc, sc * (0.9 + r() * 0.3), sc);
    return glb;
  }
  const g = new THREE.Group();
  if (r() < 0.28) {
    // cypress
    const h = 4.2 + r() * 1.8;
    g.add(cyl(0.12, 0.16, 0.8, 5, 0x5a3f28, 0, 0.4, 0));
    g.add(mesh(new THREE.ConeGeometry(0.75, h, 6), mat(0x3f6a45), 0, 0.6 + h / 2, 0));
  } else {
    const th = 1.3 + r() * 0.6;
    const col = FOLIAGE[Math.floor(r() * FOLIAGE.length)];
    g.add(cyl(0.14, 0.22, th, 5, 0x5a3f28, 0, th / 2, 0));
    const n = 3;
    for (let i = 0; i < n; i++) {
      const rad = 1.25 - i * 0.28 + r() * 0.2;
      const b = mesh(new THREE.IcosahedronGeometry(rad, 0), mat(col), (r() - 0.5) * 0.7, th + 0.5 + i * 0.75, (r() - 0.5) * 0.7);
      b.rotation.set(r() * 3, r() * 3, r() * 3);
      b.scale.y = 0.85;
      g.add(b);
    }
  }
  const s = 0.85 + r() * 0.45;
  g.scale.setScalar(s);
  return bake(g);
}

function makeLantern(): { group: THREE.Group; glow: THREE.Sprite } {
  const glb = bakedModel('lantern');
  let group: THREE.Group;
  let top = 2.05;
  if (glb) {
    group = glb;
    top = 1.62; // 'Lamp' node of lantern.glb sits at (0.52, 1.52, 0)
  } else {
    const g = new THREE.Group();
    const wood = 0x4a3020;
    g.add(box(0.36, 0.14, 0.36, 0x8c7c6c, 0, 0.07, 0));
    g.add(cyl(0.06, 0.08, 2.5, 5, wood, 0, 1.25, 0));
    g.add(box(0.62, 0.07, 0.07, wood, 0.25, 2.42, 0));
    g.add(box(0.03, 0.14, 0.03, 0x222222, 0.5, 2.32, 0));
    const roof = mesh(new THREE.ConeGeometry(0.24, 0.16, 4), mat(0x3a2a22), 0.5, 2.26, 0);
    roof.rotation.y = Math.PI / 4;
    g.add(roof);
    g.add(mesh(new THREE.BoxGeometry(0.24, 0.3, 0.24), mat(0xffd98a, 0xffa23a, 1.6), 0.5, 2.03, 0));
    g.add(box(0.28, 0.04, 0.28, 0x3a2a22, 0.5, 1.87, 0));
    group = bake(g);
  }
  const glow = glowSprite(0xffb050, 2.6, 0.6);
  glow.position.set(glb ? 0.52 : 0.5, top, 0);
  group.add(glow);
  return { group, glow };
}

function makeWell(): THREE.Group {
  const glb = bakedModel('well');
  if (glb) return glb;
  const g = new THREE.Group();
  const stone = 0x9a8c7c;
  const ring = mesh(new THREE.CylinderGeometry(1.0, 1.08, 0.72, 10), mat(stone), 0, 0.36, 0);
  g.add(ring);
  g.add(mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.1, 10), mat(0x857767), 0, 0.74, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.78, 0.78, 0.04, 10), mat(0x2b4a5a), 0, 0.77, 0));
  const wood = 0x5a3b24;
  g.add(box(0.14, 1.9, 0.14, wood, -0.95, 1.3, 0));
  g.add(box(0.14, 1.9, 0.14, wood, 0.95, 1.3, 0));
  g.add(cyl(0.06, 0.06, 2.0, 5, wood, 0, 1.9, 0).rotateZ(Math.PI / 2));
  const r1 = box(2.5, 0.08, 0.9, 0x8e3f33, 0, 2.5, 0.36);
  r1.rotation.x = 0.55;
  const r2 = box(2.5, 0.08, 0.9, 0x8e3f33, 0, 2.5, -0.36);
  r2.rotation.x = -0.55;
  g.add(r1, r2);
  g.add(box(0.02, 0.7, 0.02, 0x2a2a2a, 0.2, 1.55, 0));
  g.add(cyl(0.14, 0.11, 0.22, 6, wood, 0.2, 1.15, 0));
  return bake(g);
}

interface ForgeBuild {
  group: THREE.Group;
  anvilLocal: THREE.Vector3;
  mouthLocal: THREE.Vector3;
  colliders: Array<[number, number, number]>;
}

function makeForge(): ForgeBuild {
  const glb = cloneModel('forge');
  if (glb) {
    // MODEL HOOK: nodes whose name contains "anvil" / "furnace|fire|ocak" are used as anchors if present.
    const group = new THREE.Group();
    group.add(glb);
    group.updateMatrixWorld(true);
    const anvilLocal = new THREE.Vector3(0.55, 0.88, 0.35);
    const mouthLocal = new THREE.Vector3(-1.3, 0.6, -0.15);
    const colliders: Array<[number, number, number]> = [];
    const anvil = glb.getObjectByName('Anvil');
    if (anvil) {
      const bb = new THREE.Box3().setFromObject(anvil);
      if (!bb.isEmpty()) anvilLocal.set((bb.min.x + bb.max.x) / 2, bb.max.y, (bb.min.z + bb.max.z) / 2);
    }
    const fire = glb.getObjectByName('Fire');
    if (fire) {
      const bb = new THREE.Box3().setFromObject(fire);
      if (!bb.isEmpty()) {
        mouthLocal.set((bb.min.x + bb.max.x) / 2, (bb.min.y + bb.max.y) / 2, bb.max.z + 0.05);
        colliders.push([mouthLocal.x, (bb.min.z + bb.max.z) / 2 - 0.2, 1.15]);
      }
    }
    for (const n of ['Barrel', 'ToolRack']) {
      const o = glb.getObjectByName(n);
      if (!o) continue;
      const bb = new THREE.Box3().setFromObject(o);
      if (!bb.isEmpty()) colliders.push([(bb.min.x + bb.max.x) / 2, (bb.min.z + bb.max.z) / 2, 0.42]);
    }
    colliders.push([anvilLocal.x, anvilLocal.z, 0.5]);
    return { group: bake(group), anvilLocal, mouthLocal, colliders };
  }

  const g = new THREE.Group();
  const stone = 0x7f7268;
  const stoneD = 0x6a5f57;
  const wood = 0x5a3b24;
  const steel = 0x3b3e46;
  // packed earth pad
  g.add(box(5.6, 0.07, 4.0, 0x77685a, 0.2, 0.035, -0.4));
  // furnace
  const fx = -1.35;
  const fz = -0.95;
  g.add(box(1.8, 1.25, 1.5, stone, fx, 0.625, fz));
  g.add(box(1.96, 0.14, 1.66, stoneD, fx, 1.3, fz));
  g.add(box(0.22, 0.75, 0.16, stoneD, fx - 0.5, 0.5, fz + 0.76));
  g.add(box(0.22, 0.75, 0.16, stoneD, fx + 0.5, 0.5, fz + 0.76));
  g.add(box(1.22, 0.2, 0.16, stoneD, fx, 0.95, fz + 0.76));
  g.add(box(1.3, 0.14, 0.4, stoneD, fx, 0.1, fz + 0.9));
  g.add(mesh(new THREE.BoxGeometry(0.8, 0.62, 0.1), mat(0xff8a2a, 0xff5a12, 2.2), fx, 0.52, fz + 0.72));
  const hood = mesh(new THREE.CylinderGeometry(0.42, 1.12, 0.95, 4), mat(stone), fx, 1.84, fz);
  hood.rotation.y = Math.PI / 4;
  g.add(hood);
  g.add(box(0.6, 1.3, 0.6, stoneD, fx, 2.9, fz));
  g.add(box(0.72, 0.12, 0.72, stone, fx, 3.58, fz));
  // coal
  const cr = rng(3);
  for (let i = 0; i < 6; i++) {
    const hot = i < 2;
    const c = mesh(new THREE.DodecahedronGeometry(0.13 + cr() * 0.1, 0), hot ? mat(0xff7a2a, 0xff4a10, 1.6) : mat(0x25211f), fx + 1.2 + cr() * 0.5, 0.14, fz + 0.5 + cr() * 0.6);
    g.add(c);
  }
  // anvil on a stump
  const ax = 0.55;
  const az = 0.35;
  g.add(cyl(0.3, 0.34, 0.5, 8, 0x6b4a2c, ax, 0.25, az));
  g.add(box(0.36, 0.1, 0.26, steel, ax, 0.55, az));
  g.add(box(0.2, 0.16, 0.16, steel, ax, 0.68, az));
  g.add(box(0.58, 0.13, 0.24, steel, ax - 0.03, 0.815, az));
  const horn = mesh(new THREE.ConeGeometry(0.1, 0.32, 6), mat(steel), ax + 0.42, 0.82, az);
  horn.rotation.z = -Math.PI / 2;
  g.add(horn);
  // quench barrel
  g.add(cyl(0.38, 0.33, 0.8, 8, 0x6b4a2c, 1.95, 0.4, 0.2));
  g.add(cyl(0.39, 0.39, 0.06, 8, 0x2a2a2a, 1.95, 0.62, 0.2));
  g.add(cyl(0.31, 0.31, 0.03, 8, 0x3a6a7a, 1.95, 0.79, 0.2));
  // workbench with tools under a small awning
  const bx = 1.5;
  const bz = -1.7;
  g.add(box(1.9, 0.1, 0.7, wood, bx, 0.85, bz));
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) g.add(box(0.1, 0.8, 0.1, wood, bx + sx * 0.85, 0.4, bz + sz * 0.27));
  g.add(box(0.5, 0.05, 0.07, 0x9aa0a6, bx - 0.4, 0.93, bz + 0.1));
  g.add(box(0.07, 0.05, 0.4, 0x6b4a2c, bx + 0.2, 0.93, bz));
  g.add(box(0.16, 0.1, 0.12, steel, bx + 0.2, 0.95, bz - 0.2));
  g.add(box(0.7, 0.04, 0.08, 0xcfd6dc, bx + 0.55, 0.92, bz + 0.15));
  for (const sx of [-1.1, 1.1]) g.add(box(0.14, 2.7, 0.14, wood, bx + sx, 1.35, bz - 0.35));
  const awn = box(2.8, 0.08, 1.7, 0x8e3f33, bx, 2.62, bz + 0.2);
  awn.rotation.x = 0.3;
  g.add(awn);
  // sword rack
  g.add(box(1.2, 0.08, 0.08, wood, bx, 1.75, bz - 0.33));
  for (let i = 0; i < 3; i++) g.add(box(0.07, 0.8, 0.02, 0xcfd6dc, bx - 0.4 + i * 0.4, 1.4, bz - 0.28));

  return {
    group: bake(g),
    anvilLocal: new THREE.Vector3(ax, 0.88, az),
    mouthLocal: new THREE.Vector3(fx, 0.55, fz + 0.8),
    colliders: [
      [fx, fz, 1.25],
      [ax, az, 0.5],
      [1.95, 0.2, 0.5],
      [bx - 0.5, bz, 0.7],
      [bx + 0.5, bz, 0.7],
    ],
  };
}

// ---------------------------------------------------------------------------

export class MetinStone {
  readonly group = new THREE.Group();
  readonly pos: THREE.Vector3;
  ready = true;
  private body = new THREE.Group();
  private crystalMat: THREE.MeshLambertMaterial | null = null;
  private aura: THREE.Sprite;
  private ground: THREE.Mesh;
  private shake = 0;
  private respawnAt = 0;
  private scaleY = 1;
  private t = Math.random() * 10;
  /** glb only: 'Rubble' stays on the ground while Rock + Glow collapse */
  private squash: THREE.Object3D[] = [];
  readonly color: [number, number, number] = [0.35, 0.9, 1];
  onRespawn: ((s: MetinStone) => void) | undefined;

  constructor(x: number, z: number, seed: number) {
    this.pos = new THREE.Vector3(x, 0, z);
    this.group.position.copy(this.pos);
    const glb = cloneModel('metin_stone');
    let auraColor = 0x4fdcff;
    if (glb) {
      glb.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        const src = m.material as THREE.MeshLambertMaterial;
        if (src.name === 'Glow') {
          this.crystalMat = this.crystalMat ?? src.clone();
          m.material = this.crystalMat;
        }
      });
      for (const n of ['Rock', 'Glow']) {
        const o = glb.getObjectByName(n);
        if (o) this.squash.push(o);
      }
      glb.rotation.y = seed * 2.1;
      this.body.add(glb);
      auraColor = 0xa25cff;
      this.color[0] = 0.7;
      this.color[1] = 0.4;
      this.color[2] = 1;
    } else {
      const r = rng(seed * 97 + 5);
      const rock = 0x3e3650;
      const g = new THREE.Group();
      const main = mesh(new THREE.DodecahedronGeometry(0.78, 0), mat(rock), 0, 1.0, 0);
      main.scale.set(1, 1.55, 0.95);
      main.rotation.set(r() * 0.4, r() * 6, r() * 0.3);
      g.add(main);
      for (let i = 0; i < 3; i++) {
        const a = r() * 6.28;
        const s = mesh(new THREE.DodecahedronGeometry(0.4 + r() * 0.2, 0), mat(i ? 0x4a4260 : 0x352e46), Math.cos(a) * 0.72, 0.32, Math.sin(a) * 0.72);
        s.rotation.set(r() * 3, r() * 3, r() * 3);
        g.add(s);
      }
      this.body.add(bake(g, false));
      this.crystalMat = new THREE.MeshLambertMaterial({ color: 0x9ff3ff, emissive: 0x38d8ff, emissiveIntensity: 1.4, flatShading: true });
      const cg = new THREE.OctahedronGeometry(0.2, 0);
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * 6.28 + r();
        const y = 0.5 + r() * 1.5;
        const rad = 0.62 - Math.abs(y - 1.1) * 0.22;
        const c = new THREE.Mesh(cg, this.crystalMat);
        c.position.set(Math.cos(a) * rad, y, Math.sin(a) * rad);
        c.scale.set(0.55, 1.5 + r(), 0.55);
        c.rotation.set((r() - 0.5) * 1.2, r() * 3, (r() - 0.5) * 1.2);
        this.body.add(c);
      }
    }
    this.group.add(this.body);
    this.aura = glowSprite(auraColor, 3.6, 0.45);
    this.aura.position.y = 1.1;
    this.group.add(this.aura);
    this.ground = new THREE.Mesh(
      new THREE.PlaneGeometry(4.4, 4.4).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glowTexture(), color: auraColor, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.ground.position.y = 0.05;
    this.group.add(this.ground);
    this.group.add(blobShadow(2.4));
  }

  hit(): void {
    this.shake = 0.16;
  }

  crack(cooldownMs: number): void {
    this.ready = false;
    this.shake = 0.3;
    this.respawnAt = performance.now() + Math.max(2400, cooldownMs) + 500;
  }

  update(dt: number): void {
    this.t += dt;
    if (!this.ready && performance.now() > this.respawnAt) {
      this.ready = true;
      this.onRespawn?.(this);
    }
    const target = this.ready ? 1 : 0.32;
    this.scaleY += (target - this.scaleY) * (1 - Math.exp(-dt * (this.ready ? 5 : 14)));
    const sq = 1 + (1 - this.scaleY) * 0.25;
    if (this.squash.length) for (const o of this.squash) o.scale.set(sq, Math.max(0.02, (this.scaleY - 0.32) / 0.68), sq);
    else this.body.scale.set(sq, this.scaleY, sq);
    if (this.shake > 0) {
      this.shake -= dt;
      this.body.position.x = (Math.random() - 0.5) * 0.09;
      this.body.position.z = (Math.random() - 0.5) * 0.09;
    } else {
      this.body.position.x = this.body.position.z = 0;
    }
    const pulse = 0.75 + Math.sin(this.t * 2.4) * 0.25;
    const on = (this.scaleY - 0.32) / 0.68;
    this.aura.material.opacity = 0.42 * pulse * on;
    (this.ground.material as THREE.MeshBasicMaterial).opacity = 0.45 * pulse * on;
    if (this.crystalMat) this.crystalMat.emissiveIntensity = 0.15 + 1.5 * pulse * on;
  }
}

// ---------------------------------------------------------------------------

export class World {
  readonly colliders: Collider[] = [];
  readonly stones: MetinStone[] = [];
  readonly anvil = new THREE.Vector3();
  readonly furnaceMouth = new THREE.Vector3();
  readonly smithPos = new THREE.Vector3();
  readonly smithYaw = FORGE_YAW;
  readonly sun: THREE.DirectionalLight;
  private forgeLight: THREE.PointLight;
  private forgeGlow: THREE.Sprite;
  private lanternGlows: THREE.Sprite[] = [];
  private t = 0;

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(FOG_COLOR);
    scene.fog = new THREE.Fog(FOG_COLOR, 24, 78);
    scene.add(skyDome());

    // --- light: golden hour, hemisphere + one directional with a single static shadow map
    scene.add(new THREE.HemisphereLight(0xffe2c0, 0x6a5a48, 1.55));
    const sun = new THREE.DirectionalLight(0xffc48a, 2.9);
    sun.position.set(-26, 24, -16);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -30;
    sc.right = 30;
    sc.top = 30;
    sc.bottom = -30;
    sc.near = 1;
    sc.far = 90;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    this.sun = sun;
    const sunDisc = glowSprite(0xffd9a0, 46, 0.9);
    sunDisc.position.set(-70, 26, -78);
    scene.add(sunDisc);

    // --- ground
    const ground = new THREE.Mesh(new THREE.CircleGeometry(110, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x9aa456 }));
    ground.receiveShadow = true;
    scene.add(ground);
    const dirt = new THREE.Mesh(new THREE.CircleGeometry(SQUARE_R + 0.9, 40).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xa98f66 }));
    dirt.position.y = 0.012;
    dirt.receiveShadow = true;
    scene.add(dirt);
    const paving = new THREE.Mesh(new THREE.CircleGeometry(SQUARE_R, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: pavingTexture() }));
    paving.position.y = 0.024;
    paving.receiveShadow = true;
    scene.add(paving);
    const path = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 16).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xb39a70 }));
    path.position.set(0, 0.014, SQUARE_R + 7.4);
    path.receiveShadow = true;
    scene.add(path);

    const r = rng(20261205);

    // grass patches for a bit of variety
    const patchGeo = new THREE.CircleGeometry(1, 9).rotateX(-Math.PI / 2);
    const patchA = new THREE.InstancedMesh(patchGeo, new THREE.MeshLambertMaterial({ color: 0x8a9a4c }), 26);
    const patchB = new THREE.InstancedMesh(patchGeo, new THREE.MeshLambertMaterial({ color: 0xaab262 }), 26);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < 52; i++) {
      const a = r() * Math.PI * 2;
      const d = 13.5 + r() * 26;
      dummy.position.set(Math.cos(a) * d, 0.006 + (i % 2) * 0.002, Math.sin(a) * d);
      dummy.scale.set(1.5 + r() * 3.5, 1, 1.2 + r() * 2.6);
      dummy.rotation.y = r() * 3;
      dummy.updateMatrix();
      (i % 2 ? patchA : patchB).setMatrixAt(i >> 1, dummy.matrix);
    }
    patchA.receiveShadow = patchB.receiveShadow = true;
    scene.add(patchA, patchB);

    // distant hills (fade into the fog)
    const hills = new THREE.Group();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + r() * 0.4;
      const d = 62 + r() * 14;
      const h = mesh(new THREE.ConeGeometry(16 + r() * 12, 8 + r() * 9, 6), mat(0x7f8d58), Math.cos(a) * d, 3, Math.sin(a) * d);
      h.rotation.y = r() * 3;
      hills.add(h);
    }
    scene.add(bake(hills, false));

    // --- well
    const well = makeWell();
    scene.add(well);
    this.colliders.push({ x: 0, z: 0, r: 1.35 });

    // --- houses
    for (const [x, z, w, d, h, ci] of HOUSES) {
      const house = makeHouse(w, d, h, ROOFS[ci]);
      house.position.set(x, 0, z);
      house.rotation.y = Math.atan2(-x, -z);
      scene.add(house);
      this.colliders.push({ x, z, r: Math.max(w, d) * 0.62 });
    }

    // --- forge
    const forge = makeForge();
    forge.group.position.copy(FORGE_POS);
    forge.group.rotation.y = FORGE_YAW;
    scene.add(forge.group);
    forge.group.updateMatrixWorld(true);
    this.anvil.copy(forge.anvilLocal).applyMatrix4(forge.group.matrixWorld);
    this.furnaceMouth.copy(forge.mouthLocal).applyMatrix4(forge.group.matrixWorld);
    this.smithPos.copy(forge.anvilLocal).add(new THREE.Vector3(0.36, 0, -0.8)).setY(0).applyMatrix4(forge.group.matrixWorld);
    for (const [cx, cz, cr] of forge.colliders) {
      const p = new THREE.Vector3(cx, 0, cz).applyMatrix4(forge.group.matrixWorld);
      this.colliders.push({ x: p.x, z: p.z, r: cr });
    }
    this.colliders.push({ x: this.smithPos.x, z: this.smithPos.z, r: 0.45 });
    this.forgeLight = new THREE.PointLight(0xff7a30, 9, 9, 1.6);
    this.forgeLight.position.copy(this.furnaceMouth).add(new THREE.Vector3(0.3, 0.5, 0.8));
    scene.add(this.forgeLight);
    this.forgeGlow = glowSprite(0xff6a20, 2.8, 0.75);
    this.forgeGlow.position.copy(this.furnaceMouth).add(new THREE.Vector3(0.05, 0.05, 0.15));
    scene.add(this.forgeGlow);

    // --- lanterns
    const lanternSpots: Array<[number, number]> = [];
    for (const a of [0.55, 2.3, 4.7, 5.45]) lanternSpots.push([Math.sin(a) * 9.6, Math.cos(a) * 9.6]);
    lanternSpots.push([-2.4, SQUARE_R + 4.2], [2.4, SQUARE_R + 4.2]);
    for (const [x, z] of lanternSpots) {
      const l = makeLantern();
      l.group.position.set(x, 0, z);
      l.group.rotation.y = Math.atan2(-x, -z) - Math.PI / 2;
      scene.add(l.group);
      this.lanternGlows.push(l.glow);
      this.colliders.push({ x, z, r: 0.28 });
    }

    // --- metin stones
    STONE_POSITIONS.forEach(([x, z], i) => {
      const s = new MetinStone(x, z, i + 1);
      scene.add(s.group);
      this.stones.push(s);
      this.colliders.push({ x, z, r: 1.05 });
    });

    // --- trees
    const blocked = (x: number, z: number, pad: number) => {
      for (const c of this.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + pad) return true;
      return Math.abs(x) < 3 && z > 10; // keep the gate path clear
    };
    let placed = 0;
    for (let i = 0; i < 400 && placed < 30; i++) {
      const a = r() * Math.PI * 2;
      const d = 18.5 + r() * 20;
      const x = Math.sin(a) * d;
      const z = Math.cos(a) * d;
      if (blocked(x, z, 2.6)) continue;
      if (z > 15 && Math.abs(x) < 14) continue; // nothing tall between the camera and the square
      const tree = makeTree(r);
      tree.position.set(x, 0, z);
      tree.rotation.y = r() * 6;
      scene.add(tree);
      this.colliders.push({ x, z, r: 0.5 });
      placed++;
    }

    // --- fence ring with a gate to the south
    const FR = 16.4;
    const steps = 52;
    const posts: Array<[number, number] | null> = [];
    for (let i = 0; i < steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      const x = Math.sin(a) * FR;
      const z = Math.cos(a) * FR;
      let skip = Math.abs(x) < 2.6 && z > 0;
      for (const [hx, hz, hw, hd] of HOUSES) if (Math.hypot(hx - x, hz - z) < Math.max(hw, hd) * 0.62 + 1.1) skip = true;
      posts.push(skip ? null : [x, z]);
    }
    const fenceGlb = bakedModel('fence');
    const fenceMesh = fenceGlb?.children.find((c) => (c as THREE.Mesh).isMesh) as THREE.Mesh | undefined;
    if (fenceMesh) {
      // fence.glb: 2 m segment along X, one instanced draw call for the whole ring
      const segs: THREE.Matrix4[] = [];
      for (let i = 0; i < steps; i++) {
        const a = posts[i];
        const b = posts[(i + 1) % steps];
        if (!a || !b) continue;
        dummy.position.set((a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2);
        dummy.rotation.set(0, Math.atan2(b[0] - a[0], b[1] - a[1]) - Math.PI / 2, 0);
        dummy.scale.set(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, 1, 1);
        dummy.updateMatrix();
        segs.push(dummy.matrix.clone());
      }
      const inst = new THREE.InstancedMesh(fenceMesh.geometry, fenceMesh.material, segs.length);
      segs.forEach((m, i) => inst.setMatrixAt(i, m));
      inst.castShadow = true;
      scene.add(inst);
    }
    const postList = fenceMesh ? [] : posts.filter((p): p is [number, number] => !!p);
    const woodMat = new THREE.MeshLambertMaterial({ color: 0x6b4a2c, flatShading: true });
    const postMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.16, 1.05, 0.16), woodMat, postList.length);
    postList.forEach(([x, z], i) => {
      dummy.position.set(x, 0.52, z);
      dummy.scale.set(1, 1, 1);
      dummy.rotation.set(0, Math.atan2(x, z), 0);
      dummy.updateMatrix();
      postMesh.setMatrixAt(i, dummy.matrix);
    });
    postMesh.castShadow = true;
    scene.add(postMesh);
    const rails: THREE.Matrix4[] = [];
    for (let i = 0; i < steps; i++) {
      const a = posts[i];
      const b = posts[(i + 1) % steps];
      if (!a || !b || fenceMesh) continue;
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (const y of [0.42, 0.82]) {
        dummy.position.set((a[0] + b[0]) / 2, y, (a[1] + b[1]) / 2);
        dummy.rotation.set(0, Math.atan2(b[0] - a[0], b[1] - a[1]), 0);
        dummy.scale.set(1, 1, len);
        dummy.updateMatrix();
        rails.push(dummy.matrix.clone());
      }
    }
    const railMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.06, 0.09, 1), woodMat, rails.length);
    rails.forEach((m, i) => railMesh.setMatrixAt(i, m));
    railMesh.castShadow = true;
    scene.add(railMesh);

    // --- optional glb dressing: crates by the forge, banners at the gate
    const extras: Array<['crate' | 'banner', number, number, number]> = [
      ['crate', FORGE_POS.x + 3.3, FORGE_POS.z - 1.6, 0.3],
      ['crate', FORGE_POS.x + 4.2, FORGE_POS.z - 1.9, 1.1],
      ['crate', 9.2, -8.4, 0.5],
      ['banner', -2.7, SQUARE_R + 0.9, Math.PI / 2],
      ['banner', 2.7, SQUARE_R + 0.9, Math.PI / 2],
    ];
    for (const [name, x, z, ry] of extras) {
      const o = bakedModel(name);
      if (!o) continue;
      o.position.set(x, 0, z);
      o.rotation.y = ry;
      scene.add(o);
      this.colliders.push({ x, z, r: name === 'crate' ? 0.55 : 0.25 });
    }

    // --- small rocks and grass tufts
    const rockMesh = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.3, 0), new THREE.MeshLambertMaterial({ color: 0x9a8f80, flatShading: true }), 18);
    const tuftMesh = new THREE.InstancedMesh(new THREE.ConeGeometry(0.16, 0.42, 4), new THREE.MeshLambertMaterial({ color: 0x7d9440, flatShading: true }), 70);
    for (let i = 0; i < 18; i++) {
      const a = r() * 6.28;
      const d = 12.4 + r() * 10;
      dummy.position.set(Math.sin(a) * d, 0.08, Math.cos(a) * d);
      dummy.rotation.set(r() * 3, r() * 3, r() * 3);
      dummy.scale.set(0.6 + r() * 1.2, 0.5 + r() * 0.6, 0.6 + r() * 1.2);
      dummy.updateMatrix();
      rockMesh.setMatrixAt(i, dummy.matrix);
    }
    for (let i = 0; i < 70; i++) {
      const a = r() * 6.28;
      const d = 12.2 + r() * 16;
      dummy.position.set(Math.sin(a) * d, 0.2, Math.cos(a) * d);
      dummy.rotation.set(0, r() * 3, 0);
      dummy.scale.set(0.8 + r() * 0.8, 0.7 + r() * 0.9, 0.8 + r() * 0.8);
      dummy.updateMatrix();
      tuftMesh.setMatrixAt(i, dummy.matrix);
    }
    rockMesh.castShadow = true;
    scene.add(rockMesh, tuftMesh);
  }

  update(dt: number): void {
    this.t += dt;
    const f = 0.82 + Math.sin(this.t * 9.1) * 0.08 + Math.sin(this.t * 23.7) * 0.06 + Math.sin(this.t * 3.3) * 0.06;
    this.forgeLight.intensity = 9 * f;
    this.forgeGlow.material.opacity = 0.7 * f;
    for (let i = 0; i < this.lanternGlows.length; i++) {
      this.lanternGlows[i].material.opacity = 0.5 + Math.sin(this.t * 5 + i * 1.7) * 0.06 + Math.sin(this.t * 13 + i) * 0.04;
    }
    for (const s of this.stones) s.update(dt);
  }

  /** Pushes a point out of every collider and keeps it inside the village. */
  resolve(p: THREE.Vector3, radius: number): void {
    for (const c of this.colliders) {
      const dx = p.x - c.x;
      const dz = p.z - c.z;
      const min = c.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        p.x = c.x + (dx / d) * min;
        p.z = c.z + (dz / d) * min;
      }
    }
    const d = Math.hypot(p.x, p.z);
    if (d > BOUND_R) {
      p.x *= BOUND_R / d;
      p.z *= BOUND_R / d;
    }
  }
}
