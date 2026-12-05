import * as THREE from 'three';
import { bake, box } from './assets';

/**
 * A low-poly pickaxe in the same hand frame as sword.glb (grip at the origin, shaft along -Z, striking point +Y),
 * so Character's swing reads as a pick blow. Purely visual.
 */
function makePickaxe(): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.07, 0.07, 1.0, 0x7a5232, 0, 0, -0.38)); // shaft
  g.add(box(0.09, 0.09, 0.12, 0x4a3220, 0, 0, 0.08)); // grip end
  g.add(box(0.11, 0.12, 0.13, 0x5d6066, 0, 0, -0.86)); // collar
  const head = box(0.08, 0.62, 0.09, 0x8d939b, 0, 0.05, -0.86);
  g.add(head);
  const tip = box(0.06, 0.16, 0.06, 0xc9ced4, 0, 0.42, -0.84); // bright point that hits the stone
  tip.rotation.x = 0.35;
  g.add(tip);
  const back = box(0.06, 0.12, 0.06, 0xc9ced4, 0, -0.31, -0.84);
  back.rotation.x = -0.35;
  g.add(back);
  return bake(g, false);
}

let proto: THREE.Group | null = null;

/** Shows a pickaxe in place of the sword for one swing; repeated calls keep it out until the last swing ends. */
export function pickSwing(holder: THREE.Object3D, sword: THREE.Object3D, ms = 340): void {
  const u = holder.userData as { pick?: THREE.Object3D; pickTimer?: number; swordWas?: boolean };
  if (!u.pick) {
    proto ??= makePickaxe();
    u.pick = proto.clone();
    holder.add(u.pick);
  }
  if (u.pickTimer === undefined) u.swordWas = sword.visible;
  else clearTimeout(u.pickTimer);
  u.pick.visible = true;
  sword.visible = false;
  u.pickTimer = window.setTimeout(() => {
    u.pick!.visible = false;
    sword.visible = u.swordWas ?? true;
    u.pickTimer = undefined;
  }, ms);
}
