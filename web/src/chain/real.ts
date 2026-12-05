import {
  createPublicClient,
  defineChain,
  encodeFunctionData,
  http,
  parseAbi,
  parseEventLogs,
  parseGwei,
  type Abi,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import abiJson from './abi.json';
import type { Addr, Chain, GameEvent, GmKind, PlayerView, UpgradeResult } from './types';
import { EXPLORER, RULES } from './types';

/**
 * RealChain: talks to the Demirci contract on Monad testnet with a burner key.
 *
 * Monad specifics respected here:
 *  - fees are charged on the gas LIMIT -> explicit tight `gas` per call (see GAS), no estimation
 *  - nonce kept locally and incremented synchronously
 *  - transactions are signed locally and broadcast with raw eth_sendRawTransaction
 *  - eth_getLogs limited to 100-block ranges -> events polled in <=LOG_WINDOW block windows
 *
 * INTEGRATOR: drop the final ABI at src/chain/abi.json. Places that depend on the exact
 * return shapes are marked with "ABI-SHAPE".
 */

const abi = abiJson as Abi;

const PK_KEY = 'demirci_burner_pk';
const CHAIN_ID = 10143;
const LOG_WINDOW = 90n;
const POLL_MS = 1500;
const MAX_FEE = parseGwei('200');
const MAX_PRIORITY_FEE = parseGwei('2');

/** Explicit gas limits (Monad bills the limit, so keep them tight but safe). */
const GAS = {
  register: 250_000n,
  mine: 120_000n,
  startUpgrade: 120_000n,
  settleUpgrade: 150_000n,
  challenge: 150_000n,
  settleDuel: 150_000n,
  offerTrade: 120_000n,
  acceptTrade: 150_000n,
  cancelTrade: 80_000n,
  gm: 60_000n,
} as const;

const monadTestnet = defineChain({
  id: CHAIN_ID,
  name: 'Monad Testnet',
  nativeCurrency: { name: 'MON', symbol: 'MON', decimals: 18 },
  rpcUrls: { default: { http: ['https://testnet-rpc.monad.xyz'] } },
  blockExplorers: { default: { name: 'MonadScan', url: EXPLORER } },
  testnet: true,
});

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function errText(e: unknown): string {
  const any = e as { shortMessage?: string; details?: string; message?: string; cause?: { reason?: string; shortMessage?: string } };
  return any?.cause?.reason || any?.shortMessage || any?.details || any?.message || String(e);
}

export class RealChain implements Chain {
  readonly isMock = false;
  /** Optional progress hook for the loading screen ("Cüzdan fonlanıyor…"). */
  onStatus: ((text: string) => void) | undefined;

  private client: PublicClient;
  private account!: PrivateKeyAccount;
  private nonce = 0;
  private listeners = new Set<(e: GameEvent) => void>();
  private names = new Map<string, string>();
  private lastBlock = 0n;
  private polling = false;
  private oddsCache: number[] | null = null;
  private costsCache: number[] | null = null;

  constructor(
    private contract: Addr,
    rpcUrl: string,
  ) {
    this.client = createPublicClient({
      chain: monadTestnet,
      transport: http(rpcUrl, { retryCount: 2, timeout: 10_000 }),
      pollingInterval: 250,
      cacheTime: 0,
    });
  }

  // ---- wallet -------------------------------------------------------------

  async init(): Promise<void> {
    let pk = localStorage.getItem(PK_KEY) as Hex | null;
    if (!pk || !/^0x[0-9a-fA-F]{64}$/.test(pk)) {
      pk = generatePrivateKey();
      localStorage.setItem(PK_KEY, pk);
    }
    this.account = privateKeyToAccount(pk);
    const address = this.account.address;

    const fund = () =>
      fetch('/api/fund', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ address }),
      }).catch(() => undefined);

    let balance = await this.client.getBalance({ address }).catch(() => 0n);
    if (balance === 0n) {
      this.onStatus?.(`Cüzdan fonlanıyor… ${address}`);
      void fund();
      for (let i = 1; balance === 0n; i++) {
        await sleep(1000);
        balance = await this.client.getBalance({ address }).catch(() => 0n);
        if (balance === 0n && i % 8 === 0) void fund();
      }
    }
    this.nonce = await this.client.getTransactionCount({ address, blockTag: 'pending' });
    this.lastBlock = (await this.client.getBlockNumber()) - 60n;
    if (this.lastBlock < 0n) this.lastBlock = 0n;
    window.setInterval(() => void this.poll(), POLL_MS);
  }

  me(): Addr {
    return this.account.address;
  }

  // ---- tx plumbing --------------------------------------------------------

  private read<T>(functionName: string, args: unknown[] = []): Promise<T> {
    return this.client.readContract({ address: this.contract, abi, functionName, args }) as Promise<T>;
  }

  /** eth_call the same calldata first so a revert costs nothing and gives a reason. */
  private async simulate(data: Hex): Promise<Hex | undefined> {
    try {
      const r = await this.client.call({ account: this.account.address, to: this.contract, data });
      return r.data;
    } catch (e) {
      throw new Error(errText(e));
    }
  }

  /** Sign locally, broadcast raw, wait for the receipt. Does NOT throw on revert. */
  private async sendRaw(data: Hex, gas: bigint): Promise<TransactionReceipt> {
    const nonce = this.nonce++; // synchronous increment: safe for back-to-back sends
    let hash: Hex;
    try {
      const raw = await this.account.signTransaction({
        chainId: CHAIN_ID,
        type: 'eip1559',
        to: this.contract,
        data,
        nonce,
        gas,
        maxFeePerGas: MAX_FEE,
        maxPriorityFeePerGas: MAX_PRIORITY_FEE,
        value: 0n,
      });
      hash = await this.client.request({ method: 'eth_sendRawTransaction', params: [raw] });
    } catch (e) {
      // resync the local nonce, the tx never made it
      this.nonce = await this.client
        .getTransactionCount({ address: this.account.address, blockTag: 'pending' })
        .catch(() => nonce);
      throw new Error(errText(e));
    }
    return this.client.waitForTransactionReceipt({ hash, pollingInterval: 250, timeout: 30_000 });
  }

  private async tx(functionName: string, args: unknown[], gas: bigint, simulate = true): Promise<TransactionReceipt> {
    const data = encodeFunctionData({ abi, functionName, args });
    if (simulate) await this.simulate(data);
    const receipt = await this.sendRaw(data, gas);
    if (receipt.status !== 'success') throw new Error(`İşlem geri çevrildi (${functionName})`);
    return receipt;
  }

  private events(receipt: TransactionReceipt, eventName: string): Array<{ args: Record<string, unknown> }> {
    return parseEventLogs({ abi, logs: receipt.logs, eventName, strict: false }) as unknown as Array<{
      args: Record<string, unknown>;
    }>;
  }

  private async waitForBlock(target: bigint): Promise<void> {
    for (let i = 0; i < 200; i++) {
      const head = await this.client.getBlockNumber({ cacheTime: 0 });
      if (head >= target) return;
      await sleep(150);
    }
  }

  // ---- views --------------------------------------------------------------

  /**
   * ABI-SHAPE: accepts a named struct or a positional tuple. Contract order:
   * addr, name, level, best, cevher, wins, losses, burns, pendingBlock, lastMineBlock, duelId, tradeTo, tradeCevher
   */
  private toView(addr: Addr, raw: unknown): (PlayerView & { duelId: bigint }) | null {
    if (!raw) return null;
    const r = raw as Record<string | number, unknown>;
    const g = (k: string, i: number) => (r[k] !== undefined ? r[k] : r[i]);
    const name = String(g('name', 1) ?? '');
    if (!name) return null;
    this.names.set(addr.toLowerCase(), name);
    return {
      addr,
      name,
      level: Number(g('level', 2) ?? 0),
      best: Number(g('best', 3) ?? 0),
      cevher: Number(g('cevher', 4) ?? 0),
      wins: Number(g('wins', 5) ?? 0),
      losses: Number(g('losses', 6) ?? 0),
      burns: Number(g('burns', 7) ?? 0),
      pendingBlock: BigInt((g('pendingBlock', 8) as bigint | number | undefined) ?? 0),
      lastMineBlock: BigInt((g('lastMineBlock', 9) as bigint | number | undefined) ?? 0),
      duelId: BigInt((g('duelId', 10) as bigint | number | undefined) ?? 0),
    };
  }

  async getPlayer(addr: Addr): Promise<PlayerView | null> {
    try {
      return this.toView(addr, await this.read('getPlayer', [addr]));
    } catch (e) {
      console.warn('getPlayer', errText(e));
      return null;
    }
  }

  /** ABI-SHAPE: accepts PlayerView[] (with an `addr` field) or (address[], PlayerView[]). */
  async getPlayers(): Promise<PlayerView[]> {
    const out: PlayerView[] = [];
    const count = Number(await this.read<bigint>('playerCount'));
    const PAGE = 50;
    for (let off = 0; off < count; off += PAGE) {
      const res = await this.read<unknown>('getPlayers', [BigInt(off), BigInt(PAGE)]);
      const arr = res as unknown[];
      if (Array.isArray(arr) && arr.length === 2 && Array.isArray(arr[0]) && Array.isArray(arr[1])) {
        const addrs = arr[0] as Addr[];
        const list = arr[1] as unknown[];
        addrs.forEach((a, i) => {
          const v = this.toView(a, list[i]);
          if (v) out.push(v);
        });
      } else if (Array.isArray(arr)) {
        for (const item of arr) {
          const a = ((item as Record<string, unknown>).addr ?? (item as Record<string, unknown>).player) as Addr | undefined;
          if (!a) continue;
          const v = this.toView(a, item);
          if (v) out.push(v);
        }
      }
    }
    return out;
  }

  async odds(): Promise<number[]> {
    if (this.oddsCache) return this.oddsCache;
    try {
      const r = await Promise.all(RULES.odds.map((_, i) => this.read<bigint | number>('odds', [i])));
      this.oddsCache = r.map(Number);
    } catch (e) {
      console.warn('odds() okunamadı, varsayılan tablo kullanılıyor', errText(e));
      return [...RULES.odds];
    }
    return this.oddsCache;
  }

  async costs(): Promise<number[]> {
    if (this.costsCache) return this.costsCache;
    try {
      const r = await Promise.all(RULES.costs.map((_, i) => this.read<bigint | number>('cost', [i])));
      this.costsCache = r.map(Number);
    } catch (e) {
      console.warn('cost() okunamadı, varsayılan tablo kullanılıyor', errText(e));
      return [...RULES.costs];
    }
    return this.costsCache;
  }

  mineCooldownMs(): number {
    return RULES.mineCooldownBlocks * RULES.blockMs;
  }

  // ---- actions ------------------------------------------------------------

  async register(name: string): Promise<void> {
    await this.tx('register', [name.trim().slice(0, 16)], GAS.register);
    this.names.set(this.me().toLowerCase(), name.trim());
  }

  async mine(): Promise<{ cevher: number; tx: string }> {
    const receipt = await this.tx('mine', [], GAS.mine);
    const ev = this.events(receipt, 'Mined')[0];
    return { cevher: Number(ev?.args.cevher ?? 1), tx: receipt.transactionHash };
  }

  async upgrade(): Promise<UpgradeResult> {
    const start = await this.tx('startUpgrade', [], GAS.startUpgrade);
    const started = this.events(start, 'UpgradeStarted')[0];
    const target = BigInt((started?.args.targetBlock as bigint | undefined) ?? start.blockNumber + 1n);
    await this.waitForBlock(target);

    let receipt: TransactionReceipt | undefined;
    for (let attempt = 0; attempt < 3 && !receipt; attempt++) {
      try {
        receipt = await this.tx('settleUpgrade', [this.me()], GAS.settleUpgrade, false);
      } catch (e) {
        if (attempt === 2) throw e;
        await sleep(400);
      }
    }
    const ev = this.events(receipt!, 'UpgradeResult')[0];
    if (!ev) throw new Error('UpgradeResult olayı bulunamadı');
    return {
      success: Boolean(ev.args.success),
      from: Number(ev.args.fromLevel),
      to: Number(ev.args.toLevel),
      roll: Number(ev.args.roll),
      odds: Number(ev.args.odds),
      block: receipt!.blockNumber,
      tx: receipt!.transactionHash,
    };
  }

  async challenge(opponent: Addr): Promise<{ won: boolean; roll: number; tx: string }> {
    const data = encodeFunctionData({ abi, functionName: 'challenge', args: [opponent] });
    // The simulated return value is the duelId the real tx will get (nobody else races us in practice).
    const ret = await this.simulate(data);
    let duelId = ret && ret.length >= 66 ? BigInt(ret.slice(0, 66)) : 0n;
    const start = await this.sendRaw(data, GAS.challenge);
    if (start.status !== 'success') throw new Error('Düello başlatılamadı (işlem geri çevrildi)');
    // The contract also stores the open duel on the player: prefer that id when it is there.
    try {
      const mine = this.toView(this.me(), await this.read('getPlayer', [this.me()]));
      if (mine && mine.duelId > 0n) duelId = mine.duelId;
    } catch {
      /* keep the simulated id */
    }
    await this.waitForBlock(start.blockNumber + 1n);

    let receipt: TransactionReceipt | undefined;
    for (let attempt = 0; attempt < 3 && !receipt; attempt++) {
      try {
        receipt = await this.tx('settleDuel', [duelId], GAS.settleDuel, false);
      } catch (e) {
        if (attempt === 2) throw e;
        await sleep(400);
      }
    }
    const ev = this.events(receipt!, 'DuelResult')[0];
    if (!ev) throw new Error('DuelResult olayı bulunamadı');
    return {
      won: String(ev.args.winner).toLowerCase() === this.me().toLowerCase(),
      roll: Number(ev.args.roll),
      tx: receipt!.transactionHash,
    };
  }

  async offerTrade(to: Addr, cevher: number): Promise<void> {
    await this.tx('offerTrade', [to, cevher], GAS.offerTrade);
  }

  async acceptTrade(from: Addr): Promise<void> {
    await this.tx('acceptTrade', [from], GAS.acceptTrade);
  }

  async cancelTrade(): Promise<void> {
    await this.tx('cancelTrade', [], GAS.cancelTrade);
  }

  /**
   * Sends a REAL transaction calling a function that does not exist on the contract.
   * It is mined, reverts, and the explorer link is the proof.
   */
  async gmAttempt(kind: GmKind): Promise<{ reverted: boolean; tx?: string; reason: string }> {
    const me = this.me();
    const calls: Record<GmKind, { data: Hex; reason: string }> = {
      grant: {
        data: encodeFunctionData({ abi: parseAbi(['function gmGrant(address player, uint8 level)']), args: [me, 9] }),
        reason: 'Kontratta "gmGrant" diye bir fonksiyon yok. Kılıç seviyesi yalnızca upgrade() ile, zincirin attığı zarla değişir.',
      },
      odds: {
        data: encodeFunctionData({ abi: parseAbi(['function gmSetOdds(uint8 level, uint16 bps)']), args: [8, 100] }),
        reason: 'Oranlar kontrata sabit yazıldı. Onları değiştirecek bir fonksiyon yok — GM için bile.',
      },
      dupe: {
        data: encodeFunctionData({ abi: parseAbi(['function gmDuplicate(address from, address to)']), args: [me, me] }),
        reason: 'Kılıç kopyalanabilir bir eşya değil; adresine bağlı tek bir sayı. Basacak (mint) fonksiyon da yok.',
      },
    };
    const c = calls[kind];
    try {
      const receipt = await this.sendRaw(c.data, GAS.gm);
      const reverted = receipt.status !== 'success';
      return {
        reverted,
        tx: receipt.transactionHash,
        reason: reverted ? `${c.reason} İşlem zincirde geri çevrildi (revert).` : 'Beklenmedik: işlem geri çevrilmedi. Kontratı kontrol et!',
      };
    } catch (e) {
      // RPC refused to even broadcast it
      return { reverted: true, reason: `${c.reason} (${errText(e)})` };
    }
  }

  // ---- events -------------------------------------------------------------

  onEvent(cb: (e: GameEvent) => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  explorerTx(tx: string): string {
    return `${EXPLORER}/tx/${tx}`;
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

  private async nameOf(addr: Addr): Promise<string> {
    const k = addr.toLowerCase();
    const hit = this.names.get(k);
    if (hit) return hit;
    const p = await this.getPlayer(addr);
    return p?.name ?? `${addr.slice(0, 6)}…${addr.slice(-4)}`;
  }

  private async poll(): Promise<void> {
    if (this.polling || this.listeners.size === 0) return;
    this.polling = true;
    try {
      const head = await this.client.getBlockNumber({ cacheTime: 0 });
      // tab was asleep for a long time: do not replay ancient history
      if (head - this.lastBlock > 1500n) this.lastBlock = head - LOG_WINDOW;
      let from = this.lastBlock + 1n;
      while (from <= head) {
        const to = from + LOG_WINDOW - 1n < head ? from + LOG_WINDOW - 1n : head;
        const logs = await this.client.getLogs({ address: this.contract, fromBlock: from, toBlock: to });
        const parsed = parseEventLogs({ abi, logs, strict: false }) as unknown as Array<{
          eventName: string;
          args: Record<string, unknown>;
          blockNumber: bigint;
          transactionHash: string;
        }>;
        for (const l of parsed) await this.handleLog(l);
        this.lastBlock = to;
        from = to + 1n;
      }
    } catch (e) {
      console.warn('event poll', errText(e));
    } finally {
      this.polling = false;
    }
  }

  private async handleLog(l: { eventName: string; args: Record<string, unknown>; blockNumber: bigint; transactionHash: string }) {
    const a = l.args;
    const block = l.blockNumber;
    const tx = l.transactionHash;
    switch (l.eventName) {
      case 'Registered': {
        const player = a.player as Addr;
        const name = String(a.name ?? '');
        this.names.set(player.toLowerCase(), name);
        this.emit({ type: 'registered', player, name, block });
        break;
      }
      case 'Mined': {
        const player = a.player as Addr;
        this.emit({ type: 'mined', player, name: await this.nameOf(player), cevher: Number(a.cevher ?? 1), block });
        break;
      }
      case 'UpgradeResult': {
        const player = a.player as Addr;
        this.emit({
          type: 'upgrade',
          player,
          name: await this.nameOf(player),
          from: Number(a.fromLevel),
          to: Number(a.toLevel),
          success: Boolean(a.success),
          roll: Number(a.roll),
          odds: Number(a.odds),
          block,
          tx,
        });
        break;
      }
      case 'DuelResult': {
        const winner = a.winner as Addr;
        const loser = a.loser as Addr;
        this.emit({
          type: 'duel',
          winner,
          winnerName: await this.nameOf(winner),
          loser,
          loserName: await this.nameOf(loser),
          roll: Number(a.roll),
          block,
          tx,
        });
        break;
      }
      case 'TradeDone': {
        const pa = a.a as Addr;
        const pb = a.b as Addr;
        this.emit({ type: 'trade', a: pa, aName: await this.nameOf(pa), b: pb, bName: await this.nameOf(pb), cevher: Number(a.cevher ?? 0), block, tx });
        break;
      }
      default:
        break;
    }
  }
}
