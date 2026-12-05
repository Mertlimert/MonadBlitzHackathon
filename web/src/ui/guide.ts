import * as THREE from 'three';
import { icon } from './icons';

// The quest line: tells a new player what to do next and where it is.
// Not enough cevher for the next upgrade -> "go to the metin stone"; enough -> "go to the smith".
// A compass arrow in the HUD points at the target; when the target is on screen a bouncing
// marker floats above it. Everything is DOM, updated only when something visibly changed.

export interface GuideInput {
  camera: THREE.Camera;
  W: number;
  H: number;
  player: THREE.Vector3;
  /** metin stones: position + whether it can be cut right now */
  stones: Array<{ pos: THREE.Vector3; ready: boolean }>;
  smith: THREE.Vector3;
  cevher: number;
  /** cevher needed for the next upgrade; null at max level */
  cost: number | null;
  nearStone: boolean;
  nearSmith: boolean;
  /** hide everything (intro fly-in, a window open, busy) */
  hidden: boolean;
}

type Mode = 'stone' | 'smith' | 'max';

// The square is walled; the only way out is the east gate (mirrors world.ts: GATE_A = 105deg,
// WALL_R = 13.4, polar(a, r) = [sin a * r, cos a * r]). A straight arrow would walk players into
// the wall, so the route goes through two waypoints just inside and just outside the gate.
const WALL_R = 13.4;
const GATE_A = (105 * Math.PI) / 180;
const GATE_UX = Math.sin(GATE_A);
const GATE_UZ = Math.cos(GATE_A);
const GATE_IN = { x: Math.sin(GATE_A) * 11.2, z: Math.cos(GATE_A) * 11.2 };
const GATE_OUT = { x: Math.sin(GATE_A) * 15.2, z: Math.cos(GATE_A) * 15.2 };
const inside = (x: number, z: number) => Math.hypot(x, z) < WALL_R;
const flat = (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z);

/** next point to walk to + the walking distance left along the route */
function route(from: THREE.Vector3, to: THREE.Vector3): { next: { x: number; z: number }; dist: number } {
  const a = inside(from.x, from.z);
  if (a === inside(to.x, to.z)) return { next: to, dist: flat(from, to) };
  const [first, second] = a ? [GATE_IN, GATE_OUT] : [GATE_OUT, GATE_IN];
  // already standing in the gateway (between the two points, near its centre line): head for the far side
  const along = from.x * GATE_UX + from.z * GATE_UZ;
  const side = Math.abs(from.x * GATE_UZ - from.z * GATE_UX);
  const inGateway = side < 2.6 && (a ? along > 10.4 : along < 16);
  if (inGateway || flat(from, first) < 1.4) return { next: second, dist: flat(from, second) + flat(second, to) };
  return { next: first, dist: flat(from, first) + flat(first, second) + flat(second, to) };
}

export class Guide {
  private box: HTMLElement;
  private arrow: HTMLElement;
  private title: HTMLElement;
  private sub: HTMLElement;
  private mark: HTMLElement;
  private last = { text: '', sub: '', mode: '' as Mode | '', angle: 999, hidden: true, markOn: false, mx: -1, my: -1 };
  private v = new THREE.Vector3();
  private pv = new THREE.Vector3();
  private warnAt = 0;

  constructor(root: HTMLElement) {
    this.arrow = h('i', 'guide-arrow');
    this.arrow.append(icon('arrow'));
    this.title = h('b', 'guide-title');
    this.sub = h('span', 'guide-sub');
    const txt = h('span', 'guide-txt');
    txt.append(this.title, this.sub);
    this.box = h('div', 'guide hidden');
    this.box.append(h('span', 'guide-dial'), txt);
    this.box.firstElementChild!.append(this.arrow);
    this.mark = h('div', 'guide-mark hidden');
    this.mark.append(h('i', 'guide-chev'), h('i', 'guide-chev'));
    root.append(this.mark, this.box);
  }

  /** "Kes" with no stone in reach: one hint at a time, not stacked on repeated presses */
  noStoneWarning(toast: (t: string, kind?: string) => void): void {
    const now = performance.now();
    if (now - this.warnAt < 3000) return;
    this.warnAt = now;
    toast('Burada metin taşı yok. Oku takip et, kapıdan çık.', 'bad');
  }

  update(g: GuideInput): void {
    if (g.hidden) return this.hide();
    const mode: Mode = g.cost === null ? 'max' : g.cevher < g.cost ? 'stone' : 'smith';

    let target: THREE.Vector3 | null = null;
    if (mode === 'stone') {
      let bd = Infinity;
      for (const s of g.stones) {
        // prefer a stone that can be cut now; a cracked one only if none is ready
        const d = Math.hypot(s.pos.x - g.player.x, s.pos.z - g.player.z) + (s.ready ? 0 : 1000);
        if (d < bd) {
          bd = d;
          target = s.pos;
        }
      }
    } else if (mode === 'smith') target = g.smith;

    let text: string;
    let sub: string;
    let dist = 0;
    let next: { x: number; z: number } | null = null;
    if (target) {
      const r = route(g.player, target);
      dist = r.dist;
      next = r.next;
    }
    if (mode === 'max') {
      text = 'Kılıcın efsane!';
      sub = 'Bir oyuncuya dokun, düello at';
    } else if (mode === 'stone') {
      const need = (g.cost ?? 0) - g.cevher;
      text = g.nearStone ? 'Kes’e bas!' : 'Metin taşına git';
      sub = g.nearStone ? `${need} cevher daha lazım` : `${Math.round(dist)} m · ${need} cevher lazım`;
    } else {
      text = g.nearSmith ? 'Konuş’a bas, kılıcını bas!' : 'Demirciye git, artı bas';
      sub = g.nearSmith ? `${g.cevher} cevherin var` : `${Math.round(dist)} m · cevherin yetiyor`;
    }

    // screen-space direction from the player to the target (0deg = up)
    let angle: number | null = null;
    let markOn = false;
    let mx = 0;
    let my = 0;
    const arrived = (mode === 'stone' && g.nearStone) || (mode === 'smith' && g.nearSmith);
    if (target && next && !arrived) {
      const p = this.v.set(next.x, g.player.y + 1, next.z).project(g.camera);
      const behind = p.z > 1;
      const pp = this.pv.set(g.player.x, g.player.y + 1, g.player.z).project(g.camera);
      let dx = (p.x - pp.x) * g.W;
      let dy = -(p.y - pp.y) * g.H;
      if (behind) {
        dx = -dx;
        dy = -dy;
      }
      angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
      const t = this.v.set(target.x, target.y + 2.7, target.z).project(g.camera);
      if (t.z < 1 && Math.abs(t.x) < 0.92 && t.y < 0.85 && t.y > -0.9) {
        markOn = dist > 3;
        mx = Math.round((t.x * 0.5 + 0.5) * g.W);
        my = Math.round((-t.y * 0.5 + 0.5) * g.H);
      }
    }

    const L = this.last;
    if (L.hidden) {
      this.box.classList.remove('hidden');
      L.hidden = false;
    }
    if (L.text !== text) this.title.textContent = L.text = text;
    if (L.sub !== sub) this.sub.textContent = L.sub = sub;
    if (L.mode !== mode) {
      this.box.dataset.mode = this.mark.dataset.mode = L.mode = mode;
    }
    const a = angle ?? 999;
    if (Math.abs(a - L.angle) > 2) {
      L.angle = a;
      this.box.classList.toggle('here', angle === null);
      if (angle !== null) this.arrow.style.transform = `rotate(${angle.toFixed(0)}deg)`;
    }
    if (markOn !== L.markOn) {
      this.mark.classList.toggle('hidden', !markOn);
      L.markOn = markOn;
    }
    if (markOn && (Math.abs(mx - L.mx) > 1 || Math.abs(my - L.my) > 1)) {
      L.mx = mx;
      L.my = my;
      this.mark.style.transform = `translate(${mx}px, ${my}px)`;
    }
  }

  private hide(): void {
    if (this.last.hidden) return;
    this.last.hidden = true;
    this.last.markOn = false;
    this.box.classList.add('hidden');
    this.mark.classList.add('hidden');
  }
}

function h(tag: string, cls: string): HTMLElement {
  const el = document.createElement(tag);
  el.className = cls;
  return el;
}
