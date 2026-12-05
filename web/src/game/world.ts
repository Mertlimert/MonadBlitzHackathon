import * as THREE from 'three';
import { createAtmosphere } from './atmosphere';
import { createGrass } from './grass';
import { createHerd } from './animals';
import { bake, bakedModel, blobShadow, box, cloneModel, cyl, glowSprite, glowTexture, instancedModel, mat, mesh, rng } from './assets';

export interface Collider {
  x: number;
  z: number;
  r: number;
}

/*
 * Village plan ("Demirci Köyü"). +Z is south, towards the camera, which always looks north.
 *  - One round paved square with the well in the middle: the single big gathering space, kept open.
 *  - The smithy closes the north side, straight ahead of the camera: tall chimney with smoke, fire and lamps.
 *    It is the landmark you see first from the spawn point.
 *  - The market corner fills the west side (three stalls, crates); a signpost stands at the crossroads east of the well.
 *  - A stone wall with towers wraps the north half. The south half (camera side) only has a low fence,
 *    so stone never comes between the camera and the player.
 *  - The east gate opens onto a short dirt path to the metin clearing: darker ground, a ring of rocks
 *    and cypresses, purple light and fireflies. Anvil -> stone is about 20 m, ~4.5 s of walking.
 * Time of day: dusk. Warm low sun from the west, cool lilac sky light, so fire, lamps and sword glows read strongly.
 */
export const FOG_COLOR = 0x8f7189;
export const SQUARE_R = 10;
const WALL_R = 13.4;
/** radius the player can walk inside the walls */
export const BOUND_R = 12.4;
const GATE_A = (105 * Math.PI) / 180;
/** half width of the walkable path from the gate to the clearing */
const PATH_HALF = 1.25;
export const CLEARING = new THREE.Vector2(25.0, -3.4);
/** big enough for a crowd: five stones on a ring, room to stand around each */
export const CLEARING_R = 9.0;
/** duel arena south of the square, reached through a gap in the fence */
export const ARENA = new THREE.Vector2(0, 27);
export const ARENA_R = 7.5;
const FORGE_POS = new THREE.Vector3(-0.4, 0, -8.0);
const FORGE_YAW = 0;
// ring of five, leaving the side the path comes in from (angle PI) open
export const STONE_POSITIONS: Array<[number, number]> = [1.05, 2.09, 3.14, 4.19, 5.24].map((k) => {
  const a = Math.PI + k;
  return [CLEARING.x + Math.cos(a) * 4.8, CLEARING.y + Math.sin(a) * 4.8];
});
const ROOFS = [0xb4533a, 0x8e3f33, 0x4d5f6b];

const polar = (a: number, r: number): [number, number] => [Math.sin(a) * r, Math.cos(a) * r];
const GATE_IN = polar(GATE_A, BOUND_R - 1.0);
/** where the south path leaves the square */
const SOUTH_IN: [number, number] = [0, BOUND_R - 1.0];

function closestOnSeg(px: number, pz: number, ax: number, az: number, bx: number, bz: number, out: THREE.Vector2): THREE.Vector2 {
  const dx = bx - ax;
  const dz = bz - az;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz)));
  return out.set(ax + dx * t, az + dz * t);
}
const _v2 = new THREE.Vector2();
/** distance to the nearer of the two paths: east gate -> clearing, south gap -> arena */
function pathDist(x: number, z: number): number {
  closestOnSeg(x, z, GATE_IN[0], GATE_IN[1], CLEARING.x, CLEARING.y, _v2);
  const a = Math.hypot(x - _v2.x, z - _v2.y);
  closestOnSeg(x, z, SOUTH_IN[0], SOUTH_IN[1], ARENA.x, ARENA.y, _v2);
  return Math.min(a, Math.hypot(x - _v2.x, z - _v2.y));
}

function noise(x: number, z: number): number {
  return 0.5 * Math.sin(x * 0.19 + Math.sin(z * 0.13) * 1.7) + 0.5 * Math.sin(z * 0.21 - x * 0.09 + 1.3);
}

const smooth = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Flat where people walk, rising into low hills around the village so the place sits in a bowl. */
export function groundHeight(x: number, z: number): number {
  // the arena term is wide on purpose: the follow camera sits ~13 m south of the player
  const e = Math.min(Math.hypot(x, z) - 21, Math.hypot(x - CLEARING.x, z - CLEARING.y) - (CLEARING_R + 5), pathDist(x, z) - 6, Math.hypot(x - ARENA.x, z - ARENA.y) - (ARENA_R + 16));
  if (e <= 0) return 0;
  return smooth(0, 26, e) * (8 + 5 * noise(x, z)) + 0.35 * noise(x * 2.3, z * 2.3) * Math.min(1, e / 4);
}

function makeGround(): THREE.Mesh {
  const geo = new THREE.PlaneGeometry(160, 160, 40, 40).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const A = new THREE.Color(0x6a8a44);
  const B = new THREE.Color(0x8f9c55);
  const DRY = new THREE.Color(0xa69a62);
  const DIRT = new THREE.Color(0x8a7052);
  const PATH = new THREE.Color(0x9a7a58);
  const DARK = new THREE.Color(0x3c4a3e);
  const VIOLET = new THREE.Color(0x4f4268);
  const HILL = new THREE.Color(0x5f7550);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const h = groundHeight(x, z);
    pos.setY(i, h);
    c.copy(A).lerp(B, 0.5 + 0.5 * noise(x * 0.7, z * 0.7));
    c.lerp(DRY, smooth(0.45, 0.9, noise(x * 0.31 + 5, z * 0.29 - 3)) * 0.7);
    c.lerp(DIRT, 1 - smooth(SQUARE_R + 0.3, SQUARE_R + 2.6, Math.hypot(x, z)));
    c.lerp(PATH, 1 - smooth(0.9, 2.6, pathDist(x, z)));
    const dc = Math.hypot(x - CLEARING.x, z - CLEARING.y);
    c.lerp(DARK, (1 - smooth(CLEARING_R - 1.5, CLEARING_R + 4, dc)) * 0.85);
    c.lerp(VIOLET, (1 - smooth(1, CLEARING_R - 0.5, dc)) * 0.55);
    c.lerp(DIRT, 1 - smooth(ARENA_R + 0.5, ARENA_R + 3, Math.hypot(x - ARENA.x, z - ARENA.y)));
    c.lerp(HILL, Math.min(1, h / 7) * 0.7);
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  m.receiveShadow = true;
  return m;
}

// ---------------------------------------------------------------------------

/**
 * A painted wooden board (box) with text on the front (+Z) and back. arrow: 1 = points +X, -1 = points -X, 0 = none.
 * The back face is drawn mirrored so the arrow still points the same way in the world when seen from behind.
 */
function textBoard(text: string, w: number, h: number, d: number, accent: string, arrow: 0 | 1 | -1): THREE.Mesh {
  const face = (dir: 0 | 1 | -1) => {
    const H = 128;
    const W = Math.round((H * w) / h);
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = '#7a5332';
    g.fillRect(0, 0, W, H);
    g.fillStyle = 'rgba(0,0,0,0.13)'; // planks
    for (let y = H / 3; y < H; y += H / 3) g.fillRect(0, y - 2, W, 4);
    g.strokeStyle = '#3e2714';
    g.lineWidth = 10;
    g.strokeRect(5, 5, W - 10, H - 10);
    const tip = dir ? H * 0.62 : 0;
    if (dir) {
      g.fillStyle = accent;
      const x0 = dir > 0 ? W - 14 - tip : 14 + tip;
      const x1 = dir > 0 ? W - 14 : 14;
      g.beginPath();
      g.moveTo(x0, H * 0.18);
      g.lineTo(x1, H / 2);
      g.lineTo(x0, H * 0.82);
      g.closePath();
      g.fill();
    }
    g.font = `700 ${Math.round(H * 0.56)}px "Trebuchet MS", system-ui, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const cx = W / 2 + (dir > 0 ? -tip / 2 : dir < 0 ? tip / 2 : 0);
    g.lineWidth = 8;
    g.strokeStyle = '#2a1a0c';
    g.strokeText(text, cx, H / 2 + 4);
    g.fillStyle = '#ffe7b0';
    g.fillText(text, cx, H / 2 + 4);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return new THREE.MeshLambertMaterial({ map: t });
  };
  const wood = new THREE.MeshLambertMaterial({ color: 0x5e3f24 });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [wood, wood, wood, wood, face(arrow), face((-arrow) as 0 | 1 | -1)]);
  m.castShadow = true;
  return m;
}

/** Sand floor for the arena: raked sand, a painted ring and a crossed-blades emblem in the middle. */
function arenaTexture(): THREE.CanvasTexture {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c9a874';
  g.fillRect(0, 0, S, S);
  const r = rng(77);
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = r() < 0.5 ? 'rgba(120,88,50,0.16)' : 'rgba(255,240,200,0.14)';
    g.fillRect(r() * S, r() * S, 2 + r() * 3, 2 + r() * 3);
  }
  g.strokeStyle = 'rgba(110,74,40,0.18)'; // raked circles
  g.lineWidth = 2;
  for (let k = 30; k < S / 2; k += 16) {
    g.beginPath();
    g.arc(S / 2, S / 2, k, 0, Math.PI * 2);
    g.stroke();
  }
  g.strokeStyle = '#8c2f22';
  g.lineWidth = 9;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.44, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 5;
  g.beginPath();
  g.arc(S / 2, S / 2, S * 0.14, 0, Math.PI * 2);
  g.stroke();
  g.save();
  g.translate(S / 2, S / 2);
  g.fillStyle = '#8c2f22';
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    g.save();
    g.rotate(a);
    g.fillRect(-5, -S * 0.12, 10, S * 0.24);
    g.fillRect(-16, S * 0.07, 32, 7);
    g.restore();
  }
  g.fillStyle = '#d9a640';
  g.beginPath();
  g.moveTo(0, -14);
  g.lineTo(14, 0);
  g.lineTo(0, 14);
  g.lineTo(-14, 0);
  g.closePath();
  g.fill();
  g.restore();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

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

const STALL_COLORS = [0xc8392b, 0x2f7f8a, 0xd0952c];

/**
 * instancedModel split into angular sectors (and near / far) around the square. One InstancedMesh is culled as a
 * whole, so without this every tree or grass tuft on the map is drawn even when only a few are on screen.
 */
function sectored(
  name: Parameters<typeof instancedModel>[0],
  mats: THREE.Matrix4[],
  sectors: number,
  variant = '',
  prepare?: (o: THREE.Object3D) => void,
  castShadow = true,
): THREE.Group | null {
  if (!mats.length) return null;
  const buckets = new Map<number, THREE.Matrix4[]>();
  for (const m of mats) {
    const x = m.elements[12];
    const z = m.elements[14];
    const k = (Math.floor(((Math.atan2(x, z) + Math.PI) / (2 * Math.PI)) * sectors) % sectors) + (Math.hypot(x, z) > 26 ? sectors : 0);
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = []));
    b.push(m);
  }
  const out = new THREE.Group();
  for (const list of buckets.values()) {
    const g = instancedModel(name, list, variant, prepare, castShadow);
    if (!g) return null;
    out.add(g);
  }
  return out;
}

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
  private clearingLight: THREE.PointLight;
  private lanternGlows: THREE.Sprite[] = [];
  private torchGlows: THREE.Sprite[] = [];
  private smoke: THREE.Sprite[] = [];
  private smokeOrigin = new THREE.Vector3();
  private cloths: THREE.Object3D[] = [];
  private flies: THREE.Points | null = null;
  private flyBase = new Float32Array(0);
  private atm: { update(dt: number, camera: THREE.Camera): void };
  private atmCam: THREE.Camera | null = null;
  private grass: { update(t: number): void } | null = null;
  private herd: { update(dt: number): void } | null = null;
  private t = 0;

  constructor(scene: THREE.Scene) {
    scene.background = new THREE.Color(FOG_COLOR);
    scene.fog = new THREE.Fog(FOG_COLOR, 26, 84);
    // painted dusk sky, distant mountain rings, dust motes and birds (atmosphere.ts)
    this.atm = createAtmosphere(scene);
    scene.onBeforeRender = (_r, _s, cam) => {
      this.atmCam = cam;
    };

    // --- light: dusk. Cool sky fill + one low warm sun with a single static shadow map.
    scene.add(new THREE.HemisphereLight(0xa9b2ea, 0x5e4a3e, 1.8));
    const sun = new THREE.DirectionalLight(0xffa66a, 2.4);
    sun.position.set(-30, 16, -12);
    sun.target.position.set(4, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -40;
    sc.right = 40;
    sc.top = 40;
    sc.bottom = -40;
    sc.near = 1;
    sc.far = 100;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.04;
    scene.add(sun, sun.target);
    this.sun = sun;
    const sunDisc = glowSprite(0xffa060, 48, 0.85);
    sunDisc.position.set(-80, 7, -40);
    scene.add(sunDisc);

    // --- ground: one vertex-coloured mesh (grass, dirt ring, path, dark clearing, hills) + the paved square
    scene.add(makeGround());
    const paving = new THREE.Mesh(new THREE.CircleGeometry(SQUARE_R, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: pavingTexture() }));
    paving.position.y = 0.024;
    paving.receiveShadow = true;
    scene.add(paving);

    const r = rng(20261205);
    const dummy = new THREE.Object3D();
    const M = (x: number, z: number, ry: number, sx = 1, sy = sx, sz = sx, y = groundHeight(x, z)) => {
      dummy.position.set(x, y, z);
      dummy.rotation.set(0, ry, 0);
      dummy.scale.set(sx, sy, sz);
      dummy.updateMatrix();
      return dummy.matrix.clone();
    };
    /** spots taken by big things, used when scattering trees and rocks */
    const taken: Array<[number, number, number]> = [];
    const free = (x: number, z: number, pad: number) => {
      for (const [tx, tz, tr] of taken) if (Math.hypot(tx - x, tz - z) < tr + pad) return false;
      return true;
    };

    // --- well in the middle of the square
    scene.add(makeWell());
    this.colliders.push({ x: 0, z: 0, r: 1.35 });

    // --- forge + smithy shell (north side, the landmark)
    const forge = makeForge();
    forge.group.position.copy(FORGE_POS);
    forge.group.rotation.y = FORGE_YAW;
    scene.add(forge.group);
    forge.group.updateMatrixWorld(true);
    const fw = forge.group.matrixWorld;
    this.anvil.copy(forge.anvilLocal).applyMatrix4(fw);
    this.furnaceMouth.copy(forge.mouthLocal).applyMatrix4(fw);
    this.smithPos.copy(forge.anvilLocal).add(new THREE.Vector3(0.36, 0, -0.8)).setY(0).applyMatrix4(fw);
    for (const [cx, cz, cr] of forge.colliders) {
      const p = new THREE.Vector3(cx, 0, cz).applyMatrix4(fw);
      this.colliders.push({ x: p.x, z: p.z, r: cr });
    }
    this.colliders.push({ x: this.smithPos.x, z: this.smithPos.z, r: 0.45 });
    const smithy = bakedModel('smithy');
    const local = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyMatrix4(fw);
    if (smithy) {
      smithy.position.copy(FORGE_POS);
      smithy.rotation.y = FORGE_YAW;
      scene.add(smithy);
      const sc2: Array<[number, number, number]> = [
        [-3.25, -0.8, 0.5], [-3.25, 0.2, 0.5], [3.25, -0.8, 0.5], [3.25, 0.2, 0.5], [-3.25, 0.55, 0.4], [3.25, 0.55, 0.4],
        [-2.4, -2.0, 0.6], [-0.9, -2.4, 0.9], [0.6, -2.0, 0.6], [2.2, -2.0, 0.6],
      ];
      for (const [x, z, cr] of sc2) {
        const p = local(x, 0, z);
        this.colliders.push({ x: p.x, z: p.z, r: cr });
      }
      for (const sx of [-2.6, 2.6]) {
        const g = glowSprite(0xffb050, 2.2, 0.55);
        g.position.copy(local(sx, 2.55, 0.55));
        scene.add(g);
        this.lanternGlows.push(g);
      }
      this.smokeOrigin.copy(local(-0.9, 7.7, -2.55));
    } else {
      this.smokeOrigin.copy(local(-0.85, 3.5, -0.92));
    }
    taken.push([FORGE_POS.x, FORGE_POS.z, 4.5]);
    this.forgeLight = new THREE.PointLight(0xff7a30, 10, 10, 1.6);
    this.forgeLight.position.copy(this.furnaceMouth).add(new THREE.Vector3(0.3, 0.5, 0.8));
    scene.add(this.forgeLight);
    this.forgeGlow = glowSprite(0xff6a20, 2.8, 0.75);
    this.forgeGlow.position.copy(this.furnaceMouth).add(new THREE.Vector3(0.05, 0.05, 0.15));
    scene.add(this.forgeGlow);

    // chimney smoke: a handful of soft sprites that rise, swell and fade
    for (let i = 0; i < 7; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color: 0x9d93a3, transparent: true, opacity: 0, depthWrite: false }));
      s.userData.phase = i / 7;
      scene.add(s);
      this.smoke.push(s);
    }

    // --- wall ring (north half) with towers and the east gate, low fence on the camera side
    const step = 2 * Math.asin(1 / WALL_R);
    const mid = WALL_R * Math.cos(step / 2);
    const gateHalf = 3.3 / WALL_R;
    const wallMats: THREE.Matrix4[] = [];
    const fenceMats: THREE.Matrix4[] = [];
    const deg = Math.PI / 180;
    for (let a = 68 * deg + step / 2; a < 292 * deg; a += step) {
      if (Math.abs(a - GATE_A) < gateHalf) continue;
      const [x, z] = polar(a, mid);
      wallMats.push(M(x, z, a, 1, 1, 1, 0));
    }
    for (let a = -68 * deg + step / 2; a < 68 * deg; a += step) {
      if (Math.abs(a) < 1.7 / WALL_R) continue; // gap to the arena path
      const [x, z] = polar(a, mid);
      fenceMats.push(M(x, z, a, 1, 1, 1, 0));
    }
    const walls = sectored('wall', wallMats, 4);
    if (walls) scene.add(walls);
    else {
      const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.0, 2.3, 0.8).translate(0, 1.15, 0), mat(0x9b9283), wallMats.length);
      wallMats.forEach((m, i) => wm.setMatrixAt(i, m));
      wm.castShadow = true;
      scene.add(wm);
    }
    const fences = instancedModel('fence', fenceMats);
    if (fences) scene.add(fences);
    else {
      const fm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.0, 0.12, 0.08).translate(0, 0.8, 0), mat(0x6b4a2c), fenceMats.length);
      fenceMats.forEach((m, i) => fm.setMatrixAt(i, m));
      scene.add(fm);
    }
    const towerMats: THREE.Matrix4[] = [];
    for (const a of [66, 124, 158, 202, 246, 292]) {
      const [x, z] = polar(a * deg, WALL_R + 0.9);
      towerMats.push(M(x, z, a * deg + Math.PI, 1, 1, 1, 0));
    }
    const towers = sectored('tower', towerMats, 4);
    if (towers) scene.add(towers);
    const gatePos = polar(GATE_A, WALL_R);
    const gate = bakedModel('gate');
    if (gate) {
      gate.position.set(gatePos[0], 0, gatePos[1]);
      gate.rotation.y = GATE_A + Math.PI; // name board faces the square
      scene.add(gate);
      gate.updateMatrixWorld(true);
      for (const sx of [-1.9, 1.9]) {
        for (const sz of [-0.74, 0.74]) {
          const g = glowSprite(0xff8a30, 1.7, 0.6);
          g.position.set(sx, 2.66, sz).applyMatrix4(gate.matrixWorld);
          scene.add(g);
          this.torchGlows.push(g);
        }
        const p = new THREE.Vector3(sx * 1.13, 0, 0).applyMatrix4(gate.matrixWorld);
        this.colliders.push({ x: p.x, z: p.z, r: 0.75 });
      }
      const gl = new THREE.PointLight(0xff8a3a, 5, 9, 1.8);
      gl.position.set(gatePos[0], 2.8, gatePos[1]).lerp(new THREE.Vector3(0, 2.8, 0), 0.12);
      scene.add(gl);
    }

    // --- houses outside the wall: their roofs and lit windows make the skyline
    const houseSpots: Array<[number, number, 'house' | 'house2' | 'house3']> = [
      [140, 19.5, 'house2'], [163, 18.6, 'house'], [190, 19.6, 'house2'], [200, 26.5, 'house3'],
      [250, 20.5, 'house2'], [268, 19, 'house3'], [290, 18.8, 'house2'], [175, 27, 'house3'], [226, 27.5, 'house2'],
    ];
    const houseMats: Record<'house' | 'house2' | 'house3', THREE.Matrix4[]> = { house: [], house2: [], house3: [] };
    houseSpots.forEach(([a, d, kind], i) => {
      const [x, z] = polar(a * deg, d);
      const s = 0.95 + (i % 3) * 0.06;
      houseMats[kind].push(M(x, z, Math.atan2(-x, -z) + (r() - 0.5) * 0.3, s, s, s));
      taken.push([x, z, 4.2]);
    });
    for (const kind of ['house', 'house2', 'house3'] as const) {
      const inst = sectored(kind, houseMats[kind], 6);
      if (inst) scene.add(inst);
      else {
        for (const m of houseMats[kind]) {
          const h = makeHouse(4.6, 4.0, 2.8, ROOFS[houseMats[kind].indexOf(m) % 3]);
          m.decompose(h.position, h.quaternion, h.scale);
          scene.add(h);
        }
      }
    }

    // --- market corner (west): three stalls facing the well, crates, banners
    [250, 272, 294].forEach((a, i) => {
      const [x, z] = polar(a * deg, 8.6);
      const s = bakedModel('stall', String(i), (o) => {
        o.traverse((c) => {
          const m = c as THREE.Mesh;
          const src = m.material as THREE.MeshLambertMaterial | undefined;
          if (m.isMesh && src && src.name === 'Awning') {
            const cl = src.clone();
            cl.color.setHex(STALL_COLORS[i]);
            m.material = cl;
          }
        });
      });
      if (!s) return;
      s.position.set(x, 0, z);
      s.rotation.y = Math.atan2(-x, -z);
      scene.add(s);
      this.colliders.push({ x, z, r: 1.35 });
      const [bx, bz] = polar(a * deg, 9.85);
      this.colliders.push({ x: bx, z: bz, r: 0.9 });
    });
    const crateSpots: Array<[number, number, number]> = [
      [...polar(261 * deg, 10.2), 0.4], [...polar(283 * deg, 10.3), 1.2], [...polar(283 * deg, 11.2), 0.2],
      [FORGE_POS.x + 4.3, FORGE_POS.z + 0.6, 0.3], [FORGE_POS.x + 4.4, FORGE_POS.z - 0.4, 1.0],
    ];
    const crates = instancedModel('crate', crateSpots.map(([x, z, ry]) => M(x, z, ry, 1, 1, 1, 0)));
    if (crates) {
      scene.add(crates);
      for (const [x, z] of crateSpots) this.colliders.push({ x, z, r: 0.55 });
    }
    const sign = bakedModel('signpost');
    if (sign) {
      sign.position.set(6.1, 0, -1.1);
      scene.add(sign);
      this.colliders.push({ x: 6.1, z: -1.1, r: 0.4 });
      // a big painted board over the purple arrow, pointing at the clearing
      const toStone = Math.atan2(-(CLEARING.y - -1.1), CLEARING.x - 6.1);
      const board = textBoard('Metin Taşı', 2.2, 0.56, 0.2, '#a25cff', 1);
      board.position.set(Math.cos(toStone) * 1.18, 2.0, -Math.sin(toStone) * 1.18);
      board.rotation.y = toStone;
      sign.add(board);
    }

    // banners with swaying cloth: both sides of the smithy and inside the gate
    const bannerSpots: Array<[number, number]> = [
      [FORGE_POS.x - 4.3, FORGE_POS.z + 1.3],
      [FORGE_POS.x + 3.9, FORGE_POS.z + 1.6],
      polar(GATE_A - 0.24, 11.2),
      polar(GATE_A + 0.24, 11.2),
      [-2.6, BOUND_R + 1.6], [2.6, BOUND_R + 1.6], // fence gap towards the arena
      [ARENA.x - ARENA_R - 1.9, ARENA.y], [ARENA.x + ARENA_R + 1.9, ARENA.y],
    ];
    for (const [x, z] of bannerSpots) {
      const src = cloneModel('banner');
      if (!src) break;
      const cloth = src.getObjectByName('Cloth');
      const holder = new THREE.Group();
      if (cloth) {
        holder.position.copy(cloth.position);
        cloth.removeFromParent();
        cloth.position.set(0, 0, 0);
        holder.add(cloth);
      }
      const pole = bake(src);
      const flag = bake(holder);
      pole.add(flag);
      pole.position.set(x, 0, z);
      scene.add(pole);
      this.cloths.push(flag);
      this.colliders.push({ x, z, r: 0.3 });
    }

    // --- lanterns: around the square, along the path and in the clearing
    const lanternSpots: Array<[number, number]> = [
      polar(24 * deg, 9.6), polar(-40 * deg, 9.5), polar(122 * deg, 10.2), polar(94 * deg, 9.9),
    ];
    {
      // one on the path side, one at the far edge of the clearing (clear of the stones)
      const px = GATE_IN[0] + (CLEARING.x - GATE_IN[0]) * 0.45;
      const pz = GATE_IN[1] + (CLEARING.y - GATE_IN[1]) * 0.45;
      lanternSpots.push([px, pz + 1.9], [CLEARING.x - 5.2, CLEARING.y - 6.9], [CLEARING.x + 7.6, CLEARING.y - 3.2], [CLEARING.x + 2.6, CLEARING.y + 8.2]);
    }
    lanternSpots.push([1.9, (BOUND_R + ARENA.y - ARENA_R) / 2 + 0.6], [-1.9, ARENA.y - ARENA_R - 2.6]);
    for (const a of [2.3, -2.3]) lanternSpots.push([ARENA.x + Math.sin(a) * (ARENA_R + 1.9), ARENA.y + Math.cos(a) * (ARENA_R + 1.9)]);
    const lanternMats = lanternSpots.map(([x, z]) => M(x, z, Math.atan2(-x, -z) - Math.PI / 2, 1, 1, 1, 0));
    const lanterns = instancedModel('lantern', lanternMats);
    if (lanterns) {
      scene.add(lanterns);
      lanternMats.forEach((m) => {
        const g = glowSprite(0xffb050, 2.6, 0.6);
        g.position.set(0.52, 1.62, 0).applyMatrix4(m);
        scene.add(g);
        this.lanternGlows.push(g);
      });
    } else {
      for (const m of lanternMats) {
        const l = makeLantern();
        m.decompose(l.group.position, l.group.quaternion, l.group.scale);
        scene.add(l.group);
        this.lanternGlows.push(l.glow);
      }
    }
    for (const [x, z] of lanternSpots) this.colliders.push({ x, z, r: 0.28 });

    // --- metin stones in the clearing, lit by their own purple light
    STONE_POSITIONS.forEach(([x, z], i) => {
      const s = new MetinStone(x, z, i + 1);
      scene.add(s.group);
      this.stones.push(s);
      this.colliders.push({ x, z, r: 1.05 });
    });
    this.clearingLight = new THREE.PointLight(0xa070ff, 8, 18, 1.4);
    this.clearingLight.position.set(CLEARING.x, 2.6, CLEARING.y);
    scene.add(this.clearingLight);
    taken.push([CLEARING.x, CLEARING.y, CLEARING_R + 0.6]);

    // --- duel arena south of the square: sand floor, low stone ring, a named gateway facing the village
    {
      const floor = new THREE.Mesh(new THREE.CircleGeometry(ARENA_R + 0.35, 48).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map: arenaTexture() }));
      floor.position.set(ARENA.x, 0.03, ARENA.y);
      floor.receiveShadow = true;
      scene.add(floor);
      const WR = ARENA_R + 0.9;
      const st = 2 * Math.asin(1 / WR);
      const md = WR * Math.cos(st / 2);
      const ringMats: THREE.Matrix4[] = [];
      for (let a = st / 2; a < Math.PI * 2; a += st) {
        if (Math.abs(a - Math.PI) < 2.0 / WR) continue; // entrance on the village side
        const [x, z] = polar(a, md);
        ringMats.push(M(ARENA.x + x, ARENA.y + z, a, 1, 0.5, 1, 0));
      }
      const ring = sectored('wall', ringMats, 1);
      if (ring) scene.add(ring);
      else {
        const wm = new THREE.InstancedMesh(new THREE.BoxGeometry(2.0, 1.2, 0.8).translate(0, 0.6, 0), mat(0x9b9283), ringMats.length);
        ringMats.forEach((m, i) => wm.setMatrixAt(i, m));
        scene.add(wm);
      }
      // gateway: two posts with torches and a name board
      const gz = ARENA.y - WR;
      const postMat = mat(0x5e3f24);
      for (const sx of [-2.1, 2.1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.34, 3.3, 0.34).translate(0, 1.65, 0), postMat);
        post.position.set(ARENA.x + sx, 0, gz);
        post.castShadow = true;
        scene.add(post);
        this.colliders.push({ x: ARENA.x + sx, z: gz, r: 0.35 });
        const tg = glowSprite(0xff8a30, 1.8, 0.6);
        tg.position.set(ARENA.x + sx, 3.5, gz);
        scene.add(tg);
        this.torchGlows.push(tg);
      }
      const name = textBoard('ARENA', 4.6, 0.85, 0.22, '#c8392b', 0);
      name.position.set(ARENA.x, 3.0, gz);
      scene.add(name);
      taken.push([ARENA.x, ARENA.y, WR + 1.2]);
    }

    // --- rocks: a ring that marks the edge of the clearing, plus scattered boulders
    const rockMats: THREE.Matrix4[] = [];
    const toGate = Math.atan2(GATE_IN[0] - CLEARING.x, GATE_IN[1] - CLEARING.y);
    for (let i = 0; i < 22; i++) {
      const a = toGate + 0.4 + (i / 22) * (Math.PI * 2 - 0.8) + (r() - 0.5) * 0.12;
      const d = CLEARING_R + 0.9 + r() * 0.7;
      const x = CLEARING.x + Math.sin(a) * d;
      const z = CLEARING.y + Math.cos(a) * d;
      const s = 0.9 + r() * 0.9;
      rockMats.push(M(x, z, r() * 6.3, s, s * (0.7 + r() * 0.6), s));
      taken.push([x, z, 0.8]);
    }
    for (let i = 0, n = 0; i < 200 && n < 22; i++) {
      const a = r() * Math.PI * 2;
      const d = 15 + r() * 22;
      const x = Math.sin(a) * d;
      const z = Math.cos(a) * d;
      if (!free(x, z, 1.5) || pathDist(x, z) < 2.4) continue;
      const s = 0.7 + r() * 1.3;
      rockMats.push(M(x, z, r() * 6.3, s, s * (0.6 + r() * 0.6), s));
      taken.push([x, z, 1.0]);
      n++;
    }
    const rocks = sectored('rock', rockMats, 4);
    if (rocks) scene.add(rocks);
    else {
      const rm = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.45, 0), mat(0x8f877c), rockMats.length);
      rockMats.forEach((m, i) => rm.setMatrixAt(i, m));
      rm.castShadow = true;
      scene.add(rm);
    }

    // --- the clearing's story: shrine ruins behind the stones, a carved stele, a wishing tree, glowing mushrooms
    const clearingProps: Array<['ruins' | 'stele' | 'deadtree', number, number, number, number]> = [
      ['ruins', CLEARING.x + 2.2, CLEARING.y - 12.6, 0.35, 0], // name, x, z, yaw, collider radius (0 = outside the walkable area)
      ['stele', CLEARING.x + 7.0, CLEARING.y + 3.4, -0.9, 0.55],
      ['deadtree', CLEARING.x - 1.2, CLEARING.y - 7.6, 2.2, 0.45],
    ];
    for (const [name, x, z, ry, cr] of clearingProps) {
      const o = bakedModel(name);
      if (!o) continue;
      o.position.set(x, groundHeight(x, z), z);
      o.rotation.y = ry;
      scene.add(o);
      if (cr) this.colliders.push({ x, z, r: cr });
      taken.push([x, z, name === 'ruins' ? 2.8 : 1.0]);
    }
    const shroomMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + r() * 0.4;
      const d = i % 3 === 0 ? 1.4 + r() * 0.8 : CLEARING_R - 0.6 + r() * 1.2;
      const x = CLEARING.x + Math.sin(a) * d;
      const z = CLEARING.y + Math.cos(a) * d;
      if (pathDist(x, z) < 1.4) continue;
      let ok = true;
      for (const [sx, sz] of STONE_POSITIONS) if (Math.hypot(sx - x, sz - z) < 1.3) ok = false;
      if (ok) shroomMats.push(M(x, z, r() * 6.3, 0.9 + r() * 0.6));
    }
    const shrooms = instancedModel('glowshroom', shroomMats, '', undefined, false);
    if (shrooms) scene.add(shrooms);

    // --- square landmarks (landmarks.py): the old plane tree, the fountain, the teahouse corner, rugs drying on a line
    {
      const face = (x: number, z: number) => Math.atan2(-x, -z); // local +Z towards the well
      const spots: Array<['cinar' | 'cesme' | 'kahve' | 'kilim', number, number, number, number, Array<[number, number, number]>]> = [
        // name, angle, radius, scale, yaw offset, colliders in local space [x, z, r]
        ['cinar', 224, 16.6, 0.8, 0.6, [[0, 0, 0.8]]], // just outside the north-west wall: canopy over the wall, skyline
        ['cesme', 232, 11.4, 1, 0, [[-0.5, 0.2, 0.8], [0.5, 0.2, 0.8], [0, 1.2, 0.6]]],
        ['kahve', 62, 9.4, 1, 0, [[-2.3, -1.55, 0.25], [2.3, -1.55, 0.25], [-2.3, 1.55, 0.25], [2.3, 1.55, 0.25], [1.9, -1.15, 0.4]]],
        ['kilim', 152, 11.6, 1, 0, [[-1.5, 0, 0.2], [1.5, 0, 0.2]]],
      ];
      for (const [name, a, d, s, dy, cols] of spots) {
        const [x, z] = polar(a * deg, d);
        const o = bakedModel(name);
        if (!o) continue;
        o.position.set(x, 0, z);
        o.rotation.y = face(x, z) + dy;
        o.scale.setScalar(s);
        scene.add(o);
        o.updateMatrixWorld(true);
        taken.push([x, z, name === 'cinar' ? 4.6 : 2.4]);
        for (const [lx, lz, lr] of cols) {
          const p = new THREE.Vector3(lx, 0, lz).applyMatrix4(o.matrixWorld);
          this.colliders.push({ x: p.x, z: p.z, r: lr * s });
        }
        if (name === 'kahve') {
          const g = glowSprite(0xffb050, 2.0, 0.55);
          g.position.set(0, 2.0, 0).applyMatrix4(o.matrixWorld);
          scene.add(g);
          this.lanternGlows.push(g);
        }
      }
    }

    // --- village life (decor.py): woodpile by the smithy, pots by the market, an ox-cart on the path, farm corners outside
    {
      const pathAt = (t: number): [number, number] => [GATE_IN[0] + (CLEARING.x - GATE_IN[0]) * t, GATE_IN[1] + (CLEARING.y - GATE_IN[1]) * t];
      const [cx, cz] = pathAt(0.3);
      const decor: Array<['woodpile' | 'pots' | 'cart' | 'haystack' | 'beehives', number, number, number, number]> = [
        ['woodpile', FORGE_POS.x - 4.6, FORGE_POS.z - 1.2, 0.15, 1.1], // name, x, z, yaw, collider radius (0 = not walkable there)
        ['pots', ...polar(312 * deg, 9.7), 0.6, 0.85],
        ['cart', cx, cz + 2.9, Math.PI / 2 + 0.25, 0],
        ['haystack', ...polar(198 * deg, 23.5), 0, 0],
        ['haystack', ...polar(122 * deg, 24.5), 1.3, 0],
        ['beehives', ...polar(246 * deg, 22.5), 66 * deg, 0],
      ];
      for (const [name, x, z, ry, cr] of decor) {
        const o = bakedModel(name);
        if (!o) continue;
        o.position.set(x, groundHeight(x, z), z);
        o.rotation.y = ry;
        scene.add(o);
        if (cr) this.colliders.push({ x, z, r: cr });
        taken.push([x, z, 1.6]);
      }
    }

    // --- trees: cypresses close around the clearing, mixed trees in a ring outside the walls
    const treeMats: THREE.Matrix4[][] = [[], [], [], [], []]; // tree variants 0..3, cypress
    const okTree = (x: number, z: number) => {
      if (Math.hypot(x, z) < WALL_R + 2.4) return false;
      if (Math.abs(x) < 15 && z > 8) return false; // camera side of the square
      if (x > CLEARING.x - CLEARING_R - 2.5 && x < CLEARING.x + CLEARING_R + 2.5 && z > CLEARING.y + 2) return false; // camera side of the clearing
      if (pathDist(x, z) < 3.4) return false;
      return free(x, z, 1.9);
    };
    for (let i = 0, n = 0; i < 300 && n < 16; i++) {
      const a = r() * Math.PI * 2;
      const d = CLEARING_R + 2.2 + r() * 4;
      const x = CLEARING.x + Math.sin(a) * d;
      const z = CLEARING.y + Math.cos(a) * d;
      if (!okTree(x, z)) continue;
      const s = 0.85 + r() * 0.4;
      treeMats[r() < 0.7 ? 4 : 0].push(M(x, z, r() * 6.3, s, s * (0.9 + r() * 0.3), s));
      taken.push([x, z, 0.6]);
      n++;
    }
    for (let i = 0, n = 0; i < 900 && n < 34; i++) {
      const a = r() * Math.PI * 2;
      const d = 16 + r() * 28;
      const x = Math.sin(a) * d;
      const z = Math.cos(a) * d;
      if (!okTree(x, z)) continue;
      const v = r() < 0.22 ? 4 : Math.floor(r() * 4);
      const s = 0.9 + r() * 0.5;
      treeMats[v].push(M(x, z, r() * 6.3, s, s * (0.9 + r() * 0.3), s));
      taken.push([x, z, 0.6]);
      n++;
    }
    treeMats.forEach((mats, v) => {
      if (v === 4) {
        const inst = sectored('cypress', mats, 6);
        if (inst) return void scene.add(inst);
      } else {
        const shift = [0, 0, -0.1, -0.19][v];
        const inst = sectored('tree', mats, 6, String(v), (o) => {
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
        if (inst) return void scene.add(inst);
      }
      const tr = rng(v + 11);
      for (const m of mats) {
        const t = makeTree(tr);
        const s = t.scale.clone();
        m.decompose(t.position, t.quaternion, t.scale);
        t.scale.multiply(s);
        scene.add(t);
      }
    });

    // --- grass tufts and flowers outside the paving (instanced, no shadows)
    const tuftMats: THREE.Matrix4[] = [];
    const flowerMats: THREE.Matrix4[] = [];
    for (let i = 0; i < 900 && tuftMats.length + flowerMats.length < 170; i++) {
      const nearClearing = i % 4 === 0;
      const a = r() * Math.PI * 2;
      const d = nearClearing ? 2 + r() * (CLEARING_R + 2) : SQUARE_R + 0.6 + r() * 22;
      const x = nearClearing ? CLEARING.x + Math.sin(a) * d : Math.sin(a) * d;
      const z = nearClearing ? CLEARING.y + Math.cos(a) * d : Math.cos(a) * d;
      if (Math.hypot(x, z) < SQUARE_R + 0.4 || pathDist(x, z) < 1.3 || Math.hypot(x - ARENA.x, z - ARENA.y) < ARENA_R + 1.6) continue;
      if (nearClearing && STONE_POSITIONS.some(([sx, sz]) => Math.hypot(sx - x, sz - z) < 1.4)) continue;
      if (Math.abs(Math.hypot(x, z) - WALL_R) < 0.7) continue;
      let hit = false;
      for (const c of this.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + 0.2) hit = true;
      if (hit) continue;
      const s = 0.8 + r() * 0.7;
      const m = M(x, z, r() * 6.3, s, s * (0.8 + r() * 0.5), s);
      if (r() < 0.22 && !nearClearing) flowerMats.push(m);
      else tuftMats.push(m);
    }
    const tufts = sectored('tuft', tuftMats, 6, '', undefined, false);
    if (tufts) scene.add(tufts);
    const flowers = sectored('flowers', flowerMats, 4, '', undefined, false);
    if (flowers) scene.add(flowers);

    // --- grass field outside the walls: swaying instanced blades (grass.ts), none on paving, paths or the arena sand
    {
      const big = taken.filter((t) => t[2] >= 2);
      this.grass = createGrass(
        scene,
        4200,
        (rr) => {
          const a = rr() * Math.PI * 2;
          const d = Math.sqrt((WALL_R + 0.6) ** 2 + rr() * (34 ** 2 - (WALL_R + 0.6) ** 2));
          const x = Math.sin(a) * d;
          const z = Math.cos(a) * d;
          if (pathDist(x, z) < 1.6 || Math.hypot(x - ARENA.x, z - ARENA.y) < ARENA_R + 1.4) return null;
          const dc = Math.hypot(x - CLEARING.x, z - CLEARING.y);
          if (dc < CLEARING_R - 1 && rr() > 0.25) return null;
          for (const [sx, sz] of STONE_POSITIONS) if (Math.hypot(sx - x, sz - z) < 1.6) return null;
          for (const [tx, tz, tr] of big) if (Math.hypot(tx - x, tz - z) < tr * 0.8) return null;
          for (const c of this.colliders) if (Math.hypot(c.x - x, c.z - z) < c.r + 0.15) return null;
          return [x, z];
        },
        groundHeight,
      );
    }

    // --- a few horses and cows wandering the fields south of the walls (show only, no collisions)
    {
      const big = taken.filter((t) => t[2] >= 2);
      const ok = (x: number, z: number) => {
        const d = Math.hypot(x, z);
        if (d < WALL_R + 3.5 || d > 32 || z < -4) return false;
        if (Math.hypot(x - CLEARING.x, z - CLEARING.y) < CLEARING_R + 3 || Math.hypot(x - ARENA.x, z - ARENA.y) < ARENA_R + 3) return false;
        if (pathDist(x, z) < 2.5) return false;
        for (const [tx, tz, tr] of big) if (Math.hypot(tx - x, tz - z) < tr + 0.8) return false;
        return true;
      };
      const starts = ([[-16, 18], [17, 19], [-21, 7], [19, 12], [-12, 27]] as Array<[number, number]>).filter(([x, z]) => ok(x, z));
      this.herd = createHerd(scene, starts, ok, groundHeight);
    }

    // --- fireflies over the clearing and along the outside of the wall
    const N = 44;
    this.flyBase = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const inClearing = i < 28;
      const a = r() * Math.PI * 2;
      const d = inClearing ? r() * (CLEARING_R + 2) : WALL_R - 1.2 + r() * 1.0;
      this.flyBase[i * 3] = (inClearing ? CLEARING.x : 0) + Math.sin(a) * d;
      this.flyBase[i * 3 + 1] = 0.6 + r() * 2.2;
      this.flyBase[i * 3 + 2] = (inClearing ? CLEARING.y : 0) + Math.cos(a) * d;
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(this.flyBase.slice(), 3));
    this.flies = new THREE.Points(
      fg,
      new THREE.PointsMaterial({ map: glowTexture(), color: 0xe2ff8a, size: 0.38, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
    );
    this.flies.frustumCulled = false;
    scene.add(this.flies);
  }

  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    const f = 0.82 + Math.sin(t * 9.1) * 0.08 + Math.sin(t * 23.7) * 0.06 + Math.sin(t * 3.3) * 0.06;
    this.forgeLight.intensity = 10 * f;
    this.forgeGlow.material.opacity = 0.7 * f;
    for (let i = 0; i < this.lanternGlows.length; i++) {
      this.lanternGlows[i].material.opacity = 0.55 + Math.sin(t * 5 + i * 1.7) * 0.06 + Math.sin(t * 13 + i) * 0.04;
    }
    for (let i = 0; i < this.torchGlows.length; i++) {
      this.torchGlows[i].material.opacity = 0.55 + Math.sin(t * 11 + i * 2.1) * 0.12 + Math.sin(t * 27 + i) * 0.08;
    }
    this.clearingLight.intensity = 7 + Math.sin(t * 2.4) * 1.6;
    for (const s of this.smoke) {
      const k = (t * 0.11 + s.userData.phase) % 1;
      s.position.set(this.smokeOrigin.x + k * 2.2 + Math.sin(k * 6 + s.userData.phase * 9) * 0.3, this.smokeOrigin.y + k * 5.5, this.smokeOrigin.z - k * 0.6);
      s.scale.setScalar(1.0 + k * 3.4);
      s.material.opacity = Math.min(1, k * 6) * (1 - k) * 0.55;
    }
    for (let i = 0; i < this.cloths.length; i++) {
      this.cloths[i].rotation.y = Math.sin(t * 1.6 + i * 1.3) * 0.16 + Math.sin(t * 3.7 + i) * 0.05;
    }
    if (this.flies) {
      const p = this.flies.geometry.attributes.position as THREE.BufferAttribute;
      const b = this.flyBase;
      for (let i = 0; i < p.count; i++) {
        p.setXYZ(i, b[i * 3] + Math.sin(t * 0.7 + i * 1.9) * 0.6, b[i * 3 + 1] + Math.sin(t * 1.3 + i * 2.7) * 0.3, b[i * 3 + 2] + Math.cos(t * 0.6 + i * 1.1) * 0.6);
      }
      p.needsUpdate = true;
      (this.flies.material as THREE.PointsMaterial).opacity = 0.65 + Math.sin(t * 3.1) * 0.25;
    }
    if (this.atmCam) this.atm.update(dt, this.atmCam);
    this.grass?.update(t);
    this.herd?.update(dt);
    for (const s of this.stones) s.update(dt);
  }

  /** Pushes a point out of every collider and keeps it on walkable ground: the square, the gate path, the clearing. */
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
    const d0 = Math.hypot(p.x, p.z);
    if (d0 <= BOUND_R) return;
    const dc = Math.hypot(p.x - CLEARING.x, p.z - CLEARING.y);
    if (dc <= CLEARING_R) return;
    const da = Math.hypot(p.x - ARENA.x, p.z - ARENA.y);
    if (da <= ARENA_R) return;
    const q = closestOnSeg(p.x, p.z, GATE_IN[0], GATE_IN[1], CLEARING.x, CLEARING.y, _v2);
    const qx = q.x;
    const qz = q.y;
    const dp = Math.hypot(p.x - qx, p.z - qz);
    if (dp <= PATH_HALF) return;
    const s = closestOnSeg(p.x, p.z, SOUTH_IN[0], SOUTH_IN[1], ARENA.x, ARENA.y, _v2);
    const ds = Math.hypot(p.x - s.x, p.z - s.y);
    if (ds <= PATH_HALF) return;
    // outside every walkable shape: move to the nearest edge
    const over = [d0 - BOUND_R, dc - CLEARING_R, da - ARENA_R, dp - PATH_HALF, ds - PATH_HALF];
    const k = over.indexOf(Math.min(...over));
    if (k === 0) {
      p.x *= BOUND_R / d0;
      p.z *= BOUND_R / d0;
    } else if (k === 1) {
      p.x = CLEARING.x + ((p.x - CLEARING.x) / dc) * CLEARING_R;
      p.z = CLEARING.y + ((p.z - CLEARING.y) / dc) * CLEARING_R;
    } else if (k === 2) {
      p.x = ARENA.x + ((p.x - ARENA.x) / da) * ARENA_R;
      p.z = ARENA.y + ((p.z - ARENA.y) / da) * ARENA_R;
    } else if (k === 3) {
      p.x = qx + ((p.x - qx) / dp) * PATH_HALF;
      p.z = qz + ((p.z - qz) / dp) * PATH_HALF;
    } else {
      p.x = s.x + ((p.x - s.x) / ds) * PATH_HALF;
      p.z = s.y + ((p.z - s.y) / ds) * PATH_HALF;
    }
  }
}

/** Length of the fly-in over the village on first entry, in seconds. */
export const INTRO_SECONDS = 3.2;
const _ia = new THREE.Vector3();
const _ib = new THREE.Vector3();
/**
 * Camera pose for the opening fly-in, k from 0 to 1: starts as a wide establishing shot (mountains, sunset sky,
 * the plane tree over the wall, the smithy chimney), then glides in and tilts down to behind the spawn point,
 * where the normal follow camera takes over.
 */
export function introPose(k: number, pos: THREE.Vector3, look: THREE.Vector3): void {
  const e = k * k * (3 - 2 * k);
  pos.set(14 + (0.6 - 14) * e + Math.sin(e * Math.PI) * 4, 12 + (11 - 12) * e + Math.sin(e * Math.PI) * 3, 22 + (17 - 22) * e);
  _ia.set(-6, 5, -30);
  _ib.set(0.6, 1, 5.2);
  look.copy(_ia).lerp(_ib, e * e);
}
