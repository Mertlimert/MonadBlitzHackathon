import * as THREE from 'three';
import { glowTexture, rng } from './assets';

// Dusk backdrop for the village: painted sky dome, three layered Taurus-like mountain rings,
// drifting dust motes and a few circling birds. ~10 draw calls, ~2k triangles, no lights/shadows.

const FOG_HEX = 0x8f7189; // keep in sync with world.ts FOG_COLOR
const SKY_RADIUS = 120;

// --- tunables ---------------------------------------------------------------
const MOUNTAINS: Array<{ radius: number; base: number; amp: number; bottom: number; mid: number; top: number; snow: number; seed: number }> = [
  // radius, base y (absolute), peak amplitude, vertex colours (bottom haze is blended to fog), snow amount
  { radius: 110, base: -12, amp: 66, bottom: 0xb48fa6, mid: 0xa88ab0, top: 0xc4a4bb, snow: 1.0, seed: 11 },
  { radius: 90, base: -12, amp: 54, bottom: 0x9a7a9a, mid: 0x8a6c9c, top: 0x9c80a8, snow: 0.35, seed: 23 },
  { radius: 70, base: -12, amp: 44, bottom: 0x7f6288, mid: 0x6c5584, top: 0x7a6491, snow: 0, seed: 37 },
];
const MOTE_COUNT = 60;
const MOTE_BOX = 14; // half extent (m) of the mote volume around the camera target
const BIRD_COUNT = 5;

// --- sky --------------------------------------------------------------------
function makeSky(): THREE.Mesh {
  const W = 512;
  const H = 256;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const rand = rng(7);

  // vertical gradient; horizon is at y = H/2, colours at/below it merge into the fog colour
  const grad = g.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0.0, '#141943');
  grad.addColorStop(0.12, '#222a64');
  grad.addColorStop(0.24, '#41408a');
  grad.addColorStop(0.33, '#76589a');
  grad.addColorStop(0.4, '#b77a98');
  grad.addColorStop(0.45, '#e5948a');
  grad.addColorStop(0.485, '#f6b68a');
  grad.addColorStop(0.5, '#f1ae88');
  grad.addColorStop(0.53, '#8f7189');
  grad.addColorStop(1.0, '#8f7189');
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  // draw with horizontal wrap so the seam of the equirect map is invisible
  const wrapped = (fn: (dx: number) => void): void => {
    fn(-W);
    fn(0);
    fn(W);
  };

  // sun glow in the west-north-west (u ~ 0.926 for world dir (-80, 7, -40))
  const sunX = 0.926 * W;
  wrapped((dx) => {
    g.save();
    g.translate(sunX + dx, 122);
    g.scale(1.7, 1);
    const sg = g.createRadialGradient(0, 0, 0, 0, 0, 80);
    sg.addColorStop(0, 'rgba(255,214,160,0.85)');
    sg.addColorStop(0.35, 'rgba(255,165,125,0.4)');
    sg.addColorStop(1, 'rgba(255,140,120,0)');
    g.fillStyle = sg;
    g.fillRect(-100, -100, 200, 200);
    g.restore();
  });

  // stylised horizontal cloud streaks: violet body, peach underside, strongest near the sun
  for (let i = 0; i < 16; i++) {
    const west = i < 11;
    const cx = west ? sunX + (rand() - 0.5) * 230 : rand() * W;
    const cy = 62 + rand() * 54;
    const rx = 28 + rand() * 50;
    const ry = 2.5 + rand() * 3.5;
    const lit = west ? 1 - Math.min(1, Math.abs(cx - sunX) / 130) * 0.55 : 0.3;
    wrapped((dx) => {
      const blob = (ox: number, oy: number, r: number, col: string): void => {
        g.save();
        g.translate(cx + dx + ox, cy + oy);
        g.scale(1, ry / rx);
        const cg = g.createRadialGradient(0, 0, 0, 0, 0, r);
        cg.addColorStop(0, col);
        cg.addColorStop(1, col.replace(/[\d.]+\)$/, '0)'));
        g.fillStyle = cg;
        g.fillRect(-r, -r, r * 2, r * 2);
        g.restore();
      };
      blob(0, -ry * 0.3, rx, `rgba(104,78,138,${(0.5 * (0.6 + lit * 0.4)).toFixed(2)})`); // shaded body
      blob(rx * 0.1, ry * 0.9, rx * 0.8, `rgba(255,170,132,${(0.62 * lit).toFixed(2)})`); // peach underside
      blob(-rx * 0.2, ry * 1.3, rx * 0.45, `rgba(255,205,160,${(0.5 * lit).toFixed(2)})`); // hot core
    });
  }

  // first stars near the zenith
  for (let i = 0; i < 30; i++) {
    const x = rand() * W;
    const y = 4 + rand() * 62;
    g.fillStyle = `rgba(255,240,225,${(0.35 + rand() * 0.55).toFixed(2)})`;
    g.fillRect(Math.floor(x), Math.floor(y), 1, 1);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(
    new THREE.SphereGeometry(SKY_RADIUS, 32, 16),
    new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }),
  );
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

// --- mountains --------------------------------------------------------------
function makeRing(cfg: (typeof MOUNTAINS)[number], order: number): THREE.Mesh {
  const N = 64;
  const rand = rng(cfg.seed);
  const p1 = rand() * 6.28;
  const p2 = rand() * 6.28;
  const pos = new Float32Array(N * 3 * 3);
  const col = new Float32Array(N * 3 * 3);
  const idx: number[] = [];
  const fog = new THREE.Color(FOG_HEX);
  const cBot = new THREE.Color(cfg.bottom).lerp(fog, 0.55);
  const cMid = new THREE.Color(cfg.mid);
  const cTop = new THREE.Color(cfg.top);
  const snow = new THREE.Color(0xf3dde0);
  const rim = new THREE.Color(0xe39a86);
  const tmp = new THREE.Color();

  for (let i = 0; i < N; i++) {
    const th = (i / N) * Math.PI * 2; // 0 = north (-Z), pi/2 = east
    const x = Math.sin(th) * cfg.radius;
    const z = -Math.cos(th) * cfg.radius;
    // broad ridge line + alternating sharp peaks and saddles
    let h = 0.5 + 0.22 * Math.sin(th * 3 + p1) + 0.14 * Math.sin(th * 7 + p2) + (i % 2 ? 0.2 : -0.1) * (0.4 + rand());
    h = Math.max(0.18, Math.min(1, h));
    const hy = h * cfg.amp;
    const north = Math.max(0, Math.cos(th));
    const west = Math.max(0, -Math.sin(th));
    const snowK = cfg.snow * north * Math.max(0, Math.min(1, (h - 0.55) / 0.3));

    // bottom, mid, top rows
    const rows: Array<[number, THREE.Color]> = [
      [cfg.base, cBot],
      [cfg.base + hy * 0.5 + (rand() - 0.5) * 2, cMid],
      [cfg.base + hy, cTop],
    ];
    for (let r = 0; r < 3; r++) {
      const o = (r * N + i) * 3;
      pos[o] = x;
      pos[o + 1] = rows[r][0];
      pos[o + 2] = z;
      tmp.copy(rows[r][1]);
      if (r > 0) tmp.lerp(rim, west * (r === 2 ? 0.28 : 0.12)); // warm sunset rim on the west
      if (r === 2) tmp.lerp(snow, snowK);
      else if (r === 1) tmp.lerp(snow, snowK * 0.3);
      col[o] = tmp.r;
      col[o + 1] = tmp.g;
      col[o + 2] = tmp.b;
    }
    const j = (i + 1) % N;
    for (let r = 0; r < 2; r++) {
      const a = r * N + i;
      const b = r * N + j;
      const c2 = (r + 1) * N + i;
      const d = (r + 1) * N + j;
      idx.push(a, b, c2, b, d, c2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(idx);
  const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide, depthWrite: false }));
  m.renderOrder = order;
  m.frustumCulled = false;
  return m;
}

// --- main -------------------------------------------------------------------
const _dir = new THREE.Vector3();

export function createAtmosphere(scene: THREE.Scene): { update(dt: number, camera: THREE.Camera): void } {
  const sky = makeSky();
  scene.add(sky);

  // mountains follow the camera on the ground plane so they never parallax
  const mountains = new THREE.Group();
  MOUNTAINS.forEach((cfg, i) => mountains.add(makeRing(cfg, -9 + i))); // far ring first
  scene.add(mountains);

  // --- dust motes / pollen
  const rand = rng(99);
  const base = new Float32Array(MOTE_COUNT * 3);
  const phase = new Float32Array(MOTE_COUNT);
  const mpos = new Float32Array(MOTE_COUNT * 3);
  for (let i = 0; i < MOTE_COUNT; i++) {
    base[i * 3] = (rand() * 2 - 1) * MOTE_BOX;
    base[i * 3 + 1] = 0.4 + rand() * 5.6;
    base[i * 3 + 2] = (rand() * 2 - 1) * MOTE_BOX;
    phase[i] = rand() * 6.28;
  }
  const moteGeo = new THREE.BufferGeometry();
  const moteAttr = new THREE.BufferAttribute(mpos, 3);
  moteGeo.setAttribute('position', moteAttr);
  const motes = new THREE.Points(
    moteGeo,
    new THREE.PointsMaterial({ map: glowTexture(), color: 0xffd79a, size: 0.22, transparent: true, opacity: 0.6, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  motes.frustumCulled = false;
  scene.add(motes);

  // --- birds: tiny dark V silhouettes, wings flap by scaling Y (tips rise/fall)
  const birdGeo = new THREE.BufferGeometry();
  birdGeo.setAttribute(
    'position',
    new THREE.BufferAttribute(new Float32Array([0.3, 0, 0, -0.1, 0, 0.2, -0.9, 0.0, 0.9 /* right wing tip is +z */, 0.3, 0, 0, -0.9, 0.0, -0.9, -0.1, 0, -0.2]), 3),
  );
  // tip vertices at y=0 here; raise them via a second attribute-free trick: bake tip height
  const bp = birdGeo.getAttribute('position') as THREE.BufferAttribute;
  bp.setY(2, 0.45);
  bp.setY(4, 0.45);
  const birdMat = new THREE.MeshBasicMaterial({ color: 0x2b2236, side: THREE.DoubleSide, fog: false });
  const birds: Array<{ m: THREE.Mesh; cx: number; cz: number; rx: number; rz: number; y: number; w: number; a: number; f: number; ph: number }> = [];
  for (let i = 0; i < BIRD_COUNT; i++) {
    const m = new THREE.Mesh(birdGeo, birdMat);
    m.scale.setScalar(1.3);
    m.frustumCulled = false;
    scene.add(m);
    birds.push({
      m,
      cx: (rand() - 0.5) * 16,
      cz: -6 + (rand() - 0.5) * 16,
      rx: 12 + rand() * 18,
      rz: 10 + rand() * 14,
      y: 18 + rand() * 7,
      w: (0.1 + rand() * 0.07) * (i % 2 ? 1 : -1),
      a: rand() * 6.28,
      f: 5 + rand() * 2.5,
      ph: rand() * 6.28,
    });
  }

  let t = 0;
  const H2 = MOTE_BOX * 2;
  return {
    update(dt: number, camera: THREE.Camera): void {
      t += dt;
      const cp = camera.position;
      sky.position.copy(cp);
      mountains.position.set(cp.x, 0, cp.z);

      // mote volume centred ~10 m ahead of the camera (about the player), wrapped in a box
      camera.getWorldDirection(_dir);
      const cx = cp.x + _dir.x * 10;
      const cz = cp.z + _dir.z * 10;
      for (let i = 0; i < MOTE_COUNT; i++) {
        const k = i * 3;
        const ph = phase[i];
        const px = base[k] + t * 0.25 + Math.sin(t * 0.4 + ph) * 0.8 - cx;
        const pz = base[k + 2] + t * 0.08 + Math.cos(t * 0.33 + ph) * 0.8 - cz;
        mpos[k] = cx + ((((px + MOTE_BOX) % H2) + H2) % H2) - MOTE_BOX;
        mpos[k + 1] = base[k + 1] + Math.sin(t * 0.5 + ph) * 0.5;
        mpos[k + 2] = cz + ((((pz + MOTE_BOX) % H2) + H2) % H2) - MOTE_BOX;
      }
      moteAttr.needsUpdate = true;

      for (let i = 0; i < birds.length; i++) {
        const b = birds[i];
        b.a += b.w * dt;
        const x = b.cx + Math.cos(b.a) * b.rx;
        const z = b.cz + Math.sin(b.a) * b.rz;
        const vx = -Math.sin(b.a) * b.rx * b.w;
        const vz = Math.cos(b.a) * b.rz * b.w;
        b.m.position.set(x, b.y + Math.sin(t * 0.4 + b.ph) * 1.2, z);
        b.m.rotation.y = Math.atan2(-vz, vx); // local +X is forward
        b.m.scale.y = 1.3 * (0.15 + 0.85 * Math.sin(t * b.f + b.ph)); // flap
      }
    },
  };
}
