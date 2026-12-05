import * as THREE from 'three';
import { bake, box } from './assets';

/** Show-only farm animals outside the walls: walk to a random spot, stop, graze, walk again. No collisions. */
type Kind = 'horse' | 'cow';

interface Animal {
  root: THREE.Group;
  head: THREE.Group;
  legs: THREE.Object3D[];
  speed: number;
  target: THREE.Vector2 | null;
  wait: number;
  phase: number;
  graze: number;
}

function leg(w: number, h: number, color: number, hoof: number, x: number, top: number, z: number): THREE.Object3D {
  const g = new THREE.Group();
  g.add(box(w, h, w, color, 0, -h / 2, 0), box(w * 1.1, 0.1, w * 1.1, hoof, 0, -h + 0.05, 0));
  const b = bake(g, true);
  b.position.set(x, top, z);
  return b;
}

function build(kind: Kind, coat: number, dark: number): Omit<Animal, 'speed' | 'target' | 'wait' | 'phase' | 'graze'> {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const legs: THREE.Object3D[] = [];
  if (kind === 'horse') {
    body.add(box(0.5, 0.55, 1.35, coat, 0, 1.12, 0));
    const tail = box(0.12, 0.6, 0.12, dark, 0, 0.98, -0.72);
    tail.rotation.x = 0.45;
    body.add(tail);
    head.position.set(0, 1.25, 0.55);
    const neck = box(0.26, 0.7, 0.32, coat, 0, 0.3, 0.12);
    neck.rotation.x = 0.55;
    const mane = box(0.08, 0.66, 0.12, dark, 0, 0.36, -0.02);
    mane.rotation.x = 0.55;
    head.add(neck, mane, box(0.24, 0.26, 0.56, coat, 0, 0.62, 0.42), box(0.06, 0.14, 0.06, dark, 0.08, 0.8, 0.22), box(0.06, 0.14, 0.06, dark, -0.08, 0.8, 0.22));
    for (const [x, z] of [[0.16, 0.5], [-0.16, 0.5], [0.16, -0.5], [-0.16, -0.5]]) legs.push(leg(0.13, 0.86, coat, dark, x, 0.9, z));
  } else {
    body.add(box(0.66, 0.62, 1.25, coat, 0, 0.92, 0), box(0.67, 0.3, 0.42, dark, 0, 1.0, -0.2), box(0.4, 0.25, 0.3, dark, 0.14, 0.98, 0.35));
    body.add(box(0.2, 0.12, 0.25, 0xe7a0a0, 0, 0.58, -0.25)); // udder
    const tail = box(0.07, 0.55, 0.07, dark, 0, 0.88, -0.64);
    tail.rotation.x = 0.2;
    body.add(tail);
    head.position.set(0, 1.0, 0.62);
    head.add(box(0.36, 0.36, 0.42, coat, 0, 0.08, 0.18), box(0.3, 0.16, 0.12, 0xd9a99a, 0, 0.0, 0.42), box(0.44, 0.06, 0.06, 0xe9e1c8, 0, 0.3, 0.1), box(0.1, 0.08, 0.14, dark, 0.22, 0.18, 0.05), box(0.1, 0.08, 0.14, dark, -0.22, 0.18, 0.05));
    for (const [x, z] of [[0.2, 0.42], [-0.2, 0.42], [0.2, -0.42], [-0.2, -0.42]]) legs.push(leg(0.15, 0.62, coat, 0x2b2420, x, 0.64, z));
  }
  const bh = bake(head, true);
  bh.position.copy(head.position);
  root.add(bake(body, true), bh, ...legs);
  return { root, head: bh, legs };
}

export function createHerd(
  scene: THREE.Scene,
  starts: Array<[number, number]>,
  ok: (x: number, z: number) => boolean,
  height: (x: number, z: number) => number,
): { update(dt: number): void } {
  const specs: Array<[Kind, number, number, number]> = [
    ['horse', 0x7a4a2a, 0x2e1d12, 1.0],
    ['cow', 0xe8e1d3, 0x2a2522, 0.55],
    ['horse', 0xcfc6b6, 0x5a5048, 0.9],
    ['cow', 0x8a5a3a, 0xe8e1d3, 0.6],
    ['horse', 0x3a2a22, 0x1a1210, 1.1],
  ];
  const herd: Animal[] = [];
  starts.slice(0, specs.length).forEach(([x, z], i) => {
    const [kind, coat, dark, speed] = specs[i];
    const a = build(kind, coat, dark);
    a.root.position.set(x, height(x, z), z);
    a.root.rotation.y = i * 2.1;
    scene.add(a.root);
    herd.push({ ...a, speed, target: null, wait: 1 + i * 1.3, phase: i, graze: 0 });
  });

  const segOk = (ax: number, az: number, bx: number, bz: number) => {
    for (let k = 1; k <= 10; k++) if (!ok(ax + ((bx - ax) * k) / 10, az + ((bz - az) * k) / 10)) return false;
    return true;
  };
  const pick = (a: Animal) => {
    const p = a.root.position;
    for (let k = 0; k < 20; k++) {
      const ang = Math.random() * Math.PI * 2;
      const d = 4 + Math.random() * 9;
      const x = p.x + Math.sin(ang) * d;
      const z = p.z + Math.cos(ang) * d;
      if (ok(x, z) && segOk(p.x, p.z, x, z)) return new THREE.Vector2(x, z);
    }
    return null;
  };

  return {
    update(dt: number) {
      for (const a of herd) {
        const p = a.root.position;
        let walking = false;
        if (a.target) {
          const dx = a.target.x - p.x;
          const dz = a.target.y - p.z;
          const d = Math.hypot(dx, dz);
          const want = Math.atan2(dx, dz);
          let dy = want - a.root.rotation.y;
          dy = Math.atan2(Math.sin(dy), Math.cos(dy));
          a.root.rotation.y += dy * Math.min(1, dt * 2.5);
          if (d < 0.3) {
            a.target = null;
            a.wait = 2 + Math.random() * 5;
          } else if (Math.abs(dy) < 0.6) {
            const s = Math.min(d, a.speed * dt);
            p.x += (dx / d) * s;
            p.z += (dz / d) * s;
            p.y = height(p.x, p.z);
            walking = true;
          }
        } else {
          a.wait -= dt;
          if (a.wait <= 0) {
            a.target = pick(a);
            if (!a.target) a.wait = 2;
          }
        }
        a.phase += dt * (walking ? a.speed * 5.5 : 0);
        const sw = walking ? Math.sin(a.phase) * 0.45 : 0;
        a.legs.forEach((l, i) => {
          l.rotation.x += ((i === 0 || i === 3 ? sw : -sw) - l.rotation.x) * Math.min(1, dt * 10);
        });
        a.graze += ((!walking && a.wait > 1.2 ? 1 : 0) - a.graze) * Math.min(1, dt * 2);
        a.head.rotation.x = a.graze * 0.95 + (walking ? Math.sin(a.phase * 2) * 0.05 : 0);
      }
    },
  };
}
