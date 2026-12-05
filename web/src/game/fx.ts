import * as THREE from 'three';

const VERT = /* glsl */ `
  attribute float size;
  attribute vec4 pcolor;
  uniform float uScale;
  varying vec4 vColor;
  void main() {
    vColor = pcolor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  varying vec4 vColor;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.12, d);
    gl_FragColor = vec4(vColor.rgb, vColor.a * a);
  }
`;

interface Particle {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  life: number; max: number;
  size: number; grow: number;
  r: number; g: number; b: number;
  gravity: number; drag: number;
  floor: boolean;
}

class Pool {
  readonly points: THREE.Points;
  private items: Particle[] = [];
  private pos: Float32Array;
  private col: Float32Array;
  private siz: Float32Array;
  private geo: THREE.BufferGeometry;
  readonly material: THREE.ShaderMaterial;

  constructor(private cap: number, additive: boolean) {
    this.pos = new Float32Array(cap * 3);
    this.col = new Float32Array(cap * 4);
    this.siz = new Float32Array(cap);
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('pcolor', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.siz, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, 0);
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 600 } },
      transparent: true,
      depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  add(p: Particle): void {
    if (this.items.length >= this.cap) this.items.shift();
    this.items.push(p);
  }

  update(dt: number): void {
    let n = 0;
    const items = this.items;
    for (let i = 0; i < items.length; i++) {
      const p = items[i];
      p.life -= dt;
      if (p.life <= 0) continue;
      p.vy -= p.gravity * dt;
      const d = Math.exp(-p.drag * dt);
      p.vx *= d; p.vy *= d; p.vz *= d;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      if (p.floor && p.y < 0.03) {
        p.y = 0.03;
        p.vy = -p.vy * 0.35;
        p.vx *= 0.6; p.vz *= 0.6;
      }
      p.size += p.grow * dt;
      const k = p.life / p.max;
      this.pos[n * 3] = p.x; this.pos[n * 3 + 1] = p.y; this.pos[n * 3 + 2] = p.z;
      this.col[n * 4] = p.r; this.col[n * 4 + 1] = p.g; this.col[n * 4 + 2] = p.b;
      this.col[n * 4 + 3] = Math.min(1, k * 2.2);
      this.siz[n] = p.size;
      items[n++] = p;
    }
    items.length = n;
    this.geo.setDrawRange(0, n);
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.pcolor.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
  }
}

const R = (a: number, b: number) => a + Math.random() * (b - a);

/** Sparks, fire, ash, debris. Two point clouds (additive + normal), no textures. */
export class Fx {
  private glow = new Pool(420, true);
  private solid = new Pool(260, false);

  constructor(scene: THREE.Scene) {
    scene.add(this.glow.points, this.solid.points);
  }

  resize(pixelHeight: number, fovDeg: number): void {
    const s = pixelHeight / (2 * Math.tan((fovDeg * Math.PI) / 360));
    this.glow.material.uniforms.uScale.value = s;
    this.solid.material.uniforms.uScale.value = s;
  }

  update(dt: number): void {
    this.glow.update(dt);
    this.solid.update(dt);
  }

  /** Hammer / sword impact sparks. */
  sparks(at: THREE.Vector3, count = 14, color: [number, number, number] = [1, 0.75, 0.3], power = 1): void {
    for (let i = 0; i < count; i++) {
      const a = R(0, Math.PI * 2);
      const sp = R(1.2, 4.2) * power;
      const max = R(0.25, 0.6);
      this.glow.add({
        x: at.x, y: at.y, z: at.z,
        vx: Math.cos(a) * sp, vy: R(1.5, 4.5) * power, vz: Math.sin(a) * sp,
        life: max, max, size: R(0.05, 0.11), grow: -0.05,
        r: color[0], g: color[1] * R(0.7, 1), b: color[2], gravity: 11, drag: 1.2, floor: true,
      });
    }
  }

  /** Soft expanding flash (success). */
  burst(at: THREE.Vector3, color: [number, number, number], count = 40): void {
    for (let i = 0; i < count; i++) {
      const a = R(0, Math.PI * 2);
      const e = R(-0.3, 1.2);
      const sp = R(1.5, 5);
      const max = R(0.5, 1.1);
      this.glow.add({
        x: at.x, y: at.y, z: at.z,
        vx: Math.cos(a) * Math.cos(e) * sp, vy: Math.sin(e) * sp + 1, vz: Math.sin(a) * Math.cos(e) * sp,
        life: max, max, size: R(0.1, 0.22), grow: -0.08,
        r: color[0], g: color[1], b: color[2], gravity: 1.5, drag: 2.2, floor: false,
      });
    }
    const max = 0.45;
    this.glow.add({ x: at.x, y: at.y, z: at.z, vx: 0, vy: 0, vz: 0, life: max, max, size: 1.2, grow: 9, r: color[0], g: color[1], b: color[2], gravity: 0, drag: 0, floor: false });
  }

  /** Fire tongues (burn). Call for a few frames. */
  fire(at: THREE.Vector3, count = 6, spread = 0.25): void {
    for (let i = 0; i < count; i++) {
      const max = R(0.35, 0.8);
      const hot = Math.random();
      this.glow.add({
        x: at.x + R(-spread, spread), y: at.y + R(0, 0.1), z: at.z + R(-spread, spread),
        vx: R(-0.3, 0.3), vy: R(1.2, 3.2), vz: R(-0.3, 0.3),
        life: max, max, size: R(0.18, 0.42), grow: -0.3,
        r: 1, g: 0.25 + hot * 0.5, b: 0.05 + hot * 0.1, gravity: -1.5, drag: 1.0, floor: false,
      });
    }
  }

  /** Dark ash flakes drifting down (burn aftermath). */
  ash(at: THREE.Vector3, count = 26): void {
    for (let i = 0; i < count; i++) {
      const a = R(0, Math.PI * 2);
      const sp = R(0.3, 1.6);
      const max = R(1.2, 2.4);
      const c = R(0.08, 0.22);
      this.solid.add({
        x: at.x, y: at.y + R(0, 0.4), z: at.z,
        vx: Math.cos(a) * sp, vy: R(1.2, 3.2), vz: Math.sin(a) * sp,
        life: max, max, size: R(0.05, 0.12), grow: 0,
        r: c, g: c * 0.95, b: c * 0.9, gravity: 2.2, drag: 1.6, floor: true,
      });
    }
  }

  /** Rock chips from a metin stone. */
  debris(at: THREE.Vector3, count = 10, color: [number, number, number] = [0.3, 0.26, 0.36]): void {
    for (let i = 0; i < count; i++) {
      const a = R(0, Math.PI * 2);
      const sp = R(1, 3.4);
      const max = R(0.5, 1.0);
      const s = R(0.7, 1.2);
      this.solid.add({
        x: at.x, y: at.y, z: at.z,
        vx: Math.cos(a) * sp, vy: R(2, 5), vz: Math.sin(a) * sp,
        life: max, max, size: R(0.08, 0.18), grow: -0.05,
        r: color[0] * s, g: color[1] * s, b: color[2] * s, gravity: 13, drag: 0.6, floor: true,
      });
    }
  }

  /** Faint glow left behind by a high-tier sword tip while it swings. */
  trail(at: THREE.Vector3, color: [number, number, number]): void {
    for (let i = 0; i < 2; i++) {
      const max = R(0.14, 0.24);
      this.glow.add({
        x: at.x + R(-0.03, 0.03), y: at.y + R(-0.03, 0.03), z: at.z + R(-0.03, 0.03),
        vx: 0, vy: R(0, 0.3), vz: 0,
        life: max, max, size: R(0.1, 0.16), grow: -0.4,
        r: color[0], g: color[1], b: color[2], gravity: 0, drag: 0, floor: false,
      });
    }
  }

  /** Lazy embers rising from the furnace. */
  ember(at: THREE.Vector3): void {
    const max = R(0.8, 1.6);
    this.glow.add({
      x: at.x + R(-0.25, 0.25), y: at.y, z: at.z + R(-0.1, 0.1),
      vx: R(-0.2, 0.2), vy: R(0.6, 1.4), vz: R(0, 0.4),
      life: max, max, size: R(0.04, 0.08), grow: 0,
      r: 1, g: R(0.4, 0.7), b: 0.15, gravity: -0.4, drag: 0.5, floor: false,
    });
  }
}

/**
 * Game feel: camera shake (trauma with squared falloff) and hit-stop (a few ms of frozen animation).
 * No allocations per frame; the camera is re-placed every frame, so the offsets never drift.
 */
export class Juice {
  private trauma = 0;
  private t = 0;
  private stopLeft = 0;

  /** amount 0..1: 0.2 a tap, 0.4 a solid hit, 0.8 a disaster */
  shake(amount: number): void {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  hitStop(ms: number): void {
    this.stopLeft = Math.max(this.stopLeft, ms / 1000);
  }

  /** Advance with the real frame time; returns the time step the animation should use. */
  step(dt: number): number {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    if (this.stopLeft > 0) {
      this.stopLeft -= dt;
      return dt * 0.04;
    }
    return dt;
  }

  /** Call after the camera has been positioned and aimed for this frame. */
  apply(camera: THREE.Camera): void {
    if (this.trauma <= 0) return;
    const s = this.trauma * this.trauma;
    const t = this.t;
    const n = (a: number, b: number) => Math.sin(t * a) * 0.6 + Math.sin(t * b + 1.7) * 0.4;
    camera.position.x += n(47, 71) * 0.22 * s;
    camera.position.y += n(53, 89) * 0.16 * s;
    camera.rotateZ(n(41, 67) * 0.035 * s);
  }
}
