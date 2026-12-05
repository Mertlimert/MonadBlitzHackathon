import * as THREE from 'three';
import { rng } from './assets';

/**
 * Grass for the open ground: clumps of 5 thin blades (5 triangles), instanced, no shadows, normals pointing up so
 * every blade takes the same soft light. Split into sectors so off-screen clumps are culled. Blades sway in the
 * vertex shader (tips only), so the field moves for free on the CPU.
 */
export function createGrass(
  scene: THREE.Scene,
  count: number,
  spot: (r: () => number) => [number, number] | null,
  height: (x: number, z: number) => number,
): { update(t: number): void } {
  // one clump: base dark, tip light, in vertex colours
  const pos: number[] = [];
  const col: number[] = [];
  const base = new THREE.Color(0x3f5a2c);
  const tipA = new THREE.Color(0x9fb45a);
  const tipB = new THREE.Color(0xc2b866);
  const r0 = rng(5);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r0() * 0.8;
    const ox = Math.cos(a) * 0.09;
    const oz = Math.sin(a) * 0.09;
    const w = 0.045 + r0() * 0.025;
    const h = 0.28 + r0() * 0.26;
    const lean = 0.08 + r0() * 0.1;
    const px = -Math.sin(a) * w;
    const pz = Math.cos(a) * w;
    pos.push(ox - px, 0, oz - pz, ox + px, 0, oz + pz, ox + Math.cos(a) * lean, h, oz + Math.sin(a) * lean);
    const tip = i % 2 ? tipA : tipB;
    col.push(base.r, base.g, base.b, base.r, base.g, base.b, tip.r, tip.g, tip.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(pos.length / 3).fill(0).flatMap(() => [0, 1, 0]), 3));

  const uniforms = { uTime: { value: 0 } };
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec2 wp = vec2(instanceMatrix[3][0], instanceMatrix[3][2]);
        #else
          vec2 wp = vec2(0.0);
        #endif
        float sway = sin(uTime * 1.7 + wp.x * 0.35 + wp.y * 0.21) * 0.6 + sin(uTime * 3.1 + wp.x * 0.9) * 0.25;
        transformed.x += sway * 0.09 * position.y * 2.0;
        transformed.z += sway * 0.05 * position.y * 2.0;`,
      );
  };

  const r = rng(91);
  const buckets = new Map<number, THREE.Matrix4[]>();
  const dummy = new THREE.Object3D();
  for (let tries = 0, n = 0; tries < count * 6 && n < count; tries++) {
    const p = spot(r);
    if (!p) continue;
    const [x, z] = p;
    dummy.position.set(x, height(x, z) - 0.02, z);
    dummy.rotation.set(0, r() * 6.3, 0);
    const s = 1.0 + r() * 0.75;
    dummy.scale.set(s, s * (0.8 + r() * 0.5), s);
    dummy.updateMatrix();
    const k = Math.floor(((Math.atan2(x, z) + Math.PI) / (Math.PI * 2)) * 10) % 10 + (Math.hypot(x, z) > 24 ? 10 : 0);
    let b = buckets.get(k);
    if (!b) buckets.set(k, (b = []));
    b.push(dummy.matrix.clone());
    n++;
  }
  const tint = new THREE.Color();
  for (const list of buckets.values()) {
    const im = new THREE.InstancedMesh(geo, material, list.length);
    list.forEach((m, i) => {
      im.setMatrixAt(i, m);
      tint.setHSL(0.22 + r() * 0.06, 0.25 + r() * 0.2, 0.42 + r() * 0.18);
      im.setColorAt(i, tint.multiplyScalar(2.0));
    });
    im.castShadow = false;
    im.receiveShadow = false;
    im.computeBoundingSphere();
    scene.add(im);
  }
  return {
    update(t: number) {
      uniforms.uTime.value = t;
    },
  };
}
