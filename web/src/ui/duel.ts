import type { Addr } from '../chain/types';
import { tierColor } from '../game/sword';
import { icon } from './icons';
import { h } from './ui';

// The versus strip: a short fighting-game style banner while a duel involving me is on chain.
// challenger | VS | opponent, my win chance, "zar atılıyor" dice, then winner/loser + the roll.
// Landscape: bottom centre between the joystick and Kes. Portrait: under the character plate.

export interface Fighter {
  addr: Addr;
  name: string;
  level: number;
  me: boolean;
}

export interface DuelEnd {
  duelId?: bigint;
  winner: Addr;
  roll: number;
  tx?: string;
  targetBlock?: bigint;
}

const lc = (a: string) => a.toLowerCase();
const weight = (lv: number) => (lv + 1) ** 2;

export class DuelStrip {
  private el: HTMLElement | null = null;
  private id: bigint | null = null;
  private a: Fighter | null = null;
  private b: Fighter | null = null;
  private target: bigint | null = null;
  private done = false;
  private hideTimer = 0;
  /** opens the verify modal for the finished duel */
  onVerify: ((q: { duelId: bigint; targetBlock: bigint; roll: number; need: number; a: Fighter; b: Fighter }) => void) | undefined;

  constructor(private root: HTMLElement) {}

  /** challenger pressed Düello: show the strip before the chain has even seen the tx */
  pending(a: Fighter, b: Fighter): void {
    this.open(null, a, b, null);
  }

  /** the duel is on chain (own receipt, poll or /ws); adopts a pending strip for the same pair */
  begin(duelId: bigint, a: Fighter, b: Fighter, targetBlock: bigint): void {
    if (this.el && !this.done && this.id === null && this.a && this.b && lc(this.a.addr) === lc(a.addr) && lc(this.b.addr) === lc(b.addr)) {
      this.id = duelId;
      this.target = targetBlock;
      return;
    }
    if (this.el && this.id === duelId) return;
    this.open(duelId, a, b, targetBlock);
  }

  /** the chain's result; ignored unless it is the duel on screen */
  end(r: DuelEnd): void {
    if (!this.el || this.done || !this.a || !this.b) return;
    if (r.duelId !== undefined && this.id !== null && r.duelId !== this.id) return;
    const w = lc(r.winner);
    if (w !== lc(this.a.addr) && w !== lc(this.b.addr)) return;
    if (r.duelId !== undefined) this.id = r.duelId;
    if (r.targetBlock !== undefined) this.target = r.targetBlock;
    this.done = true;
    const aWon = w === lc(this.a.addr);
    const meWon = (aWon && this.a.me) || (!aWon && this.b.me);
    const need = this.need();
    const el = this.el;
    el.classList.remove('rolling');
    el.classList.add('done', meWon ? 'won' : 'lost');
    el.querySelector('.vs-side.a')?.classList.add(aWon ? 'win' : 'lose');
    el.querySelector('.vs-side.b')?.classList.add(aWon ? 'lose' : 'win');
    const winner = aWon ? this.a : this.b;
    const status = el.querySelector('.vs-status')!;
    const verify = this.id !== null && this.target !== null ? h('button', { class: 'vs-verify' }, icon('check'), h('span', null, 'Doğrula')) : null;
    if (verify) {
      const q = { duelId: this.id!, targetBlock: this.target!, roll: r.roll, need, a: this.a, b: this.b };
      verify.onclick = (e) => {
        e.stopPropagation();
        window.clearTimeout(this.hideTimer);
        this.onVerify?.(q);
      };
    }
    status.replaceChildren(
      h('b', { class: 'vs-verdict' }, meWon ? 'Kazandın!' : `Kaybettin, ${winner.name} kazandı`),
      h('span', { class: 'vs-roll mono' }, `zar ${r.roll} · ${this.a.name} için < ${need}`),
      ...(verify ? [verify] : []),
    );
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.close(), 12000);
  }

  /** the challenge failed before reaching the chain */
  fail(text: string): void {
    if (!this.el || this.done) return;
    this.done = true;
    this.el.classList.remove('rolling');
    this.el.querySelector('.vs-status')?.replaceChildren(h('span', { class: 'vs-err' }, text));
    window.clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => this.close(), 4000);
  }

  close(): void {
    window.clearTimeout(this.hideTimer);
    const el = this.el;
    this.el = null;
    this.root.classList.remove('duel-on');
    if (!el) return;
    el.classList.add('out');
    window.setTimeout(() => el.remove(), 260);
  }

  /** the challenger (a) wins when roll < need */
  private need(): number {
    const wa = weight(this.a!.level);
    const wb = weight(this.b!.level);
    return Math.floor((wa * 10000) / (wa + wb));
  }

  private open(duelId: bigint | null, a: Fighter, b: Fighter, targetBlock: bigint | null): void {
    if (this.el) {
      const old = this.el;
      old.remove();
    }
    window.clearTimeout(this.hideTimer);
    this.id = duelId;
    this.a = a;
    this.b = b;
    this.target = targetBlock;
    this.done = false;
    const mine = a.me ? a : b.me ? b : null;
    const other = mine === a ? b : a;
    const myChance = mine ? Math.round((weight(mine.level) * 100) / (weight(mine.level) + weight(other.level))) : null;

    const side = (f: Fighter, cls: string) => {
      const lv = h('b', { class: 'vs-lv' }, `+${f.level}`);
      lv.style.color = tierColor(f.level).css;
      return h('div', { class: `vs-side ${cls}${f.me ? ' me' : ''}` }, icon('sword', 'vs-sword'), lv, h('span', { class: 'vs-name' }, f.me ? `${f.name} (sen)` : f.name));
    };
    const head = b.me && !a.me ? `${a.name} sana meydan okudu!` : 'Düello';
    const meter = h('i');
    if (myChance !== null) meter.style.width = `${myChance}%`;
    const close = h('button', { class: 'vs-close', 'aria-label': 'Kapat' }, icon('close'));
    close.onclick = (e) => {
      e.stopPropagation();
      this.close();
    };
    this.el = h(
      'div',
      { class: 'vs-strip rolling' },
      h('div', { class: 'vs-head' }, icon('duel', 'vs-ico'), h('span', null, head), close),
      h('div', { class: 'vs-row' }, side(a, 'a'), h('b', { class: 'vs-x' }, 'VS'), side(b, 'b')),
      myChance !== null ? h('div', { class: 'vs-odds' }, h('span', null, `Kazanma şansın %${myChance}`), h('div', { class: 'vs-meter' }, meter)) : null,
      h('div', { class: 'vs-status' }, h('span', { class: 'vs-dice' }, h('i'), h('i'), h('i')), h('span', null, 'Zar zincirde atılıyor…')),
    );
    this.root.append(this.el);
    this.root.classList.add('duel-on');
    // a stuck duel (tx never confirmed) must not stay on screen forever
    this.hideTimer = window.setTimeout(() => this.fail('Zincir yanıt vermedi.'), 30000);
  }
}
