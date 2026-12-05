import type { Addr, Chain, GameEvent, GmKind, PlayerView, UpgradeResult } from '../chain/types';
import { RULES } from '../chain/types';
import { tierColor } from '../game/sword';
import { fsSupported, isFullscreen, onFullscreenChange, toggleFullscreen } from './fullscreen';
import { icon, type IconName } from './icons';
import { applySkin } from './skin';
import { Guide, type GuideInput } from './guide';
import { verifyBox, verifySteps, type VerifySpec } from './proof';
import { DuelStrip, type DuelEnd, type Fighter } from './duel';
import { sfx } from '../game/sfx';

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------

type Child = Node | string | null | undefined | false;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) k === 'class' ? (el.className = v) : el.setAttribute(k, v);
  for (const c of children) if (c) el.append(c);
  return el;
}

function kids(el: HTMLElement, ...children: Child[]): void {
  el.replaceChildren(...children.filter((c): c is Node | string => !!c));
}

const VOWELS = 'aeıioöuüAEIİOÖUÜ';
function lastVowel(name: string): string {
  for (let i = name.length - 1; i >= 0; i--) if (VOWELS.includes(name[i])) return name[i].toLocaleLowerCase('tr');
  return 'e';
}
function harmony(name: string): string {
  const v = lastVowel(name);
  if (v === 'a' || v === 'ı') return 'ı';
  if (v === 'e' || v === 'i') return 'i';
  if (v === 'o' || v === 'u') return 'u';
  return 'ü';
}
const endsWithVowel = (name: string) => VOWELS.includes(name[name.length - 1] ?? '');
/** Ahmet'in, Zeynep'in, Ali'nin, Ayşe'nin */
export const genitive = (name: string) => `${name}'${endsWithVowel(name) ? 'n' : ''}${harmony(name)}n`;
/** Ali'yi, Mert'i, Burak'ı */
export const accusative = (name: string) => `${name}'${endsWithVowel(name) ? 'y' : ''}${harmony(name)}`;

export const fmtBlock = (b: bigint) => b.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
export const pct = (bps: number) => `%${(bps / 100).toFixed(bps % 100 ? 1 : 0)}`;
const errText = (e: unknown) => (e as { message?: string })?.message ?? String(e);
const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const lower = (a: string | undefined | null) => (a ?? '').toLowerCase();
/** metres: a duel can only be started this close to the opponent */
export const DUEL_RANGE = 4;

export function proofLine(r: { block: bigint; roll: number; odds: number }): string {
  return `Blok ${fmtBlock(r.block)} · zar ${r.roll} / gereken < ${r.odds}`;
}

export function eventText(e: GameEvent): { text: string; kind: string } | null {
  switch (e.type) {
    case 'registered':
      return { text: `${e.name} köye katıldı`, kind: 'info' };
    case 'upgrade':
      if (e.success) return { text: `${e.name} +${e.to} bastı!`, kind: e.to >= 7 ? 'epic' : 'good' };
      if (e.to === 0 && e.from >= RULES.burnFromLevel) return { text: `${genitive(e.name)} kılıcı yandı!`, kind: 'bad' };
      return { text: `${e.name} +${e.from + 1} basamadı`, kind: 'info' };
    case 'duel':
      return { text: `${e.winnerName} düelloda ${accusative(e.loserName)} yendi`, kind: 'duel' };
    case 'trade':
      return { text: `${e.aName} ile ${e.bName} kılıç takas etti`, kind: 'info' };
    case 'offer':
      return { text: `${e.fromName}, ${e.toName} ile takas istiyor`, kind: 'info' };
    default:
      return null; // 'mined' would only spam the ticker
  }
}

/** sword icon in an item slot, tinted with the tier colour, "+N" engraved in the corner */
function swordSlot(level: number | null, cls = ''): HTMLElement {
  const slot = h('div', { class: `slot ${cls}`.trim() }, icon('sword', 'slot-ico'), h('b', { class: 'slot-lv' }, level === null ? '?' : `+${level}`));
  if (level !== null) {
    slot.style.setProperty('--tier', tierColor(level).css);
    slot.dataset.lv = String(level);
  }
  return slot;
}

/** the proof stub: each part stays on one line, parts wrap as units */
function proofBox(...parts: string[]): HTMLElement {
  const el = h('div', { class: 'proof' }, h('span', { class: 'proof-k' }, 'Kanıt'));
  parts.forEach((p, i) => el.append(...(i ? [h('span', { class: 'proof-sep' }, '·')] : []), h('span', { class: 'proof-p' }, p)));
  return el;
}

function btn(cls: string, label: string, ico?: IconName): HTMLButtonElement {
  return h('button', { class: cls }, ico ? icon(ico) : null, h('span', null, label));
}

/**
 * The dice bar: 0..9999, the part left of `need` wins. A needle sweeps while the chain
 * rolls, then is slammed onto the real roll. Shared by the forge and the duel.
 */
class RollBar {
  readonly el: HTMLElement;
  private rail: HTMLElement;
  private tag: HTMLElement;
  private ok: HTMLElement;
  private needLbl: HTMLElement;

  constructor(need: number, okLabel: string) {
    this.ok = h('div', { class: 'roll-ok' }, h('span', null, okLabel));
    this.tag = h('b', { class: 'roll-tag' });
    this.rail = h('div', { class: 'roll-rail' }, h('i', { class: 'roll-needle' }), this.tag);
    this.needLbl = h('span', { class: 'roll-need' });
    this.el = h(
      'div',
      { class: 'roll' },
      h('div', { class: 'roll-top' }, h('span', null, 'Zar 0 – 9999'), this.needLbl),
      h('div', { class: 'roll-bar' }, this.ok, h('div', { class: 'roll-bad' }), this.rail),
    );
    this.setNeed(need);
  }

  setNeed(need: number): void {
    this.ok.style.width = `${Math.max(0, Math.min(100, need / 100))}%`;
    this.needLbl.textContent = `tutar: zar < ${need}`;
    this.el.classList.toggle('full', need >= 10000);
  }

  /** ratchet clicks while the needle sweeps; slowing clicks while it settles */
  private ticker = 0;
  private settle: number[] = [];
  private stopTicks(): void {
    window.clearInterval(this.ticker);
    this.settle.forEach((t) => window.clearTimeout(t));
    this.settle = [];
  }

  reset(): void {
    this.stopTicks();
    this.el.classList.remove('rolling', 'landed', 'won', 'lost');
    this.rail.style.transition = '';
    this.rail.style.transform = '';
    this.tag.textContent = '';
  }

  spin(): void {
    this.reset();
    this.el.classList.add('rolling');
    this.ticker = window.setInterval(() => {
      if (this.el.isConnected) sfx.play('tick', 0.7);
      else this.stopTicks();
    }, 90);
  }

  /** stop the sweep where it is and slide to `roll`; resolves on impact */
  async land(roll: number, won: boolean, ms = 760): Promise<void> {
    const w = this.rail.getBoundingClientRect().width || 1;
    const m = new DOMMatrixReadOnly(getComputedStyle(this.rail).transform === 'none' ? undefined : getComputedStyle(this.rail).transform);
    this.el.classList.remove('rolling');
    this.stopTicks();
    // decelerating ratchet, matching the ease-out slide (success/fail sounds come from the game)
    for (const f of [0, 0.12, 0.27, 0.45, 0.68]) this.settle.push(window.setTimeout(() => sfx.play('tick', 0.7 - f * 0.5), f * ms));
    this.rail.style.transition = 'none';
    this.rail.style.transform = `translateX(${(m.m41 / w) * 100}%)`;
    void this.rail.offsetWidth;
    this.rail.style.transition = `transform ${ms}ms cubic-bezier(.12,.75,.25,1)`;
    this.rail.style.transform = `translateX(${roll / 100}%)`;
    await wait(ms);
    this.tag.textContent = String(roll);
    this.el.classList.add('landed', won ? 'won' : 'lost');
  }
}

// ---------------------------------------------------------------------------

export interface ForgeHooks {
  /** runs the chain call + the 3D hammer animation, resolves when both are done */
  upgrade(): Promise<UpgradeResult>;
  /** called once the result is on screen (success flash / burn fx are triggered by the game) */
  closed(): void;
}

export class UI {
  readonly root: HTMLElement;
  readonly joyZone: HTMLElement;
  onAttack: (() => void) | undefined;
  onTalk: (() => void) | undefined;

  private hudName!: HTMLElement;
  private hudLevel!: HTMLElement;
  private hudPips!: HTMLElement;
  private hudCevher!: HTMLElement;
  private ticker!: HTMLElement;
  private tickerQueue: Array<{ text: string; kind: string; ev: GameEvent }> = [];
  private tickerBusy = false;
  private btnAttack!: HTMLButtonElement;
  private btnTalk!: HTMLButtonElement;
  private floaters!: HTMLElement;
  private toasts!: HTMLElement;
  private flashEl!: HTMLElement;
  private loading: HTMLElement | null = null;
  private modal: HTMLElement | null = null;
  private modalClose: (() => void) | null = null;
  private me: PlayerView | null = null;
  private fsButtons: HTMLButtonElement[] = [];
  /** set while the forge is open: animates the roll bar onto the chain's roll */
  private forgeReveal: ((r: UpgradeResult) => Promise<void>) | null = null;
  private guide!: Guide;
  private duelStrip!: DuelStrip;

  constructor(
    private chain: Chain,
    private mock: boolean,
  ) {
    applySkin();
    this.root = document.getElementById('ui')!;
    this.joyZone = h('div', { class: 'joy-zone' }, h('div', { class: 'joy-hint' }, h('i'), h('i'), h('i'), h('i')));
    this.root.append(this.joyZone);
    this.buildHud();
    onFullscreenChange((on) => this.syncFs(on));
  }

  get modalOpen(): boolean {
    return !!this.modal;
  }

  // ---- fullscreen -----------------------------------------------------------

  private fsButton(cls: string, withLabel: boolean): HTMLButtonElement | null {
    if (!fsSupported()) return null;
    const b = h('button', { class: cls, 'aria-label': 'Tam ekran' });
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      void toggleFullscreen();
    });
    b.dataset.label = withLabel ? '1' : '';
    this.fsButtons.push(b);
    this.paintFs(b, isFullscreen());
    return b;
  }

  private paintFs(b: HTMLButtonElement, on: boolean): void {
    const label = b.dataset.label ? (on ? 'Tam ekrandan çık' : 'Tam ekran oyna') : on ? 'Küçült' : 'Tam ekran';
    kids(b, icon(on ? 'fsOff' : 'fsOn'), h('span', null, label));
    b.classList.toggle('on', on);
  }

  private syncFs(on: boolean): void {
    this.fsButtons = this.fsButtons.filter((b) => b.isConnected);
    for (const b of this.fsButtons) this.paintFs(b, on);
  }

  // ---- HUD ----------------------------------------------------------------

  private buildHud(): void {
    this.hudName = h('span', { class: 'hud-name' }, '—');
    this.hudLevel = h('b', { class: 'hud-lv' }, '+0');
    this.hudPips = h('div', { class: 'hud-pips', 'aria-label': 'Kılıç seviyesi' });
    for (let i = 1; i <= RULES.maxLevel; i++) this.hudPips.append(h('i', i >= RULES.burnFromLevel + 1 ? { class: 'risk' } : null));
    this.hudCevher = h('b', { class: 'hud-cevher' }, '0');
    const hud = h(
      'div',
      { class: 'hud hidden', id: 'hud' },
      // portrait medallion overlapping a riveted status plate
      h('div', { class: 'hud-crest' }, icon('sword', 'crest-ico'), this.hudLevel),
      h(
        'div',
        { class: 'hud-info plate' },
        h('div', { class: 'hud-row' }, this.hudName, this.mock ? h('span', { class: 'badge' }, 'DEMO') : null),
        this.hudPips,
        h('div', { class: 'hud-row hud-purse' }, icon('gem', 'gem-ico'), this.hudCevher, h('span', { class: 'muted' }, 'cevher')),
      ),
    );
    this.ticker = h('div', { class: 'ticker' });

    const rank = btn('menu-btn', 'Sıralama', 'rank');
    rank.onclick = () => void this.openLeaderboard();
    const mute = h('button', { class: 'menu-btn', 'aria-label': 'Ses' });
    const paintMute = (m: boolean) => {
      kids(mute, icon(m ? 'soundOff' : 'soundOn'), h('span', null, m ? 'Sessiz' : 'Ses'));
      mute.classList.toggle('off', m);
      mute.setAttribute('aria-pressed', String(m));
    };
    mute.onclick = (e) => {
      e.stopPropagation();
      sfx.toggle();
    };
    sfx.onMuteChange(paintMute);
    paintMute(sfx.muted);
    const menu = h('div', { class: 'hud-menu hidden', id: 'hud-menu' }, rank, mute, this.fsButton('menu-btn', false));

    // one click sound for every button in windows, forms and the menu
    this.root.addEventListener('click', (e) => {
      const b = (e.target as Element | null)?.closest?.('button');
      if (b && !b.disabled && b.closest('.panel, .gm, .name-form, .hud-menu')) sfx.play('click', 0.8);
    });

    this.btnAttack = h('button', { class: 'btn-attack hidden', id: 'btn-attack', 'aria-label': 'Kes' }, h('span', { class: 'atk-face' }, icon('sword', 'atk-ico'), h('b', null, 'Kes')));
    this.btnTalk = h('button', { class: 'btn-talk hidden', id: 'btn-talk' }, icon('anvil'), h('span', null, 'Konuş'));
    const press = (b: HTMLElement, fn: () => void) =>
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    press(this.btnAttack, () => this.onAttack?.());
    press(this.btnTalk, () => this.onTalk?.());

    this.floaters = h('div', { class: 'floaters' });
    this.toasts = h('div', { class: 'toasts' });
    this.flashEl = h('div', { class: 'flash' });
    this.root.append(hud, this.ticker, menu, this.btnAttack, this.btnTalk, this.floaters, this.toasts, this.flashEl);
    this.guide = new Guide(this.root);
    this.duelStrip = new DuelStrip(this.root);
    this.duelStrip.onVerify = (q) =>
      this.openVerify(`${q.a.name} ⚔ ${q.b.name}`, {
        run: () => this.chain.verifyDuel({ duelId: q.duelId, targetBlock: q.targetBlock, roll: q.roll }),
        formula: `keccak(özet, düello #${q.duelId}, "duello") mod 10000`,
        rule: { need: q.need, yes: `${q.a.name} kazanır`, no: `${q.b.name} kazanır`, who: q.a.name },
        mock: this.mock,
      });
  }

  showGameHud(): void {
    for (const id of ['hud', 'hud-menu', 'btn-attack']) document.getElementById(id)?.classList.remove('hidden');
  }

  setMe(p: PlayerView): void {
    this.me = p;
    this.hudName.textContent = p.name;
    this.hudLevel.textContent = `+${p.level}`;
    const tier = tierColor(p.level).css;
    this.root.style.setProperty('--my-tier', tier);
    this.hudPips.querySelectorAll('i').forEach((pip, i) => pip.classList.toggle('on', i < p.level));
    if (this.hudCevher.textContent !== String(p.cevher)) {
      this.hudCevher.textContent = String(p.cevher);
      this.hudCevher.classList.remove('bump');
      void this.hudCevher.offsetWidth;
      this.hudCevher.classList.add('bump');
    }
  }

  setTalkVisible(v: boolean): void {
    this.btnTalk.classList.toggle('hidden', !v);
  }

  /** cooldown: 0 = ready, 1 = just used */
  setAttack(nearStone: boolean, cooldown: number, busy: boolean): void {
    this.btnAttack.classList.toggle('glow', nearStone && cooldown <= 0 && !busy);
    this.btnAttack.classList.toggle('dim', !nearStone && !busy);
    this.btnAttack.classList.toggle('busy', busy);
    this.btnAttack.style.setProperty('--cd', String(Math.max(0, Math.min(1, cooldown))));
  }

  // ---- quest guide ----------------------------------------------------------

  /** per frame: quest line + compass arrow + on-screen target marker */
  setGuide(g: GuideInput): void {
    this.guide.update(g);
  }

  /** Kes pressed with no metin stone in reach */
  noStoneHere(): void {
    this.guide.noStoneWarning((t, k) => this.toast(t, k));
  }

  // ---- duel strip + proofs ---------------------------------------------------

  /** a duel involving me is on chain (both the challenger and the challenged see it) */
  duelBegin(duelId: bigint, a: Fighter, b: Fighter, targetBlock: bigint): void {
    this.duelStrip.begin(duelId, a, b, targetBlock);
  }

  /** the chain's duel result ('duel' GameEvent) */
  duelEnd(r: DuelEnd): void {
    this.duelStrip.end(r);
  }

  /** a modal with the verification steps, started right away */
  private openVerify(title: string, spec: VerifySpec): void {
    this.openModal('verify', h('span', { class: 'title-ico' }, icon('check'), 'Kanıt'), h('div', { class: 'verify-body' }, h('div', { class: 'verify-title' }, title), verifySteps(spec)));
  }

  /** ticker events that carry their dice block can be re-checked by anyone */
  private eventSpec(e: GameEvent): VerifySpec | null {
    if (e.type === 'upgrade' && e.targetBlock !== undefined) {
      const tb = e.targetBlock;
      return {
        run: () => this.chain.verifyUpgrade({ player: e.player, targetBlock: tb, roll: e.roll, odds: e.odds }),
        formula: `keccak(özet, ${e.name} adresi, "basma") mod 10000`,
        rule: { need: e.odds, yes: 'tuttu', no: 'tutmadı' },
        mock: this.mock,
      };
    }
    if (e.type === 'duel' && e.duelId !== undefined && e.targetBlock !== undefined) {
      const id = e.duelId;
      const tb = e.targetBlock;
      return {
        run: () => this.chain.verifyDuel({ duelId: id, targetBlock: tb, roll: e.roll }),
        formula: `keccak(özet, düello #${id}, "duello") mod 10000`,
        mock: this.mock,
      };
    }
    return null;
  }

  // ---- ticker ---------------------------------------------------------------

  pushEvent(e: GameEvent): void {
    const t = eventText(e);
    if (!t) return;
    if (this.tickerQueue.length > 5) this.tickerQueue.shift();
    this.tickerQueue.push({ ...t, ev: e });
    if (!this.tickerBusy) this.nextTicker();
  }

  private nextTicker(): void {
    const item = this.tickerQueue.shift();
    if (!item) {
      this.tickerBusy = false;
      return;
    }
    this.tickerBusy = true;
    const spec = this.eventSpec(item.ev);
    const el = h('div', { class: `ticker-item ${item.kind}${spec ? ' tap' : ''}` }, h('span', { class: 'ticker-tag' }, 'Duyuru'), h('span', { class: 'ticker-text' }, item.text), spec ? h('span', { class: 'ticker-proof' }, icon('check'), 'doğrula') : null);
    if (spec) el.addEventListener('pointerdown', (ev) => {
      ev.stopPropagation();
      if (!this.modal) this.openVerify(item.text, spec);
    });
    this.ticker.replaceChildren(el);
    const hold = this.tickerQueue.length > 2 ? 1500 : spec ? 4200 : 2600;
    window.setTimeout(() => {
      el.classList.add('out');
      window.setTimeout(() => this.nextTicker(), 260);
    }, hold);
  }

  // ---- floating feedback ----------------------------------------------------

  floatText(x: number, y: number, text: string, cls = ''): void {
    const el = h('div', { class: `floater ${cls}` }, text);
    el.style.left = `${x}px`;
    el.style.top = `${y}px`;
    this.floaters.append(el);
    window.setTimeout(() => el.remove(), 1500);
  }

  toast(text: string, kind = ''): void {
    const el = h('div', { class: `toast ${kind}` }, h('span', { class: 'toast-mark' }), h('span', null, text));
    this.toasts.append(el);
    while (this.toasts.childElementCount > 3) this.toasts.firstElementChild?.remove();
    window.setTimeout(() => el.classList.add('out'), 2800);
    window.setTimeout(() => el.remove(), 3200);
  }

  flash(color: string): void {
    this.flashEl.style.background = color;
    this.flashEl.classList.remove('go');
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('go');
  }

  // ---- loading + name -------------------------------------------------------

  private brand(): HTMLElement {
    return h('div', { class: 'brand' }, h('div', { class: 'brand-emblem' }, icon('anvil', 'emblem-anvil'), icon('hammer', 'emblem-hammer')), h('div', { class: 'logo logo-long' }, h('span', { class: 'logo-small' }, 'The Trustless'), 'Blacksmith'), h('div', { class: 'logo-rule' }, h('span', null, 'oranlar kontratta')));
  }

  showLoading(text: string): void {
    if (!this.loading) {
      this.loading = h('div', { class: 'loading screen' }, this.brand(), h('div', { class: 'loading-bar' }, h('i')), h('div', { class: 'loading-text' }));
      this.root.append(this.loading);
    }
    this.loading.querySelector('.loading-text')!.textContent = text;
  }

  hideLoading(): void {
    this.loading?.remove();
    this.loading = null;
  }

  askName(register: (name: string) => Promise<void>): Promise<string> {
    return new Promise((resolve) => {
      const input = h('input', { class: 'name-input', type: 'text', maxlength: '12', placeholder: 'Karakter adın', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'go' });
      const go = h('button', { class: 'btn-main' }, h('span', null, 'Köye gir'));
      const err = h('div', { class: 'form-error' });
      const card = h(
        'div',
        { class: 'name-card' },
        this.brand(),
        h('p', { class: 'name-sub' }, 'Eski MMO’larda GM’e güvenmek zorundaydın. Burada kurallar Monad’daki kontratta: oranlar sabit, zar zincirde.'),
        // the form sits in the same ornamented frame as the game's windows
        h('div', { class: 'name-form' }, h('label', { class: 'name-label' }, 'Karakterinin adı'), input, go, err, this.fsButton('btn-ghost fs-wide', true)),
        h('div', { class: 'fine' }, 'Cüzdan kurmana gerek yok — tarayıcında geçici bir anahtar oluşturulur.'),
      );
      const wrap = h('div', { class: 'name-screen screen' }, card);
      this.root.append(wrap);
      window.setTimeout(() => input.focus(), 50);
      const submit = async () => {
        const name = input.value.trim();
        if (name.length < 2) {
          err.textContent = 'En az 2 harf yaz.';
          return;
        }
        go.disabled = true;
        kids(go, h('span', null, 'Zincire yazılıyor…'));
        err.textContent = '';
        try {
          await register(name);
          wrap.remove();
          resolve(name);
        } catch (e) {
          err.textContent = errText(e);
          go.disabled = false;
          kids(go, h('span', null, 'Köye gir'));
        }
      };
      go.onclick = () => void submit();
      input.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') void submit();
      };
    });
  }

  // ---- modal plumbing -------------------------------------------------------

  closeModal(): void {
    if (!this.modal) return;
    this.modal.remove();
    this.modal = null;
    this.forgeReveal = null;
    this.root.classList.remove('dialog');
    const cb = this.modalClose;
    this.modalClose = null;
    cb?.();
  }

  private openModal(cls: string, title: string | Node, body: HTMLElement, onClose?: () => void, dismissable = true): HTMLElement {
    this.closeModal();
    const close = h('button', { class: 'modal-x', 'aria-label': 'Kapat' }, icon('close'));
    close.onclick = () => this.closeModal();
    // ornamented frame (9-slice border) > title plaque riding the top rail + scrolling content
    const panel = h('div', { class: `panel ${cls}` }, h('div', { class: 'panel-head' }, h('div', { class: 'panel-title' }, title), close), h('div', { class: 'panel-scroll' }, body));
    const wrap = h('div', { class: `modal ${cls}-wrap` }, panel);
    if (dismissable)
      wrap.addEventListener('pointerdown', (e) => {
        if (e.target === wrap) this.closeModal();
      });
    this.root.append(wrap);
    this.root.classList.add('dialog');
    this.modal = wrap;
    this.modalClose = onClose ?? null;
    return panel;
  }

  private txLink(tx: string | undefined): HTMLElement | null {
    if (!tx) return null;
    const a = h('a', { class: 'tx-link', href: this.chain.explorerTx(tx), target: '_blank', rel: 'noopener' }, icon('chain'), 'İşlemi explorer’da gör');
    return h('div', { class: 'tx-row' }, a, this.mock ? h('span', { class: 'muted' }, ' (simülasyon)') : null);
  }

  // ---- forge ---------------------------------------------------------------

  /** called by the game when the chain has rolled: slams the needle before the 3D result fx */
  async revealRoll(r: UpgradeResult): Promise<void> {
    if (this.forgeReveal) await this.forgeReveal(r);
  }

  openForge(me: PlayerView, odds: number[], costs: number[], hooks: ForgeHooks): void {
    let current = me;
    let busy = false;
    let last: UpgradeResult | null = null;

    // persistent pieces (the roll bar must survive re-renders while it animates)
    const roll = new RollBar(odds[me.level] ?? 0, 'tutar');
    const slots = h('div', { class: 'forge-slots' });
    const facts = h('div', { class: 'forge-facts' });
    const resultBox = h('div', { class: 'forge-result-box' });
    const go = h('button', { class: 'btn-forge' });
    const hint = h('div', { class: 'hint' });
    const grid = h('div', { class: 'odds-grid' });

    this.forgeReveal = async (r) => {
      await roll.land(r.roll, r.success);
    };

    const render = () => {
      const lvl = current.level;
      const max = lvl >= RULES.maxLevel;
      const chance = odds[lvl] ?? 0;
      const cost = costs[lvl] ?? 0;
      const burns = lvl >= RULES.burnFromLevel;
      const can = !max && current.cevher >= cost;

      kids(
        slots,
        swordSlot(lvl, 'from'),
        h('div', { class: 'forge-odds' }, h('small', null, 'başarı şansı'), h('b', { class: 'chance' }, max ? '—' : pct(chance)), h('i', { class: 'forge-arrow' })),
        max ? h('div', { class: 'slot to max' }, h('b', null, 'MAX')) : swordSlot(lvl + 1, 'to'),
      );

      kids(
        facts,
        h('div', { class: `fact${can || max ? '' : ' lack'}` }, icon('gem', 'gem-ico'), h('span', null, max ? 'Bedel yok' : `Bedel ${cost} cevher`), h('small', null, `sende ${current.cevher}`)),
        h(
          'div',
          { class: `fact risk${burns && !max ? ' burns' : ''}` },
          icon(burns && !max ? 'flame' : 'anvil'),
          h('span', null, max ? 'Daha ötesi yok' : burns ? 'Tutmazsa kılıç YANAR, +0’a döner' : `Tutmazsa kılıç +${lvl}’de kalır`),
        ),
      );

      // after a roll the bar keeps showing that roll's rule until the next press
      if (!busy && !last) roll.setNeed(max ? 0 : chance);

      if (last) {
        const r = last;
        const burned = !r.success && r.to === 0 && r.from >= RULES.burnFromLevel;
        const kind = r.success ? 'ok' : burned ? 'burn' : 'fail';
        kids(
          resultBox,
          h(
            'div',
            { class: `forge-result ${kind}` },
            h('div', { class: 'forge-stamp' }, r.success ? `+${r.to} oldu!` : burned ? 'Yandı!' : 'Tutmadı!'),
            h('div', { class: 'forge-result-sub' }, r.success ? 'Demirci gülümsüyor: “Eline sağlık.”' : burned ? 'Kılıcın kül oldu, +0’a döndü.' : `Kılıç +${r.to}’de kaldı, cevher gitti.`),
            proofBox(`Blok ${fmtBlock(r.block)}`, `zar ${r.roll} / gereken < ${r.odds}`),
            verifyBox({
              run: () => this.chain.verifyUpgrade({ player: this.chain.me(), targetBlock: r.block, roll: r.roll, odds: r.odds }),
              formula: 'keccak(özet, adresin, "basma") mod 10000',
              rule: { need: r.odds, yes: 'tuttu', no: 'tutmadı' },
              mock: this.mock,
            }),
            this.txLink(r.tx),
          ),
        );
      } else resultBox.replaceChildren();

      kids(go, h('span', null, busy ? 'Dövülüyor…' : max ? 'Efsane kılıç!' : last ? 'Tekrar bas!' : 'Bas!'));
      go.disabled = !can || busy;
      go.classList.toggle('working', busy);
      hint.textContent = !can && !max && !busy ? 'Cevher yetmiyor — metin taşı kes.' : '';

      renderGrid();
    };

    // "yazılı oran - gerçekleşen oran": counted by the game server from the chain's UpgradeResult events.
    // No data (demo, old server, no presses yet at that level) -> the cell shows nothing extra.
    let real: RealOdds | null = null;
    const renderGrid = () => {
      const lvl = current.level;
      grid.replaceChildren();
      for (let i = 0; i < odds.length; i++) {
        const burnCell = i >= RULES.burnFromLevel;
        const r = real?.[i];
        grid.append(
          h(
            'div',
            { class: `odds-cell${i === lvl ? ' cur' : ''}${burnCell ? ' burn' : ''}` },
            h('b', null, `+${i + 1}`),
            h('span', { class: 'odds-pct' }, pct(odds[i])),
            h('small', null, `${costs[i]}`, icon('gem', 'gem-ico')),
            r && r.tries > 0 && r.actual !== null ? h('span', { class: 'odds-real', title: `yazılı ${pct(odds[i])} · gerçekleşen ${pct(r.actual)}, ${r.tries} deneme` }, h('em', null, pct(r.actual)), `${r.tries} den.`) : null,
            burnCell ? icon('flame', 'cell-flame') : null,
          ),
        );
      }
      realFoot.classList.toggle('hidden', !real || !real.some((x) => x.tries > 0));
    };
    const realFoot = h('div', { class: 'ferman-real hidden' }, 'Alt satır: zincirde gerçekleşen oran ve deneme sayısı');
    void fetchRealOdds().then((r) => {
      if (!r || !grid.isConnected) return;
      real = r;
      renderGrid();
    });

    go.onclick = async () => {
      if (busy) return;
      busy = true;
      last = null;
      roll.setNeed(odds[current.level] ?? 0);
      roll.spin();
      render();
      try {
        last = await hooks.upgrade();
        const fresh = await this.chain.getPlayer(this.chain.me());
        if (fresh) current = fresh;
        else current = { ...current, level: last.to };
      } catch (e) {
        roll.reset();
        this.toast(errText(e), 'bad');
      }
      busy = false;
      render();
      if (last) {
        const panel = resultBox.closest('.panel');
        panel?.classList.remove('shake', 'glow-ok');
        void (panel as HTMLElement | null)?.offsetWidth;
        const burned = !last.success && last.to === 0 && last.from >= RULES.burnFromLevel;
        panel?.classList.add(last.success ? 'glow-ok' : burned ? 'shake' : 'nudge');
        // scroll vertically only: the roll rail overhangs sideways, scrollIntoView would pan the panel
        const sc = resultBox.closest('.panel-scroll');
        if (sc) {
          const d = resultBox.getBoundingClientRect();
          const v = sc.getBoundingClientRect();
          const dy = d.bottom > v.bottom ? Math.min(d.bottom - v.bottom + 8, d.top - v.top - 8) : d.top < v.top ? d.top - v.top - 8 : 0;
          if (dy) sc.scrollBy({ top: dy, behavior: 'smooth' });
        }
      }
    };

    render();
    const body = h(
      'div',
      { class: 'forge-body' },
      // portrait: one column (wrappers are display:contents); landscape: controls | result + odds
      h('div', { class: 'forge-main' }, h('div', { class: 'forge-quote' }, '“Örse koy evlat. Zarı ben atmam, zincir atar.”'), slots, facts, roll.el, go, hint),
      h(
        'div',
        { class: 'forge-side' },
        resultBox,
        h(
        'div',
        { class: 'ferman' },
        h('div', { class: 'ferman-title' }, 'Oranlar kontratta yazılı, kimse değiştiremez'),
        grid,
        realFoot,
        h('div', { class: 'ferman-foot' }, icon('flame', 'leg-flame'), 'kırmızı: tutmazsa kılıç yanar (+0)'),
        h('div', { class: 'ferman-seal', 'aria-hidden': 'true' }, icon('seal', 'seal-ico'), icon('anvil', 'seal-mark')),
        ),
      ),
    );
    this.openModal('forge', h('span', { class: 'title-ico' }, icon('anvil'), 'Demirci'), body, () => hooks.closed(), false);
  }

  // ---- player card ----------------------------------------------------------

  /** `distance`: metres to that player right now; a duel only starts next to them */
  openPlayerCard(p: PlayerView, afterAction: () => void, distance?: () => number): void {
    const me = this.me;
    const out = h('div', { class: 'card-out' });

    const duel = btn('btn-main', 'Düello', 'duel');
    const trade = btn('btn-plate', 'Takas teklif et', 'trade');
    const accept = btn('btn-main', 'Takası kabul et', 'check');
    const cancel = h('button', { class: 'btn-link' }, 'Teklifimi geri çek');
    const setBusy = (b: boolean) => [duel, trade, accept, cancel].forEach((x) => (x.disabled = b));

    // open trade offers, read from the chain: theirs to me, and mine to them.
    // tradeTo / tradeCevher may be missing on older chain builds: read defensively.
    const offers = h('div', { class: 'card-offers' });
    let them = p;
    let mine = me;
    const renderOffers = () => {
      const meKey = lower(this.chain.me());
      const theirTo = lower((them as Partial<PlayerView>).tradeTo);
      const myTo = lower((mine as Partial<PlayerView> | null)?.tradeTo);
      const incoming = !!theirTo && theirTo === meKey;
      const outgoing = !!myTo && myTo === lower(them.addr);
      const extra = Number((them as Partial<PlayerView>).tradeCevher ?? 0);
      const myExtra = Number((mine as Partial<PlayerView> | null)?.tradeCevher ?? 0);
      kids(
        offers,
        incoming
          ? h(
              'div',
              { class: 'offer-in' },
              h('div', { class: 'offer-head' }, icon('trade'), h('b', null, `${them.name} sana kılıç takası teklif ediyor`)),
              h('div', { class: 'offer-swap' }, swordSlot(them.level, 'mini'), h('span', { class: 'offer-arrows' }, '⇄'), swordSlot(mine?.level ?? 0, 'mini'), extra ? h('span', { class: 'offer-plus' }, '+', h('b', null, String(extra)), icon('gem', 'gem-ico')) : null),
              h('div', { class: 'small' }, `Onun +${them.level} kılıcı sana, senin +${mine?.level ?? 0} kılıcın ona${extra ? `; üstüne ${extra} cevher veriyor` : ''}. Tek işlemde olur, dolandırılamazsın.`),
              accept,
            )
          : null,
        outgoing ? h('div', { class: 'offer-out' }, h('span', { class: 'muted small' }, `Açık teklifin: kılıçlar${myExtra ? ` + ${myExtra} cevher` : ''}`), cancel) : null,
      );
    };
    // header (sword, record, duel odds): redrawn from fresh chain data after every action
    const top = h('div', { class: 'card-top' });
    const odds = h('div', { class: 'duel-odds' });
    const weights = () => {
      const myW = ((mine?.level ?? 0) + 1) ** 2;
      const opW = (them.level + 1) ** 2;
      return { myW, opW, need: Math.floor((myW * 10000) / (myW + opW)), winPct: Math.round((myW * 100) / (myW + opW)) };
    };
    const stat = (k: string, v: string) => h('div', { class: 'stat' }, h('span', null, k), h('b', null, v));
    const renderTop = () => {
      kids(top, swordSlot(them.level, 'big'), h('div', { class: 'stats' }, stat('Galibiyet', String(them.wins)), stat('Mağlubiyet', String(them.losses)), stat('Yaktığı', String(them.burns)), stat('En iyi', `+${them.best}`), stat('Cevher', String(them.cevher))));
      const { winPct } = weights();
      const fill = h('i');
      fill.style.width = `${winPct}%`;
      kids(odds, h('div', { class: 'duel-odds-top' }, h('span', null, 'Düelloda şansın'), h('b', null, `%${winPct}`)), h('div', { class: 'duel-meter' }, fill));
    };

    const reloadOffers = async () => {
      try {
        const [t, m] = await Promise.all([this.chain.getPlayer(p.addr), this.chain.getPlayer(this.chain.me())]);
        if (t) them = t;
        if (m) mine = m;
        renderTop();
        renderOffers();
      } catch (e) {
        console.warn(e);
      }
    };
    renderTop();
    renderOffers();
    void reloadOffers();

    // the duel needs the two swords within reach: far away the button says where to go
    const farOff = () => {
      const d = distance?.() ?? 0;
      return d > DUEL_RANGE ? d : 0;
    };
    const paintDuel = () => {
      const far = farOff();
      kids(duel, icon(far ? 'arrow' : 'duel'), h('span', null, far ? `Yanına git · ${Math.round(far)} m` : 'Düello'));
      duel.classList.toggle('far', !!far);
    };
    paintDuel();
    const near = window.setInterval(() => (duel.isConnected ? paintDuel() : window.clearInterval(near)), 400);

    duel.onclick = async () => {
      const far = farOff();
      this.closeModal();
      if (far) {
        this.toast(`${them.name} uzakta (${Math.round(far)} m). Yanına yürü, sonra ona dokun.`);
        return;
      }
      const meF: Fighter = { addr: this.chain.me(), name: mine?.name ?? me?.name ?? 'Sen', level: mine?.level ?? 0, me: true };
      const opF: Fighter = { addr: them.addr, name: them.name, level: them.level, me: false };
      this.duelStrip.pending(meF, opF);
      try {
        const r = await this.chain.challenge(p.addr);
        this.duelStrip.begin(r.duelId, meF, opF, r.targetBlock);
        this.duelStrip.end({ duelId: r.duelId, winner: r.won ? meF.addr : opF.addr, roll: r.roll, tx: r.tx, targetBlock: r.targetBlock });
        this.flash(r.won ? 'rgba(255,220,120,.45)' : 'rgba(200,30,20,.35)');
        afterAction();
      } catch (e) {
        this.duelStrip.fail(errText(e));
        this.toast(errText(e), 'bad');
      }
    };

    trade.onclick = () => {
      let n = Math.min(1, mine?.cevher ?? 0);
      const val = h('b', null, String(n));
      const minus = h('button', { class: 'step', 'aria-label': 'Azalt' }, '−');
      const plus = h('button', { class: 'step', 'aria-label': 'Arttır' }, '+');
      const send = btn('btn-main', 'Teklifi gönder', 'trade');
      const upd = () => (val.textContent = String(n));
      minus.onclick = () => {
        n = Math.max(0, n - 1);
        upd();
      };
      plus.onclick = () => {
        n = Math.min(mine?.cevher ?? 0, n + 1);
        upd();
      };
      send.onclick = async () => {
        send.disabled = true;
        try {
          await this.chain.offerTrade(p.addr, n);
          kids(out, h('div', { class: 'ok-text' }, `Teklif zincirde: ${n} cevher + kılıcın (+${mine?.level ?? 0}) ⇄ onun kılıcı (+${them.level}). Kabul ederse takas tek işlemde olur — dolandırmak imkânsız.`));
          this.toast('Takas teklifi gönderildi', 'good');
          afterAction();
          void reloadOffers();
        } catch (e) {
          send.disabled = false;
          kids(out, h('div', { class: 'form-error' }, errText(e)));
        }
      };
      kids(out, h('div', { class: 'trade-row' }, h('span', null, 'Kılıçlar takas edilir. Üstüne vereceğin cevher:'), h('div', { class: 'stepper' }, minus, val, icon('gem', 'gem-ico'), plus)), send);
    };

    accept.onclick = async () => {
      setBusy(true);
      try {
        await this.chain.acceptTrade(p.addr);
        kids(out, h('div', { class: 'ok-text' }, 'Takas tamamlandı! Kılıçlar tek işlemde yer değiştirdi.'));
        afterAction();
        void reloadOffers();
      } catch (e) {
        kids(out, h('div', { class: 'form-error' }, errText(e)));
      }
      setBusy(false);
    };
    cancel.onclick = async () => {
      setBusy(true);
      try {
        await this.chain.cancelTrade();
        kids(out, h('div', { class: 'muted' }, 'Teklifin geri çekildi.'));
        afterAction();
        void reloadOffers();
      } catch (e) {
        kids(out, h('div', { class: 'form-error' }, errText(e)));
      }
      setBusy(false);
    };

    const body = h(
      'div',
      { class: 'card-body' },
      top,
      odds,
      offers,
      h('div', { class: 'card-actions' }, duel, trade),
      out,
    );
    this.openModal('card', p.name, body);
  }

  // ---- leaderboard ----------------------------------------------------------

  async openLeaderboard(): Promise<void> {
    const body = h('div', { class: 'rank-body' }, h('div', { class: 'muted center' }, 'Zincirden okunuyor…'));
    this.openModal('rank', h('span', { class: 'title-ico' }, icon('rank'), 'Sıralama'), body);
    try {
      const players = await this.chain.getPlayers();
      players.sort((a, b) => b.level - a.level || b.wins - a.wins || a.losses - b.losses);
      const mine = lower(this.chain.me());
      const rows = players.slice(0, 30).map((p, i) => {
        const lv = h('b', { class: 'lv' }, `+${p.level}`);
        lv.style.color = tierColor(p.level).css;
        return h('div', { class: `rank-row${lower(p.addr) === mine ? ' me' : ''}${i < 3 ? ` top top${i + 1}` : ''}` }, h('span', { class: 'rank-no' }, String(i + 1)), h('span', { class: 'rank-name' }, p.name), lv, h('span', { class: 'rank-wl' }, `${p.wins}G ${p.losses}M`));
      });
      kids(body, h('div', { class: 'rank-head' }, h('span', null, '#'), h('span', null, 'Oyuncu'), h('span', null, 'Kılıç'), h('span', null, 'Düello')), ...rows, h('div', { class: 'fine center' }, 'Liste doğrudan kontrattan okunur. Kimse araya giremez.'));
    } catch (e) {
      kids(body, h('div', { class: 'form-error' }, errText(e)));
    }
  }

  // ---- GM panel -------------------------------------------------------------

  openGmPanel(onClose: () => void): void {
    const out = h('div', { class: 'gm-out' }, h('div', { class: 'gm-idle' }, 'Bir yetki seç. Sonuç burada, zincirden gelir.'));
    const mk = (label: string, sub: string, kind: GmKind) => {
      const b = h('button', { class: 'btn-gm' }, h('span', { class: 'gm-cmd' }, `/${kind}`), h('b', null, label), h('small', null, sub));
      b.onclick = async () => {
        const all = wrap.querySelectorAll<HTMLButtonElement>('.btn-gm');
        all.forEach((x) => (x.disabled = true));
        kids(out, h('div', { class: 'gm-wait' }, 'İşlem zincire gönderiliyor…'));
        try {
          const r = await this.chain.gmAttempt(kind);
          kids(out, h('div', { class: `stamp${r.reverted ? '' : ' passed'}` }, r.reverted ? 'REDDEDİLDİ' : 'GEÇTİ?!'), h('div', { class: 'gm-reason' }, r.reason), this.txLink(r.tx));
        } catch (e) {
          kids(out, h('div', { class: 'stamp' }, 'REDDEDİLDİ'), h('div', { class: 'gm-reason' }, errText(e)));
        }
        sfx.play('stamp');
        all.forEach((x) => (x.disabled = false));
      };
      return b;
    };
    const back = btn('btn-ghost', 'Oyuna dön');
    const wrap = h(
      'div',
      { class: 'gm' },
      h(
        'div',
        { class: 'gm-panel framed-blood' },
        h('div', { class: 'gm-title' }, 'Oyun Yöneticisi'),
        h('div', { class: 'gm-sub' }, 'GM yetkilerinle hile yapmayı dene. Her buton zincire gerçek bir işlem gönderir.'),
        h('div', { class: 'gm-btns' }, mk('Kendime +9 ver', 'eşya basma yetkisi', 'grant'), mk('Başarı oranını %1 yap', 'oran tablosunu değiştir', 'odds'), mk('Kılıcı kopyala', 'eşya çoğaltma', 'dupe')),
        out,
        back,
      ),
    );
    back.onclick = () => {
      wrap.remove();
      onClose();
    };
    this.root.append(wrap);
  }
}

export type { Addr };

type RealOdds = Array<{ actual: number | null; tries: number }>;

/** GET ./api/odds (game server); null when it is missing or not JSON (demo, static hosting) */
async function fetchRealOdds(): Promise<RealOdds | null> {
  const ctl = new AbortController();
  const t = window.setTimeout(() => ctl.abort(), 4000);
  try {
    const res = await fetch('./api/odds', { cache: 'no-store', signal: ctl.signal });
    if (!res.ok || !(res.headers.get('content-type') ?? '').includes('json')) return null;
    const j = (await res.json()) as { levels?: Array<{ level: number; tries: number; actual: number | null }> };
    if (!Array.isArray(j.levels)) return null;
    const out: RealOdds = [];
    for (const l of j.levels) out[l.level] = { actual: l.actual, tries: Number(l.tries) || 0 };
    return out;
  } catch {
    return null;
  } finally {
    window.clearTimeout(t);
  }
}
