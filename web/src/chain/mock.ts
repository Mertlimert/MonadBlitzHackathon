import type { Addr, Chain, DuelOutcome, GameEvent, GmKind, PlayerView, UpgradeResult, Verification } from './types';
import { duelRoll, upgradeRoll } from './verify';
import { keccak256, toHex } from 'viem';
import { EXPLORER, RULES, ZERO_ADDR } from './types';

const LS_KEY = 'demirci_mock_me_v1';
const LATENCY = 400;
const EPOCH = Date.UTC(2026, 10, 20); // makes block numbers look like a live testnet (~4.3M)

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const rnd = (n: number) => Math.floor(Math.random() * n);

function randHex(bytes: number): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return '0x' + Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

interface P {
  addr: Addr;
  name: string;
  level: number;
  cevher: number;
  wins: number;
  losses: number;
  burns: number;
  best: number;
  pendingBlock: bigint;
  lastMineBlock: bigint;
}

const BOTS: Array<[string, number, number, number]> = [
  // name, level, wins, losses
  ['Ahmet', 7, 9, 3],
  ['Zeynep', 5, 6, 4],
  ['Mert', 4, 5, 5],
  ['Ali', 3, 2, 6],
  ['Elif', 6, 7, 2],
  ['Kaan', 2, 1, 3],
  ['Ayşe', 1, 0, 1],
  ['Burak', 0, 0, 2],
];

/** In-memory simulation of the contract. Same rules, fake blocks and tx hashes. */
export class MockChain implements Chain {
  readonly isMock = true;
  private players = new Map<string, P>();
  /** simulated dice blocks: number -> hash (so "kanıtı doğrula" works in the demo too) */
  private hashes = new Map<bigint, `0x${string}`>();
  private duelCount = 0n;

  /** a block hash for the demo: random for new dice blocks, deterministic for any other block */
  private hashOf(n: bigint, fresh = false): `0x${string}` {
    let h = this.hashes.get(n);
    if (!h) {
      h = fresh ? (randHex(32) as `0x${string}`) : keccak256(toHex(`demo-blok-${n}`));
      this.hashes.set(n, h);
      if (this.hashes.size > 500) this.hashes.delete(this.hashes.keys().next().value as bigint);
    }
    return h;
  }
  private meAddr: Addr = '0x0000000000000000000000000000000000000000';
  private listeners = new Set<(e: GameEvent) => void>();
  private offers = new Map<string, { to: Addr; cevher: number }>();
  private botTimer: number | undefined;

  private block(): bigint {
    return BigInt(Math.floor((Date.now() - EPOCH) / RULES.blockMs));
  }

  async init(): Promise<void> {
    await sleep(250);
    let saved: Partial<P> | null = null;
    try {
      saved = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    } catch {
      saved = null;
    }
    if (saved && saved.addr) {
      this.meAddr = saved.addr;
      if (saved.name) {
        this.players.set(this.meAddr.toLowerCase(), {
          addr: this.meAddr,
          name: saved.name,
          level: saved.level ?? 0,
          cevher: saved.cevher ?? 0,
          wins: saved.wins ?? 0,
          losses: saved.losses ?? 0,
          burns: saved.burns ?? 0,
          best: saved.best ?? 0,
          pendingBlock: 0n,
          lastMineBlock: 0n,
        });
      }
    } else {
      this.meAddr = randHex(20) as Addr;
      this.save();
    }
    BOTS.forEach(([name, level, wins, losses], i) => {
      const addr = ('0x' + ((i + 1) * 0x1f3d5b79 >>> 0).toString(16).padStart(8, '0').repeat(5)) as Addr;
      this.players.set(addr.toLowerCase(), {
        addr,
        name,
        level,
        cevher: 4 + rnd(10),
        wins,
        losses,
        burns: rnd(4),
        best: Math.max(level, Math.min(9, level + rnd(3))),
        pendingBlock: 0n,
        lastMineBlock: 0n,
      });
    });
    this.scheduleBots();
  }

  me(): Addr {
    return this.meAddr;
  }

  private save() {
    const p = this.players.get(this.meAddr.toLowerCase());
    const data = p
      ? { addr: p.addr, name: p.name, level: p.level, cevher: p.cevher, wins: p.wins, losses: p.losses, burns: p.burns, best: p.best }
      : { addr: this.meAddr };
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(data));
    } catch {
      /* private mode */
    }
  }

  private emit(e: GameEvent) {
    for (const cb of this.listeners) {
      try {
        cb(e);
      } catch (err) {
        console.error(err);
      }
    }
  }

  private mine_(): P {
    const p = this.players.get(this.meAddr.toLowerCase());
    if (!p) throw new Error('Önce kayıt olmalısın');
    return p;
  }

  private view(p: P): PlayerView {
    const offer = this.offers.get(p.addr.toLowerCase());
    return { ...p, duelId: 0n, tradeTo: offer?.to ?? ZERO_ADDR, tradeCevher: offer?.cevher ?? 0 };
  }

  async register(name: string): Promise<void> {
    await sleep(LATENCY);
    const clean = name.trim().slice(0, 16);
    if (!clean) throw new Error('İsim boş olamaz');
    const key = this.meAddr.toLowerCase();
    if (this.players.has(key)) throw new Error('Zaten kayıtlısın');
    this.players.set(key, {
      addr: this.meAddr,
      name: clean,
      level: 0,
      cevher: 0,
      wins: 0,
      losses: 0,
      burns: 0,
      best: 0,
      pendingBlock: 0n,
      lastMineBlock: 0n,
    });
    this.save();
    this.emit({ type: 'registered', player: this.meAddr, name: clean, block: this.block() });
  }

  async getPlayer(addr: Addr): Promise<PlayerView | null> {
    await sleep(60);
    const p = this.players.get(addr.toLowerCase());
    return p ? this.view(p) : null;
  }

  async getPlayers(): Promise<PlayerView[]> {
    await sleep(80);
    return [...this.players.values()].map((p) => this.view(p));
  }

  async odds(): Promise<number[]> {
    await sleep(60);
    return [...RULES.odds];
  }

  async costs(): Promise<number[]> {
    await sleep(60);
    return [...RULES.costs];
  }

  mineCooldownMs(): number {
    return RULES.mineCooldownBlocks * RULES.blockMs;
  }

  mineWaitMs(lastMineBlock: bigint): number {
    if (lastMineBlock === 0n) return 0;
    const left = Number(lastMineBlock + BigInt(RULES.mineCooldownBlocks) - this.block());
    return Math.max(0, left * RULES.blockMs);
  }

  async mine(): Promise<{ cevher: number; tx: string; block: bigint }> {
    const p = this.mine_();
    await sleep(LATENCY);
    const b = this.block();
    if (p.lastMineBlock > 0n && b - p.lastMineBlock < BigInt(RULES.mineCooldownBlocks)) {
      throw new Error('Metin taşı henüz hazır değil (bekleme süresi)');
    }
    p.lastMineBlock = b;
    const gained = p.level + 1; // mineYield(level) in the contract
    p.cevher += gained;
    this.save();
    const tx = randHex(32);
    this.emit({ type: 'mined', player: p.addr, name: p.name, cevher: gained, block: b });
    return { cevher: gained, tx, block: b };
  }

  private rollUpgrade(p: P): UpgradeResult {
    const from = p.level;
    const odds = RULES.odds[from];
    p.cevher -= RULES.costs[from];
    const target = this.block();
    const roll = upgradeRoll(this.hashOf(target, true), p.addr);
    const success = roll < odds;
    let to = from;
    if (success) {
      to = from + 1;
    } else if (from >= RULES.burnFromLevel) {
      to = 0;
      p.burns += 1;
    }
    p.level = to;
    p.best = Math.max(p.best, to);
    const res: UpgradeResult = { success, from, to, roll, odds, block: target, tx: randHex(32) };
    this.emit({ type: 'upgrade', player: p.addr, name: p.name, ...res, block: this.block(), targetBlock: target });
    return res;
  }

  async upgrade(): Promise<UpgradeResult> {
    const p = this.mine_();
    if (p.level >= RULES.maxLevel) throw new Error('Kılıç zaten +9, daha ötesi yok');
    if (p.cevher < RULES.costs[p.level]) throw new Error('Yetersiz cevher');
    await sleep(LATENCY); // startUpgrade
    p.pendingBlock = this.block() + 1n;
    await sleep(RULES.blockMs + 150); // wait one block, settle
    p.pendingBlock = 0n;
    const res = this.rollUpgrade(p);
    this.save();
    return res;
  }

  private duel(a: P, b: P, duelId: bigint, target: bigint): { aWon: boolean; roll: number; tx: string } {
    const wa = (a.level + 1) ** 2;
    const wb = (b.level + 1) ** 2;
    const roll = duelRoll(this.hashOf(target, true), duelId);
    const aWon = roll < Math.floor((wa * 10000) / (wa + wb));
    const [w, l] = aWon ? [a, b] : [b, a];
    w.wins += 1;
    l.losses += 1;
    const tx = randHex(32);
    this.emit({ type: 'duel', winner: w.addr, winnerName: w.name, loser: l.addr, loserName: l.name, roll, block: this.block(), tx, duelId, targetBlock: target });
    return { aWon, roll, tx };
  }

  async challenge(opponent: Addr): Promise<DuelOutcome> {
    const p = this.mine_();
    const o = this.players.get(opponent.toLowerCase());
    if (!o) throw new Error('Rakip bulunamadı');
    if (o.addr === p.addr) throw new Error('Kendinle düello yapamazsın');
    await sleep(LATENCY);
    const duelId = ++this.duelCount;
    const target = this.block() + 1n;
    this.emit({ type: 'duelStart', duelId, challenger: p.addr, challengerName: p.name, opponent: o.addr, opponentName: o.name, targetBlock: target, block: this.block(), tx: randHex(32) });
    await sleep(RULES.blockMs * 2 + 150);
    const r = this.duel(p, o, duelId, target);
    this.save();
    return { won: r.aWon, roll: r.roll, tx: r.tx, duelId, targetBlock: target };
  }

  async verifyUpgrade(q: { player: Addr; targetBlock: bigint; roll?: number; odds?: number }): Promise<Verification> {
    await sleep(LATENCY);
    const blockHash = this.hashOf(q.targetBlock);
    const roll = upgradeRoll(blockHash, q.player);
    return { blockNumber: q.targetBlock, blockHash, roll, expected: q.roll, contractRoll: roll, odds: q.odds, matches: q.roll === undefined || q.roll === roll };
  }

  async verifyDuel(q: { duelId: bigint; targetBlock: bigint; roll?: number }): Promise<Verification> {
    await sleep(LATENCY);
    const blockHash = this.hashOf(q.targetBlock);
    const roll = duelRoll(blockHash, q.duelId);
    return { blockNumber: q.targetBlock, blockHash, roll, expected: q.roll, matches: q.roll === undefined || q.roll === roll };
  }

  private swap(from: P, to: P, cevher: number) {
    if (from.cevher < cevher) throw new Error('Teklif edenin cevheri yetmiyor');
    from.cevher -= cevher;
    to.cevher += cevher;
    const l = from.level;
    from.level = to.level;
    to.level = l;
    from.best = Math.max(from.best, from.level);
    to.best = Math.max(to.best, to.level);
    this.save();
    this.emit({ type: 'trade', a: from.addr, aName: from.name, b: to.addr, bName: to.name, cevher, block: this.block(), tx: randHex(32) });
  }

  async offerTrade(to: Addr, cevher: number): Promise<void> {
    const p = this.mine_();
    const o = this.players.get(to.toLowerCase());
    if (!o) throw new Error('Oyuncu bulunamadı');
    if (cevher < 0 || cevher > p.cevher) throw new Error('Yetersiz cevher');
    await sleep(LATENCY);
    this.offers.set(p.addr.toLowerCase(), { to: o.addr, cevher });
    // Bots think for a moment. They take the deal if it is not a clear loss for them.
    if (o.addr !== p.addr) {
      window.setTimeout(() => {
        const offer = this.offers.get(p.addr.toLowerCase());
        if (!offer || offer.to !== o.addr) return;
        const fair = p.level + offer.cevher >= o.level;
        if (!fair && Math.random() < 0.7) return;
        this.offers.delete(p.addr.toLowerCase());
        try {
          this.swap(p, o, offer.cevher);
        } catch {
          /* offer became invalid */
        }
      }, 1400 + rnd(900));
    }
  }

  async acceptTrade(from: Addr): Promise<void> {
    const p = this.mine_();
    await sleep(LATENCY);
    const offer = this.offers.get(from.toLowerCase());
    const f = this.players.get(from.toLowerCase());
    if (!offer || !f || offer.to !== p.addr) throw new Error('Bu oyuncudan sana açık bir takas teklifi yok');
    this.offers.delete(from.toLowerCase());
    this.swap(f, p, offer.cevher);
  }

  async cancelTrade(): Promise<void> {
    const p = this.mine_();
    await sleep(LATENCY);
    if (!this.offers.delete(p.addr.toLowerCase())) throw new Error('Açık teklifin yok');
  }

  async gmAttempt(kind: GmKind): Promise<{ reverted: boolean; tx?: string; reason: string }> {
    await sleep(LATENCY + 300);
    const reason: Record<GmKind, string> = {
      grant: 'Kontratta "gmGrant" diye bir fonksiyon yok. Kılıç seviyesi yalnızca upgrade() ile, zincirin attığı zarla değişir.',
      odds: 'Oranlar kontrata sabit yazıldı. Onları değiştirecek bir fonksiyon yok — GM için bile.',
      dupe: 'Kılıç kopyalanabilir bir eşya değil; adresine bağlı tek bir sayı. Basacak (mint) fonksiyon da yok.',
    };
    return { reverted: true, tx: randHex(32), reason: reason[kind] };
  }

  onEvent(cb: (e: GameEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  explorerTx(tx: string): string {
    return `${EXPLORER}/tx/${tx}`;
  }

  // ---- bots ---------------------------------------------------------------

  private scheduleBots() {
    const tick = () => {
      this.botTick();
      this.botTimer = window.setTimeout(tick, 2600 + rnd(2800));
    };
    this.botTimer = window.setTimeout(tick, 1800);
  }

  private botTick() {
    const bots = [...this.players.values()].filter((p) => p.addr !== this.meAddr);
    if (bots.length < 2) return;
    const b = bots[rnd(bots.length)];
    const r = Math.random();
    b.cevher += 1 + rnd(2);
    this.emit({ type: 'mined', player: b.addr, name: b.name, cevher: 1, block: this.block() });
    if (r < 0.55) {
      if (b.level < RULES.maxLevel && b.cevher >= RULES.costs[b.level]) this.rollUpgrade(b);
      else b.cevher += 2;
    } else if (r < 0.8) {
      let o = bots[rnd(bots.length)];
      if (o === b) o = bots[(bots.indexOf(b) + 1) % bots.length];
      this.duel(b, o, ++this.duelCount, this.block());
    }
  }
}
