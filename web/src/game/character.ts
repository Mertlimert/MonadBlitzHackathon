import * as THREE from 'three';
import { bake, blobShadow, box, cloneModel } from './assets';

export interface Look {
  tunic: number;
  pants: number;
  hair: number;
  skin: number;
  accent: number;
  smith?: boolean;
}

export const PLAYER_LOOK: Look = { tunic: 0xa8322a, pants: 0x3a2f2a, hair: 0x2a1c14, skin: 0xe2b48c, accent: 0xe8c45a };
export const SMITH_LOOK: Look = { tunic: 0x7a6a58, pants: 0x3b2c22, hair: 0x4a4038, skin: 0xc9966e, accent: 0x5a3a22, smith: true };

const TUNICS = [0x2f6f8f, 0x4f7d3a, 0x7c4a9a, 0xc27a2a, 0x2d8a7a, 0x8a3a5a, 0x4a5aa8, 0x9a8a3a, 0x6a7a8a];
const HAIRS = [0x2a1c14, 0x4a3020, 0x151515, 0x6a4a2a, 0x8a6a3a];
const SKINS = [0xe2b48c, 0xd9a47a, 0xc98f66, 0xeec4a0];

export function lookFromHash(h1: number, h2: number, h3: number): Look {
  return {
    tunic: TUNICS[Math.floor(h1 * TUNICS.length)],
    pants: 0x3a2f2a,
    hair: HAIRS[Math.floor(h2 * HAIRS.length)],
    skin: SKINS[Math.floor(h3 * SKINS.length)],
    accent: 0xd8d0c0,
  };
}

/** Same hand socket orientation as the glb rig: held items point along the socket's -Z. */
const SOCKET_QUAT = new THREE.Quaternion(0.985, 0, 0, 0.174).normalize();

const NODE_NAMES = ['Torso', 'Head', 'ArmL', 'ArmR', 'LegL', 'LegR'] as const;
type NodeName = (typeof NODE_NAMES)[number];

/**
 * Primitive fallback character. Uses the SAME node names as character.glb / blacksmith.glb
 * (Torso, Head, ArmL, ArmR, LegL, LegR + SwordSocket) so one animation path serves both.
 */
function buildFallback(look: Look): THREE.Group {
  const root = new THREE.Group();
  const dark = 0x2a1e18;

  const leg = (side: number, name: string) => {
    const g = new THREE.Group();
    g.add(box(0.17, 0.66, 0.19, look.pants, 0, -0.33, 0));
    g.add(box(0.19, 0.16, 0.27, dark, 0, -0.7, 0.03));
    g.position.set(side * 0.115, 0.78, 0);
    const b = bake(g, false);
    b.name = name;
    root.add(b);
  };
  leg(1, 'LegL');
  leg(-1, 'LegR');

  const torso = new THREE.Group();
  torso.add(box(0.46, 0.56, 0.27, look.tunic, 0, 0.34, 0));
  torso.add(box(0.5, 0.2, 0.3, look.tunic, 0, 0.0, 0));
  torso.add(box(0.5, 0.08, 0.31, dark, 0, 0.11, 0));
  torso.add(box(0.09, 0.09, 0.03, look.accent, 0, 0.11, 0.16));
  if (look.smith) {
    torso.add(box(0.4, 0.62, 0.04, look.accent, 0, 0.22, 0.15)); // leather apron
  } else {
    torso.add(box(0.5, 0.1, 0.3, look.accent, 0, 0.57, 0)); // collar
  }
  torso.position.set(0, 0.78, 0);
  const torsoB = bake(torso, false);
  torsoB.name = 'Torso';
  root.add(torsoB);

  const head = new THREE.Group();
  head.add(box(0.3, 0.3, 0.29, look.skin, 0, 0.17, 0));
  head.add(box(0.04, 0.05, 0.02, 0x1a1210, -0.07, 0.19, 0.15));
  head.add(box(0.04, 0.05, 0.02, 0x1a1210, 0.07, 0.19, 0.15));
  if (look.smith) {
    head.add(box(0.3, 0.14, 0.12, look.hair, 0, 0.07, 0.12)); // beard
    head.add(box(0.33, 0.07, 0.32, 0x8a2a22, 0, 0.3, 0)); // bandana
  } else {
    head.add(box(0.33, 0.13, 0.32, look.hair, 0, 0.3, -0.005));
    head.add(box(0.33, 0.2, 0.1, look.hair, 0, 0.2, -0.12));
  }
  head.position.set(0, 1.4, 0);
  const headB = bake(head, false);
  headB.name = 'Head';
  root.add(headB);

  const arm = (side: number, name: string) => {
    const g = new THREE.Group();
    g.add(box(0.15, 0.3, 0.17, look.smith ? look.skin : look.tunic, 0, -0.12, 0));
    g.add(box(0.12, 0.3, 0.13, look.skin, 0, -0.41, 0));
    g.add(box(0.13, 0.1, 0.14, look.smith ? 0x4a3020 : look.skin, 0, -0.58, 0));
    g.position.set(side * 0.315, 1.33, 0);
    const b = bake(g, false);
    b.name = name;
    root.add(b);
    return b;
  };
  arm(1, 'ArmL');
  const armR = arm(-1, 'ArmR');
  const socket = new THREE.Group();
  socket.name = 'SwordSocket';
  socket.position.set(0, -0.6, 0);
  socket.quaternion.copy(SOCKET_QUAT);
  armR.add(socket);

  return root;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);
const smooth = (t: number) => t * t * (3 - 2 * t);

export class Character {
  /** World placement: set root.position / root.rotation.y. Model faces +Z. */
  readonly root = new THREE.Group();
  /** Attach held items here (sword, hammer). Lives inside SwordSocket. */
  readonly holder = new THREE.Group();
  moving = false;
  /** 0 = off, 1 = slow ambient hammering, 2 = fast forging */
  hammering: 0 | 1 | 2 = 0;
  onHammerHit: (() => void) | undefined;

  private body: THREE.Object3D;
  private nodes: Partial<Record<NodeName, THREE.Object3D>> = {};
  private rest = new Map<THREE.Object3D, THREE.Euler>();
  private t: number;
  private phase = 0;
  private moveBlend = 0;
  private attackT = -1;
  private hammerT = 0;
  /** true when character.glb / blacksmith.glb is used (the smith glb already holds a hammer) */
  readonly fromGlb: boolean;

  constructor(kind: 'character' | 'blacksmith', look: Look, seed = 0) {
    this.t = seed * 10;
    const glb = cloneModel(kind);
    if (glb) {
      glb.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).castShadow = false;
      });
    }
    this.fromGlb = !!glb;
    this.body = glb ?? buildFallback(look);
    if (glb) this.tint(look.tunic);
    if (!glb && look.smith) this.body.scale.setScalar(1.1);
    this.root.add(this.body);
    this.root.add(blobShadow(1.25));

    for (const n of NODE_NAMES) {
      const o = this.body.getObjectByName(n);
      if (o) {
        this.nodes[n] = o;
        this.rest.set(o, o.rotation.clone());
      }
    }
    // Hand socket. If the glb has it elsewhere than under ArmR, re-parent so it follows the swing.
    let socket = this.body.getObjectByName('SwordSocket');
    const armR = this.nodes.ArmR;
    if (socket && armR) {
      let p: THREE.Object3D | null = socket.parent;
      let under = false;
      while (p) {
        if (p === armR) under = true;
        p = p.parent;
      }
      if (!under) {
        this.root.updateMatrixWorld(true);
        armR.attach(socket);
      }
    }
    if (!socket) {
      socket = new THREE.Group();
      socket.position.set(0, -0.6, 0);
      socket.quaternion.copy(SOCKET_QUAT);
      (armR ?? this.body).add(socket);
    }
    // Everything already in the hand (the smith's Hammer) moves into `holder` so the wrist can animate it.
    for (const c of [...socket.children]) this.holder.add(c);
    socket.add(this.holder);
    void kind;
  }

  /** Recolours the glb material named 'Tint' for this instance only. */
  private tint(color: number): void {
    this.body.traverse((o) => {
      const m = o as THREE.Mesh;
      const src = m.material as THREE.MeshLambertMaterial | undefined;
      if (m.isMesh && src && src.name === 'Tint') {
        const c = src.clone();
        c.color.set(color);
        m.material = c;
      }
    });
  }

  attack(): void {
    this.attackT = 0;
  }

  get attacking(): boolean {
    return this.attackT >= 0;
  }

  private set(name: NodeName, x: number, z = 0): void {
    const o = this.nodes[name];
    if (!o) return;
    const r = this.rest.get(o)!;
    o.rotation.x = r.x + x;
    o.rotation.z = r.z + z * (o.position.x < 0 ? -1 : 1);
  }

  update(dt: number): void {
    this.t += dt;
    const k = 1 - Math.exp(-dt * 12);
    this.moveBlend += ((this.moving ? 1 : 0) - this.moveBlend) * k;
    if (this.moveBlend > 0.02) this.phase += dt * 10.5;
    const s = Math.sin(this.phase) * this.moveBlend;
    const breath = Math.sin(this.t * 2.1);

    const carry = -0.35;
    let armR = carry + s * 0.3 + breath * 0.03;
    let armL = -s * 0.7 + breath * 0.03;
    let lean = this.moveBlend * 0.09 + breath * 0.012;
    let wrist = 0;

    if (this.attackT >= 0) {
      this.attackT += dt / 0.27;
      const a = this.attackT;
      if (a < 0.35) {
        armR = lerp(carry, -2.9, smooth(a / 0.35));
        lean -= 0.08 * (a / 0.35);
      } else if (a < 0.62) {
        const q = (a - 0.35) / 0.27;
        armR = lerp(-2.9, -0.8, q * q);
        wrist = 1.1 * q;
        lean += 0.22 * q;
      } else {
        const q = clamp01((a - 0.62) / 0.38);
        armR = lerp(-0.8, carry, smooth(q));
        wrist = 1.1 * (1 - q);
        lean += 0.22 * (1 - q);
      }
      armL = 0.35;
      if (a >= 1) this.attackT = -1;
    } else if (this.hammering) {
      const period = this.hammering === 2 ? 0.36 : 1.6;
      const before = this.hammerT % 1;
      this.hammerT += dt / period;
      const a = this.hammerT % 1;
      if (a < 0.62) {
        const q = smooth(a / 0.62);
        armR = lerp(-0.75, -2.2, q);
        wrist = lerp(1.1, 0.3, q);
      } else if (a < 0.8) {
        const q = ((a - 0.62) / 0.18) ** 2;
        armR = lerp(-2.2, -0.75, q);
        wrist = lerp(0.3, 1.1, q);
      } else {
        armR = -0.75;
        wrist = 1.1;
      }
      if (before < 0.8 && a >= 0.8) this.onHammerHit?.();
      lean += a > 0.62 && a < 0.9 ? 0.12 : 0;
      armL = -0.5;
    }

    this.set('LegL', s * 0.8);
    this.set('LegR', -s * 0.8);
    this.set('ArmL', armL, 0.07);
    this.set('ArmR', armR, 0.07);
    this.set('Torso', lean);
    this.set('Head', breath * 0.025 - lean * 0.4);
    this.holder.rotation.x = wrist;
    this.body.position.y = Math.abs(Math.sin(this.phase)) * 0.05 * this.moveBlend + breath * 0.006;
  }
}
