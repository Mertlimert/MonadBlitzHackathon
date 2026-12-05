import * as THREE from 'three';
import { cloneModel, glowSprite, glowTexture } from './assets';

/** Metin2 style glow tiers: +0..2 steel, +3..4 blue, +5..6 purple, +7..8 orange, +9 red-gold. */
export function tierColor(level: number): { color: number; strength: number; css: string } {
  if (level >= 9) return { color: 0xffb030, strength: 1.0, css: '#ffc24a' };
  if (level >= 7) return { color: 0xff7a1a, strength: 0.8, css: '#ff9a3c' };
  if (level >= 5) return { color: 0xa855ff, strength: 0.7, css: '#c58bff' };
  if (level >= 3) return { color: 0x3aa0ff, strength: 0.6, css: '#6cb8ff' };
  return { color: 0x000000, strength: 0, css: '#e9e2d4' };
}

function buildFallbackSword(): { group: THREE.Group; blade: THREE.MeshLambertMaterial[] } {
  const g = new THREE.Group();
  const steel = new THREE.MeshLambertMaterial({ color: 0xcfd6dc, flatShading: true });
  const edge = new THREE.MeshLambertMaterial({ color: 0xeef2f5, flatShading: true });
  const gold = new THREE.MeshLambertMaterial({ color: 0xc9a23a, flatShading: true });
  const leather = new THREE.MeshLambertMaterial({ color: 0x4a2c1a, flatShading: true });

  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.7, 0.022), steel);
  blade.position.y = 0.52;
  const fuller = new THREE.Mesh(new THREE.BoxGeometry(0.022, 0.6, 0.03), edge);
  fuller.position.y = 0.5;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.053, 0.14, 4), steel);
  tip.scale.z = 0.3;
  tip.rotation.y = Math.PI / 4;
  tip.position.y = 0.94;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.04, 0.06), gold);
  guard.position.y = 0.16;
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.022, 0.15, 6), leather);
  grip.position.y = 0.075;
  const pommel = new THREE.Mesh(new THREE.OctahedronGeometry(0.035), gold);
  g.add(blade, fuller, tip, guard, grip, pommel);
  return { group: g, blade: [steel, edge] };
}

/**
 * A sword with level based glow. Same convention as sword.glb: origin at the grip centre,
 * blade along -Z, so it can be added to a character's SwordSocket with an identity transform.
 */
export class SwordView {
  readonly group = new THREE.Group();
  private bladeMats: THREE.MeshLambertMaterial[] = [];
  private planes: THREE.Mesh[] = [];
  private halo: THREE.Sprite;
  private glowMat: THREE.MeshBasicMaterial;
  private points: THREE.Points | null = null;
  private level = -1;
  /** glow helpers live here: local +Y runs along the blade */
  private fx = new THREE.Group();
  private t = Math.random() * 10;
  private strength = 0;
  /** extra heat (0..1) while lying on the anvil */
  heat = 0;

  constructor() {
    const glb = cloneModel('sword');
    if (glb) {
      // per-instance materials so every sword can glow on its own
      glb.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = false;
        const src = m.material as THREE.MeshStandardMaterial;
        if (src && 'emissive' in src) {
          const c = src.clone();
          m.material = c;
          const isBlade = /blade|bicak|namlu/i.test(m.name) || /blade/i.test(src.name);
          (c as unknown as { _blade: boolean })._blade = isBlade;
          this.bladeMats.push(c as unknown as THREE.MeshLambertMaterial);
        }
      });
      // if some mesh is explicitly the blade, only that one glows
      const tagged = this.bladeMats.filter((m) => (m as unknown as { _blade: boolean })._blade);
      if (tagged.length) this.bladeMats = tagged;
      this.group.add(glb);
    } else {
      const f = buildFallbackSword();
      this.bladeMats = f.blade;
      f.group.rotation.x = -Math.PI / 2; // +Y blade -> -Z
      f.group.position.z = 0.08;
      this.group.add(f.group);
    }

    this.glowMat = new THREE.MeshBasicMaterial({
      map: glowTexture(),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.fx.rotation.x = -Math.PI / 2;
    this.group.add(this.fx);
    const geo = new THREE.PlaneGeometry(0.5, 1.25);
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Mesh(geo, this.glowMat);
      p.position.y = 0.45;
      p.rotation.y = (i * Math.PI) / 2;
      p.visible = false;
      this.planes.push(p);
      this.fx.add(p);
    }
    this.halo = glowSprite(0xffffff, 0.9, 0);
    this.halo.position.y = 0.45;
    this.halo.visible = false;
    this.fx.add(this.halo);
  }

  setLevel(level: number): void {
    if (level === this.level) return;
    this.level = level;
    const tier = tierColor(level);
    this.strength = tier.strength;
    const on = tier.strength > 0;
    for (const p of this.planes) p.visible = on;
    this.halo.visible = on;
    this.glowMat.color.setHex(tier.color);
    this.halo.material.color.setHex(tier.color);

    if (level >= 9 && !this.points) {
      const n = 14;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        pos[i * 3] = (Math.random() - 0.5) * 0.2;
        pos[i * 3 + 1] = Math.random();
        pos[i * 3 + 2] = (Math.random() - 0.5) * 0.2;
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.points = new THREE.Points(
        g,
        new THREE.PointsMaterial({
          map: glowTexture(),
          color: 0xffd060,
          size: 0.13,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          fog: false,
        }),
      );
      this.points.frustumCulled = false;
      this.fx.add(this.points);
    }
    if (this.points) this.points.visible = level >= 9;
  }

  update(dt: number): void {
    this.t += dt;
    const pulse = 0.82 + Math.sin(this.t * 3.2) * 0.18;
    const tier = tierColor(this.level);
    const e = this.strength * pulse;
    for (const m of this.bladeMats) {
      if (this.heat > 0.01) {
        m.emissive.setHex(0xff5a10);
        m.emissiveIntensity = this.heat * 1.6;
      } else {
        m.emissive.setHex(tier.color);
        m.emissiveIntensity = e * 0.9;
      }
    }
    this.glowMat.opacity = e * 0.75;
    this.halo.material.opacity = e * 0.35;
    if (this.level >= 9) this.halo.material.color.setHex(0xff4020);
    if (this.points && this.points.visible) {
      const a = this.points.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < a.count; i++) {
        let y = a.getY(i) + dt * (0.35 + (i % 4) * 0.12);
        if (y > 1.1) {
          y = 0.05;
          a.setX(i, (Math.random() - 0.5) * 0.2);
          a.setZ(i, (Math.random() - 0.5) * 0.2);
        }
        a.setY(i, y);
      }
      a.needsUpdate = true;
    }
  }
}
