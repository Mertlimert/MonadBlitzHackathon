import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * MODEL HOOKS
 * Drop glTF binaries into web/public/models/ and they replace the primitive fallbacks:
 *   character.glb, blacksmith.glb, forge.glb, metin_stone.glb, sword.glb, house.glb, tree.glb, lantern.glb
 * Convention: 1 unit = 1 m, Y up, origin at feet/base, facing +Z, flat shaded, baked colours.
 */
// (+ optional scenery: fence, well, crate, banner). See public/models/manifest.json.
// glTF PBR materials are converted to cheap Lambert materials on load (names are kept: Tint, Blade, Glow...).
// Village kit (assets/blender/village.py): wall, tower, gate, stall, signpost, smithy, house2, cypress, rock, tuft, flowers.
export const MODEL_NAMES = [
  'character', 'blacksmith', 'forge', 'metin_stone', 'sword', 'house', 'tree', 'lantern', 'fence', 'well', 'crate', 'banner',
  'wall', 'tower', 'gate', 'stall', 'signpost', 'smithy', 'house2', 'cypress', 'rock', 'tuft', 'flowers',
  'ruins', 'stele', 'deadtree', 'glowshroom',
  'house3', 'cart', 'woodpile', 'haystack', 'pots', 'beehives',
  'cinar', 'cesme', 'kahve', 'kilim',
] as const;
export type ModelName = (typeof MODEL_NAMES)[number];

const models = new Map<ModelName, THREE.Object3D>();

async function loadOne(loader: GLTFLoader, name: ModelName): Promise<void> {
  const url = `${import.meta.env.BASE_URL}models/${name}.glb`;
  const res = await fetch(url);
  if (!res.ok) return;
  const buf = await res.arrayBuffer();
  // Dev servers answer missing files with index.html: check the GLB magic ("glTF") instead of the status.
  if (buf.byteLength < 12 || new DataView(buf).getUint32(0, true) !== 0x46546c67) return;
  const gltf = await loader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
  const converted = new Map<THREE.Material, THREE.Material>();
  gltf.scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = false;
      const src = m.material as THREE.Material;
      let l = converted.get(src);
      if (!l) {
        l = toLambert(src);
        converted.set(src, l);
      }
      m.material = l;
    }
  });
  models.set(name, gltf.scene);
}

/** Mid-range phones: PBR is wasted on flat colours. Emissive strength is clamped so glows do not blow out. */
function toLambert(src: THREE.Material): THREE.Material {
  const s = src as THREE.MeshStandardMaterial;
  if (!s.isMeshStandardMaterial) return src;
  const m = new THREE.MeshLambertMaterial({ color: s.color, flatShading: true, side: s.side });
  m.name = s.name;
  m.emissive.copy(s.emissive);
  m.emissiveIntensity = Math.min(s.emissiveIntensity, 1.4);
  if (s.transparent) {
    m.transparent = true;
    m.opacity = s.opacity;
  }
  return m;
}

export async function loadModels(): Promise<void> {
  const loader = new GLTFLoader();
  const all = Promise.all(
    MODEL_NAMES.map((n) =>
      loadOne(loader, n).catch((e) => {
        console.warn(`[models] ${n}.glb yüklenemedi, yerleşik model kullanılacak`, e);
      }),
    ),
  );
  const timeout = new Promise<void>((r) => setTimeout(r, 7000));
  await Promise.race([all, timeout]);
  console.info('[models] glb:', [...models.keys()].join(', ') || 'yok (hepsi yerleşik primitif)');
}

export function hasModel(name: ModelName): boolean {
  return models.has(name);
}

/** Returns a fresh clone of a loaded glb, or null when the fallback must be used. */
export function cloneModel(name: ModelName): THREE.Object3D | null {
  const src = models.get(name);
  return src ? src.clone(true) : null;
}

// ---------------------------------------------------------------------------
// primitive helpers
// ---------------------------------------------------------------------------

const matCache = new Map<string, THREE.MeshLambertMaterial>();

export function mat(color: number, emissive = 0, emissiveIntensity = 1): THREE.MeshLambertMaterial {
  const key = `${color}_${emissive}_${emissiveIntensity}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshLambertMaterial({ color, flatShading: true });
    if (emissive) {
      m.emissive.setHex(emissive);
      m.emissiveIntensity = emissiveIntensity;
    }
    matCache.set(key, m);
  }
  return m;
}

export function mesh(geo: THREE.BufferGeometry, material: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, material);
  m.position.set(x, y, z);
  return m;
}

export function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(w, h, d), mat(color), x, y, z);
}

export function cyl(rt: number, rb: number, h: number, seg: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  return mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat(color), x, y, z);
}

const bakedMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/**
 * Merges every plain (non emissive, opaque) mesh below `group` into ONE vertex-coloured mesh.
 * Keeps draw calls low on phones. Emissive meshes, sprites and lights are kept as they are.
 */
export function bake(group: THREE.Object3D, castShadow = true): THREE.Group {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const geos: THREE.BufferGeometry[] = [];
  const keep: THREE.Object3D[] = [];
  const c = new THREE.Color();
  group.traverse((o) => {
    if (o === group) return;
    const m = o as THREE.Mesh;
    const material = m.material as THREE.MeshLambertMaterial | undefined;
    const plain = m.isMesh && material && material.isMeshLambertMaterial && !material.transparent && material.emissive.getHex() === 0 && !material.map;
    if (plain) {
      let src = m.geometry.clone();
      if (src.index) src = src.toNonIndexed();
      src.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld));
      if (!src.attributes.normal) src.computeVertexNormals();
      c.copy(material!.color);
      const n = src.attributes.position.count;
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        colors[i * 3] = c.r;
        colors[i * 3 + 1] = c.g;
        colors[i * 3 + 2] = c.b;
      }
      // keep only what the baked material needs so every piece can be merged
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(src.attributes.position.array), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(src.attributes.normal.array), 3));
      g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
      src.dispose();
      geos.push(g);
    } else if (!(o as THREE.Group).isGroup || o.children.length === 0) {
      if ((o as THREE.Mesh).isMesh || (o as THREE.Sprite).isSprite || (o as THREE.Light).isLight || (o as THREE.Points).isPoints) keep.push(o);
    }
  });
  const out = new THREE.Group();
  out.position.copy(group.position);
  out.rotation.copy(group.rotation);
  out.scale.copy(group.scale);
  if (geos.length) {
    const merged = mergeGeometries(geos, false);
    if (merged) {
      const m = new THREE.Mesh(merged, bakedMaterial);
      m.castShadow = castShadow;
      m.receiveShadow = false;
      out.add(m);
    }
    geos.forEach((g) => g.dispose());
  }
  for (const k of keep) {
    const world = new THREE.Matrix4().multiplyMatrices(inv, k.matrixWorld);
    k.removeFromParent();
    world.decompose(k.position, k.quaternion, k.scale);
    out.add(k);
  }
  return out;
}

const bakedCache = new Map<string, THREE.Group>();

/**
 * A glb scenery model flattened to one draw call (plus its emissive parts). Templates are cached,
 * every call returns a clone that shares geometry. `prepare` may recolour materials (clone them first).
 */
export function bakedModel(name: ModelName, variant = '', prepare?: (o: THREE.Object3D) => void): THREE.Group | null {
  const key = `${name}:${variant}`;
  let t = bakedCache.get(key);
  if (!t) {
    const src = cloneModel(name);
    if (!src) return null;
    prepare?.(src);
    const holder = new THREE.Group();
    holder.add(src);
    t = bake(holder);
    bakedCache.set(key, t);
  }
  return t.clone(true);
}

/**
 * Many copies of a scenery glb in a few draw calls: one InstancedMesh per part of the baked model
 * (the merged body plus each emissive part). Returns null when the glb is missing or there is nothing to place.
 */
export function instancedModel(
  name: ModelName,
  matrices: THREE.Matrix4[],
  variant = '',
  prepare?: (o: THREE.Object3D) => void,
  castShadow = true,
): THREE.Group | null {
  if (!matrices.length) return null;
  const t = bakedModel(name, variant, prepare);
  if (!t) return null;
  const out = new THREE.Group();
  const m4 = new THREE.Matrix4();
  for (const c of t.children) {
    const m = c as THREE.Mesh;
    if (!m.isMesh) continue;
    m.updateMatrix();
    const inst = new THREE.InstancedMesh(m.geometry, m.material, matrices.length);
    matrices.forEach((M, i) => inst.setMatrixAt(i, m4.multiplyMatrices(M, m.matrix)));
    inst.castShadow = castShadow && !(m.material as THREE.MeshLambertMaterial).emissive?.getHex();
    inst.computeBoundingSphere();
    out.add(inst);
  }
  return out;
}

// ---------------------------------------------------------------------------
// shared textures
// ---------------------------------------------------------------------------

let glowTex: THREE.CanvasTexture | null = null;
export function glowTexture(): THREE.CanvasTexture {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}

export function glowSprite(color: number, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTexture(),
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    }),
  );
  s.scale.setScalar(size);
  return s;
}

let blobTex: THREE.CanvasTexture | null = null;
const blobGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
let blobMat: THREE.MeshBasicMaterial | null = null;

/** Cheap fake shadow for dynamic things (characters, stones). */
export function blobShadow(size: number): THREE.Mesh {
  if (!blobTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(32, 32, 2, 32, 32, 32);
    grad.addColorStop(0, 'rgba(30,14,6,0.55)');
    grad.addColorStop(0.55, 'rgba(30,14,6,0.28)');
    grad.addColorStop(1, 'rgba(30,14,6,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    blobTex = new THREE.CanvasTexture(c);
    blobMat = new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, fog: false });
  }
  const m = new THREE.Mesh(blobGeo, blobMat!);
  m.scale.set(size, 1, size);
  m.position.set(0, 0.03, 0);
  m.renderOrder = 1;
  return m;
}

/** Deterministic PRNG so the village looks the same on every device. */
export function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function hashAddr(addr: string, salt = 0): number {
  let h = (2166136261 ^ salt) >>> 0;
  for (let i = 0; i < addr.length; i++) {
    h ^= addr.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0x5bd1e995);
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}
