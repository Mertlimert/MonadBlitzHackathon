import type { Addr, Chain, GameEvent, GmKind, PlayerView, UpgradeResult } from '../chain/types';
import { RULES } from '../chain/types';
import { tierColor } from '../game/sword';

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
    default:
      return null; // 'mined' would only spam the ticker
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
  private hudCevher!: HTMLElement;
  private ticker!: HTMLElement;
  private tickerQueue: Array<{ text: string; kind: string }> = [];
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

  constructor(
    private chain: Chain,
    private mock: boolean,
  ) {
    this.root = document.getElementById('ui')!;
    this.joyZone = h('div', { class: 'joy-zone' }, h('div', { class: 'joy-hint' }));
    this.root.append(this.joyZone);
    this.buildHud();
  }

  get modalOpen(): boolean {
    return !!this.modal;
  }

  // ---- HUD ----------------------------------------------------------------

  private buildHud(): void {
    this.hudName = h('span', { class: 'hud-name' }, '—');
    this.hudLevel = h('span', { class: 'hud-level' }, '+0');
    this.hudCevher = h('span', { class: 'hud-cevher' }, '0');
    const hud = h(
      'div',
      { class: 'hud ui-block hidden', id: 'hud' },
      h('div', { class: 'hud-row' }, this.hudName, this.hudLevel),
      h('div', { class: 'hud-row small' }, h('i', { class: 'gem' }), this.hudCevher, h('span', { class: 'muted' }, ' cevher'), this.mock ? h('span', { class: 'badge' }, 'DEMO') : null),
    );
    this.ticker = h('div', { class: 'ticker' });
    const rank = h('button', { class: 'btn-rank ui-block hidden', id: 'btn-rank' }, 'Sıralama');
    rank.onclick = () => void this.openLeaderboard();

    this.btnAttack = h('button', { class: 'btn-attack ui-block hidden', id: 'btn-attack' }, h('span', null, 'Kes'));
    this.btnTalk = h('button', { class: 'btn-talk ui-block hidden', id: 'btn-talk' }, 'Konuş');
    const press = (btn: HTMLElement, fn: () => void) =>
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        fn();
      });
    press(this.btnAttack, () => this.onAttack?.());
    press(this.btnTalk, () => this.onTalk?.());

    this.floaters = h('div', { class: 'floaters' });
    this.toasts = h('div', { class: 'toasts' });
    this.flashEl = h('div', { class: 'flash' });
    this.root.append(hud, this.ticker, rank, this.btnAttack, this.btnTalk, this.floaters, this.toasts, this.flashEl);
  }

  showGameHud(): void {
    for (const id of ['hud', 'btn-rank', 'btn-attack']) document.getElementById(id)?.classList.remove('hidden');
  }

  setMe(p: PlayerView): void {
    this.me = p;
    this.hudName.textContent = p.name;
    this.hudLevel.textContent = `+${p.level}`;
    this.hudLevel.style.color = tierColor(p.level).css;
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
    this.btnAttack.classList.toggle('busy', busy);
    this.btnAttack.style.setProperty('--cd', String(Math.max(0, Math.min(1, cooldown))));
  }

  // ---- ticker ---------------------------------------------------------------

  pushEvent(e: GameEvent): void {
    const t = eventText(e);
    if (!t) return;
    if (this.tickerQueue.length > 5) this.tickerQueue.shift();
    this.tickerQueue.push(t);
    if (!this.tickerBusy) this.nextTicker();
  }

  private nextTicker(): void {
    const item = this.tickerQueue.shift();
    if (!item) {
      this.tickerBusy = false;
      return;
    }
    this.tickerBusy = true;
    const el = h('div', { class: `ticker-item ${item.kind}` }, h('span', { class: 'ticker-tag' }, 'DUYURU'), item.text);
    this.ticker.replaceChildren(el);
    const hold = this.tickerQueue.length > 2 ? 1500 : 2600;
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
    const el = h('div', { class: `toast ${kind}` }, text);
    this.toasts.append(el);
    window.setTimeout(() => el.classList.add('out'), 2600);
    window.setTimeout(() => el.remove(), 3000);
  }

  flash(color: string): void {
    this.flashEl.style.background = color;
    this.flashEl.classList.remove('go');
    void this.flashEl.offsetWidth;
    this.flashEl.classList.add('go');
  }

  // ---- loading + name -------------------------------------------------------

  showLoading(text: string): void {
    if (!this.loading) {
      this.loading = h('div', { class: 'loading ui-block' }, h('div', { class: 'logo' }, 'DEMİRCİ'), h('div', { class: 'logo-sub' }, 'Oranlar kontratta. GM bile değiştiremez.'), h('div', { class: 'spinner' }), h('div', { class: 'loading-text' }));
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
      const input = h('input', { class: 'name-input', type: 'text', maxlength: '12', placeholder: 'Karakter adın', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false' });
      const btn = h('button', { class: 'btn-primary' }, 'Köye gir');
      const err = h('div', { class: 'form-error' });
      const card = h(
        'div',
        { class: 'name-card' },
        h('div', { class: 'logo' }, 'DEMİRCİ'),
        h('div', { class: 'logo-sub' }, 'Eski MMO’larda GM’e güvenmek zorundaydın. Burada kurallar Monad’daki kontratta: oranlar sabit, zar zincirde.'),
        input,
        btn,
        err,
        h('div', { class: 'fine' }, 'Cüzdan kurmana gerek yok — tarayıcında geçici bir anahtar oluşturulur.'),
      );
      const wrap = h('div', { class: 'name-screen ui-block' }, card);
      this.root.append(wrap);
      window.setTimeout(() => input.focus(), 50);
      const go = async () => {
        const name = input.value.trim();
        if (name.length < 2) {
          err.textContent = 'En az 2 harf yaz.';
          return;
        }
        btn.disabled = true;
        btn.textContent = 'Zincire yazılıyor…';
        err.textContent = '';
        try {
          await register(name);
          wrap.remove();
          resolve(name);
        } catch (e) {
          err.textContent = errText(e);
          btn.disabled = false;
          btn.textContent = 'Köye gir';
        }
      };
      btn.onclick = () => void go();
      input.onkeydown = (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') void go();
      };
    });
  }

  // ---- modal plumbing -------------------------------------------------------

  closeModal(): void {
    if (!this.modal) return;
    this.modal.remove();
    this.modal = null;
    this.root.classList.remove('dialog');
    const cb = this.modalClose;
    this.modalClose = null;
    cb?.();
  }

  private openModal(cls: string, title: string, body: HTMLElement, onClose?: () => void, dismissable = true): HTMLElement {
    this.closeModal();
    const close = h('button', { class: 'modal-x', 'aria-label': 'Kapat' }, '×');
    close.onclick = () => this.closeModal();
    const panel = h('div', { class: `panel ${cls}` }, h('div', { class: 'panel-head' }, h('div', { class: 'panel-title' }, title), close), body);
    const wrap = h('div', { class: `modal ui-block ${cls}-wrap` }, panel);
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
    const a = h('a', { class: 'tx-link', href: this.chain.explorerTx(tx), target: '_blank', rel: 'noopener' }, 'İşlemi explorer’da gör ↗');
    return h('div', { class: 'tx-row' }, a, this.mock ? h('span', { class: 'muted' }, ' (simülasyon)') : null);
  }

  // ---- forge ---------------------------------------------------------------

  openForge(me: PlayerView, odds: number[], costs: number[], hooks: ForgeHooks): void {
    const body = h('div', { class: 'forge-body' });
    let current = me;
    let busy = false;
    let last: UpgradeResult | null = null;

    const render = () => {
      const lvl = current.level;
      const max = lvl >= RULES.maxLevel;
      const chance = odds[lvl] ?? 0;
      const cost = costs[lvl] ?? 0;
      const burns = lvl >= RULES.burnFromLevel;
      const can = !max && current.cevher >= cost;

      const grid = h('div', { class: 'odds-grid' });
      for (let i = 0; i < odds.length; i++) {
        grid.append(
          h(
            'div',
            { class: `odds-cell${i === lvl ? ' cur' : ''}${i >= RULES.burnFromLevel ? ' burn' : ''}` },
            h('b', null, `+${i + 1}`),
            h('span', null, pct(odds[i])),
            h('small', null, `${costs[i]}◆`),
          ),
        );
      }

      const btn = h('button', { class: 'btn-forge' }, max ? 'Efsane kılıç!' : 'Bas!');
      btn.disabled = !can || busy;
      btn.onclick = async () => {
        if (busy) return;
        busy = true;
        last = null;
        btn.disabled = true;
        btn.textContent = 'Dövülüyor…';
        btn.classList.add('working');
        try {
          last = await hooks.upgrade();
          const fresh = await this.chain.getPlayer(this.chain.me());
          if (fresh) current = fresh;
        } catch (e) {
          this.toast(errText(e), 'bad');
        }
        busy = false;
        render();
      };

      let result: HTMLElement | null = null;
      if (last) {
        const r = last;
        const burned = !r.success && r.to === 0 && r.from >= RULES.burnFromLevel;
        result = h(
          'div',
          { class: `forge-result ${r.success ? 'ok' : burned ? 'burn' : 'fail'}` },
          h('div', { class: 'forge-result-title' }, r.success ? `+${r.to} oldu!` : burned ? 'YANDI!' : 'Tutmadı!'),
          h('div', { class: 'forge-result-sub' }, r.success ? 'Demirci gülümsüyor: “Eline sağlık.”' : burned ? `Kılıcın kül oldu, +0’a döndü.` : `Kılıç +${r.to}’de kaldı, cevher gitti.`),
          h('div', { class: 'proof' }, proofLine(r)),
          this.txLink(r.tx),
        );
      }

      const tierNow = tierColor(lvl).css;
      const tierNext = tierColor(Math.min(lvl + 1, 9)).css;
      const lvA = h('span', { class: 'lv' }, `+${lvl}`);
      lvA.style.color = tierNow;
      const lvB = h('span', { class: 'lv' }, max ? 'MAX' : `+${lvl + 1}`);
      lvB.style.color = tierNext;

      kids(body, 
        h('div', { class: 'forge-quote' }, '“Örse koy evlat. Zarı ben atmam, zincir atar.”'),
        h('div', { class: 'forge-main' }, h('div', { class: 'forge-levels' }, lvA, h('span', { class: 'arrow' }, '→'), lvB), h(
          'div',
          { class: 'forge-stats' },
          h('div', null, h('span', { class: 'muted' }, 'Başarı şansı '), h('b', { class: 'chance' }, max ? '—' : pct(chance))),
          h('div', null, h('span', { class: 'muted' }, 'Bedel '), h('b', { class: can || max ? '' : 'lack' }, max ? '—' : `${cost} cevher`), h('span', { class: 'muted' }, ` (sende ${current.cevher})`)),
          h('div', { class: burns && !max ? 'warn' : 'muted' }, max ? 'Daha ötesi yok.' : burns ? 'Tutmazsa: kılıç YANAR, +0’a döner' : `Tutmazsa: kılıç +${lvl}’de kalır`),
        )),
        result,
        btn,
        !can && !max ? h('div', { class: 'hint' }, 'Cevher yetmiyor — metin taşı kes.') : null,
        h('div', { class: 'odds-title' }, 'Oranlar kontratta yazılı, kimse değiştiremez'),
        grid,
        h('div', { class: 'odds-legend' }, h('i', { class: 'dot burn' }), 'kırmızı: tutmazsa kılıç yanar (+0)'),
      );
    };
    render();
    this.openModal('forge', 'Demirci', body, () => hooks.closed(), false);
  }

  // ---- player card ----------------------------------------------------------

  openPlayerCard(p: PlayerView, afterAction: () => void): void {
    const me = this.me;
    const body = h('div', { class: 'card-body' });
    const out = h('div', { class: 'card-out' });
    const lv = h('span', { class: 'lv big' }, `+${p.level}`);
    lv.style.color = tierColor(p.level).css;

    const duel = h('button', { class: 'btn-primary' }, 'Düello');
    const trade = h('button', { class: 'btn-secondary' }, 'Takas teklif et');
    const accept = h('button', { class: 'btn-link' }, 'Bana teklif ettiyse kabul et');
    const cancel = h('button', { class: 'btn-link' }, 'Teklifimi geri çek');
    const setBusy = (b: boolean) => [duel, trade, accept, cancel].forEach((x) => (x.disabled = b));

    const myW = ((me?.level ?? 0) + 1) ** 2;
    const opW = (p.level + 1) ** 2;
    const winPct = Math.round((myW * 100) / (myW + opW));

    duel.onclick = async () => {
      setBusy(true);
      kids(out, h('div', { class: 'muted' }, 'Kılıçlar çekildi… zar zincirde atılıyor.'));
      try {
        const r = await this.chain.challenge(p.addr);
        this.flash(r.won ? 'rgba(255,220,120,.55)' : 'rgba(200,30,20,.45)');
        kids(out, 
          h('div', { class: `duel-result ${r.won ? 'ok' : 'burn'}` }, r.won ? 'KAZANDIN!' : 'Kaybettin…'),
          h('div', { class: 'proof' }, `zar ${r.roll} · senin ağırlığın ${myW}, rakibin ${opW}`),
          this.txLink(r.tx),
        );
        afterAction();
      } catch (e) {
        kids(out, h('div', { class: 'form-error' }, errText(e)));
      }
      setBusy(false);
    };

    trade.onclick = () => {
      let n = Math.min(1, me?.cevher ?? 0);
      const val = h('b', null, String(n));
      const minus = h('button', { class: 'step' }, '−');
      const plus = h('button', { class: 'step' }, '+');
      const send = h('button', { class: 'btn-primary' }, 'Teklifi gönder');
      const upd = () => (val.textContent = String(n));
      minus.onclick = () => {
        n = Math.max(0, n - 1);
        upd();
      };
      plus.onclick = () => {
        n = Math.min(me?.cevher ?? 0, n + 1);
        upd();
      };
      send.onclick = async () => {
        send.disabled = true;
        try {
          await this.chain.offerTrade(p.addr, n);
          kids(out, h('div', { class: 'ok-text' }, `Teklif zincirde: ${n} cevher + kılıcın (+${me?.level ?? 0}) ⇄ onun kılıcı (+${p.level}). Kabul ederse takas tek işlemde olur — dolandırmak imkânsız.`));
          this.toast('Takas teklifi gönderildi');
        } catch (e) {
          kids(out, h('div', { class: 'form-error' }, errText(e)));
        }
      };
      kids(out, 
        h('div', { class: 'trade-row' }, h('span', null, `Kılıçlar takas edilir. Üstüne vereceğin cevher:`), h('div', { class: 'stepper' }, minus, val, plus)),
        send,
      );
    };

    accept.onclick = async () => {
      setBusy(true);
      try {
        await this.chain.acceptTrade(p.addr);
        kids(out, h('div', { class: 'ok-text' }, 'Takas tamamlandı!'));
        afterAction();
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
      } catch (e) {
        kids(out, h('div', { class: 'form-error' }, errText(e)));
      }
      setBusy(false);
    };

    body.append(
      h('div', { class: 'card-top' }, lv, h('div', null, h('div', { class: 'card-stats' }, `${p.wins} galibiyet · ${p.losses} mağlubiyet`), h('div', { class: 'muted small' }, `${p.burns} kez yaktı · en iyi +${p.best} · ${p.cevher} cevher`), h('div', { class: 'muted small' }, `Düelloda şansın: %${winPct}`))),
      h('div', { class: 'card-actions' }, duel, trade),
      out,
      h('div', { class: 'card-links' }, accept, cancel),
    );
    this.openModal('card', p.name, body);
  }

  // ---- leaderboard ----------------------------------------------------------

  async openLeaderboard(): Promise<void> {
    const body = h('div', { class: 'rank-body' }, h('div', { class: 'muted' }, 'Zincirden okunuyor…'));
    this.openModal('rank', 'Sıralama', body);
    try {
      const players = await this.chain.getPlayers();
      players.sort((a, b) => b.level - a.level || b.wins - a.wins || a.losses - b.losses);
      const mine = this.chain.me().toLowerCase();
      const rows = players.slice(0, 30).map((p, i) => {
        const lv = h('b', { class: 'lv' }, `+${p.level}`);
        lv.style.color = tierColor(p.level).css;
        return h('div', { class: `rank-row${p.addr.toLowerCase() === mine ? ' me' : ''}` }, h('span', { class: 'rank-no' }, String(i + 1)), h('span', { class: 'rank-name' }, p.name), lv, h('span', { class: 'rank-wl' }, `${p.wins}G ${p.losses}M`));
      });
      kids(body, h('div', { class: 'rank-head' }, h('span', null, '#'), h('span', null, 'Oyuncu'), h('span', null, 'Kılıç'), h('span', null, 'Düello')), ...rows, h('div', { class: 'fine' }, 'Liste doğrudan kontrattan okunur. Kimse araya giremez.'));
    } catch (e) {
      kids(body, h('div', { class: 'form-error' }, errText(e)));
    }
  }

  // ---- GM panel -------------------------------------------------------------

  openGmPanel(onClose: () => void): void {
    const out = h('div', { class: 'gm-out' });
    const mk = (label: string, kind: GmKind) => {
      const b = h('button', { class: 'btn-gm' }, label);
      b.onclick = async () => {
        const all = wrap.querySelectorAll<HTMLButtonElement>('.btn-gm');
        all.forEach((x) => (x.disabled = true));
        kids(out, h('div', { class: 'gm-wait' }, 'İşlem zincire gönderiliyor…'));
        try {
          const r = await this.chain.gmAttempt(kind);
          kids(out, 
            h('div', { class: `stamp${r.reverted ? '' : ' passed'}` }, r.reverted ? 'REDDEDİLDİ' : 'GEÇTİ?!'),
            h('div', { class: 'gm-reason' }, r.reason),
            this.txLink(r.tx),
          );
        } catch (e) {
          kids(out, h('div', { class: 'stamp' }, 'REDDEDİLDİ'), h('div', { class: 'gm-reason' }, errText(e)));
        }
        all.forEach((x) => (x.disabled = false));
      };
      return b;
    };
    const back = h('button', { class: 'btn-link' }, 'Oyuna dön');
    const wrap = h(
      'div',
      { class: 'gm ui-block' },
      h(
        'div',
        { class: 'gm-panel' },
        h('div', { class: 'gm-title' }, 'Oyun Yöneticisi'),
        h('div', { class: 'gm-sub' }, 'GM yetkilerinle hile yapmayı dene. Her buton zincire gerçek bir işlem gönderir.'),
        mk('Kendime +9 ver', 'grant'),
        mk('Başarı oranını %1 yap', 'odds'),
        mk('Kılıcı kopyala', 'dupe'),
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
