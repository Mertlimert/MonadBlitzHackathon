import {
  createPublicClient,
  decodeErrorResult,
  defineChain,
  encodeFunctionData,
  formatEther,
  formatTransactionReceipt,
  http,
  keccak256,
  parseAbi,
  parseEther,
  parseEventLogs,
  parseGwei,
  type Abi,
  type Hex,
  type PublicClient,
  type TransactionReceipt,
} from 'viem';
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from 'viem/accounts';
import abiJson from './abi.json';
import type { Addr, Chain, DuelOutcome, GameEvent, GmKind, PlayerView, UpgradeResult, Verification } from './types';
import { duelRoll, upgradeRoll } from './verify';
import { EXPLORER, RULES, ZERO_ADDR } from './types';

/**
 * RealChain: talks to the Demirci contract (Monad testnet, or the local Monad-like Hardhat chain)
 * with a burner key kept in localStorage.
 *
 * Reads:  ONE shared `GET /api/state` poll (players + recent events, edge-cached on Vercel) so a hall
 *         full of phones on one Wi-Fi IP does not hammer the public RPC. Direct RPC reads are only
 *         a fallback for when that endpoint fails, plus fresh reads of the player's OWN record.
 * Writes: signed locally, broadcast raw to the RPC, with explicit tight gas limits (GAS_LIMITS).
 *
 * Monad specifics respected here:
 *  - fees are charged on the gas LIMIT -> explicit tight `gas` per call, no estimation
 *  - nonce kept locally and incremented synchronously
 *  - eth_getLogs is capped at 100-block ranges -> fallback log reads use <= LOG_WINDOW blocks
 */

const abi = abiJson as Abi;

// ─────────────────────────────────────────────────────────────────────────────
// GAS LIMITS — re-tune after the real Monad testnet measurement.
// Monad bills the gas LIMIT, so every call carries its own tight limit.
// Source: peak gasUsed on the local Hardhat chain (contracts/scripts/gas.js), rounded up,
// plus ~25k because Monad prices cold storage / account access higher than Ethereum.
//   register 113k · mine 51k (first) / 34k · startUpgrade 35k · settleUpgrade 31k
//   offerTrade 53k · acceptTrade 43k · cancelTrade 27k · challenge 107k · settleDuel 48k
// The GM calls hit a function that does not exist: no fallback, revert right after the
// 21k intrinsic cost + calldata, so a small limit is enough.
// In dev builds `window.__demirciGas` shows the highest gasUsed seen per call vs its limit.
// ─────────────────────────────────────────────────────────────────────────────
export const GAS_LIMITS = {
  register: 140_000n,
  mine: 80_000n,
  startUpgrade: 60_000n,
  settleUpgrade: 60_000n,
  offerTrade: 90_000n,
  acceptTrade: 90_000n,
  cancelTrade: 55_000n,
  challenge: 170_000n,
  settleDuel: 95_000n,
  gm: 35_000n,
} as const;
type GasKey = keyof typeof GAS_LIMITS;

const PK_KEY = 'demirci_burner_pk';
const CHAIN_ID = 10143;
const LOG_WINDOW = 90n; // < 100: Monad's eth_getLogs range cap
const STATE_WINDOW = 300n; // /api/state returns the logs of the last 300 blocks
const STATE_POLL_MS = 1500;
const FALLBACK_POLL_MS = 3000; // slower when we have to read the RPC directly
const STALE_PLAYERS_MS = 6000;
/** receipt / block polling against the RPC from the phone (keep it near one block, not faster) */
const RPC_POLL_MS = 400;
const MAX_FEE = parseGwei('200');
const MAX_PRIORITY_FEE = parseGwei('2');
/** Below this the wallet asks /api/fund for a refill (the endpoint itself refills under 0.06). */
const LOW_BALANCE = parseEther('0.05');
const FUND_THROTTLE_MS = 15_000;

const monadTestnet = defineChain({
  id: CHAIN_ID,
  name: 'Monad Testnet',
  nativeCurrency: { name: 'MON', symbol: 'MON', decimals: 18 },
  rpcUrls: { default: { http: ['https://testnet-rpc.monad.xyz'] } },
  blockExplorers: { default: { name: 'MonadScan', url: EXPLORER } },
  testnet: true,
});

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Contract custom errors -> plain Turkish for the player. */
const ERROR_TEXT: Record<string, (args: readonly unknown[]) => string> = {
  ZatenKayitli: () => 'Bu cüzdan zaten kayıtlı.',
  KayitYok: () => 'Kayıtlı oyuncu bulunamadı.',
  IsimGecersiz: () => 'İsim 1–24 bayt olmalı (Türkçe harfler 2 bayt sayılır).',
  TasHenuzHazirDegil: (a) => `Metin taşı henüz hazır değil (blok ${a[0]} bekleniyor).`,
  Mesgul: () => 'Bekleyen bir +basma ya da düello var, biraz bekle.',
  SeviyeSon: () => 'Kılıç zaten +9, daha ötesi yok.',
  CevherYetersiz: (a) => `Cevher yetmiyor: ${a[0]} lazım, sende ${a[1]}.`,
  BekleyenYok: () => 'Sonuçlanacak bekleyen işlem yok.',
  ZarBloguBekleniyor: (a) => `Zar bloğu (${a[0]}) henüz gelmedi.`,
  KendinleOlmaz: () => 'Kendinle olmaz.',
  DuelloBeklemesi: (a) => `Yeni düello için blok ${a[0]} bekleniyor.`,
  TeklifYok: () => 'Bu oyuncunun sana açık bir takas teklifi yok.',
};

/** Finds raw revert data anywhere in a viem error's cause chain. */
function revertData(e: unknown): Hex | undefined {
  let cur = e as { data?: unknown; cause?: unknown } | undefined;
  for (let i = 0; cur && i < 8; i++) {
    const d = cur.data as unknown;
    if (typeof d === 'string' && d.startsWith('0x') && d.length >= 10) return d as Hex;
    if (d && typeof d === 'object' && typeof (d as { data?: unknown }).data === 'string') {
      const dd = (d as { data: string }).data;
      if (dd.startsWith('0x') && dd.length >= 10) return dd as Hex;
    }
    cur = cur.cause as typeof cur;
  }
  return undefined;
}

/** Name of the contract error inside `e`, if it is one of ours. */
function contractErrorName(e: unknown): string | undefined {
  const data = revertData(e);
  if (!data) return undefined;
  try {
    return decodeErrorResult({ abi, data }).errorName;
  } catch {
    return undefined;
  }
}

function errText(e: unknown): string {
  const data = revertData(e);
  // RPC busy / timed out (no revert involved): plain Turkish instead of viem's English text
  if (!data && isBusy(e)) return BUSY_TEXT;
  if (data) {
    try {
      const d = decodeErrorResult({ abi, data });
      const f = ERROR_TEXT[d.errorName];
      if (f) return f((d.args ?? []) as readonly unknown[]);
      return d.errorName;
    } catch {
      /* not one of ours */
    }
  }
  const any = e as { shortMessage?: string; details?: string; message?: string; cause?: { reason?: string; shortMessage?: string } };
  return any?.cause?.reason || any?.shortMessage || any?.details || any?.message || String(e);
}

const BUSY_TEXT = 'Zincir bağlantısı şu an yoğun, işlem gönderilemedi. Birkaç saniye sonra tekrar dene.';

function chainOf(e: unknown): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  let cur = e as Record<string, unknown> | undefined;
  for (let i = 0; cur && i < 8; i++) {
    out.push(cur);
    cur = cur.cause as Record<string, unknown> | undefined;
  }
  return out;
}

/** The RPC (our /rpc proxy, or every upstream behind it) is overloaded / unreachable / timed out. */
function isBusy(e: unknown): boolean {
  return chainOf(e).some((c) => {
    const status = Number(c.status);
    return (
      status === 429 ||
      status >= 500 ||
      c.code === -32005 ||
      c.name === 'TimeoutError' ||
      /rate limit|yoğun|too many requests|failed to fetch|fetch failed|networkerror|load failed|timed out/i.test(String(c.message ?? c.shortMessage ?? ''))
    );
  });
}

function isUnsupported(e: unknown): boolean {
  return chainOf(e).some(
    (c) => c.code === -32601 || c.code === -32004 || /method not found|not supported|does not exist|unknown method|not available/i.test(String(c.message ?? '')),
  );
}

/** The node refused the tx outright (it was never accepted). */
function isRejection(e: unknown): boolean {
  return /nonce too low|nonce too high|insufficient funds|intrinsic gas|invalid|underpriced|exceeds block gas limit|max fee per gas less/i.test(errText(e));
}

/** Cuts a name to at most `max` UTF-8 bytes without splitting a character. */
function clipBytes(s: string, max: number): string {
  const enc = new TextEncoder();
  let out = '';
  for (const ch of s) {
    if (enc.encode(out + ch).length > max) break;
    out += ch;
  }
  return out;
}

/** One contract event, whether it came from /api/state (JSON) or straight from eth_getLogs. */
interface RawEvent {
  name: string;
  args: Record<string, unknown>;
  block: bigint;
  tx: string;
  logIndex: number;
}

interface ApiState {
  block: string;
  players: Array<Record<string, unknown>>;
  events: Array<{ name: string; args: Record<string, unknown>; block: string; tx: string; logIndex: number }>;
}

const lc = (a: unknown) => String(a ?? '').toLowerCase();

interface FundError {
  status: number;
  text: string;
}

export class RealChain implements Chain {
  readonly isMock = false;
  /** Optional progress hook for the loading screen ("Cüzdan fonlanıyor…"). */
  onStatus: ((text: string) => void) | undefined;

  private client: PublicClient;
  private account!: PrivateKeyAccount;
  private nonce = 0;
  private listeners = new Set<(e: GameEvent) => void>();

  // shared read model (fed by /api/state, or by the RPC fallback)
  private players = new Map<string, PlayerView>();
  private playersAt = 0;
  /** head block the current player snapshot was taken at */
  private playersHead = 0n;
  /** block of our latest mined transaction: a snapshot older than this misses our own effects */
  private lastTxBlock = 0n;
  private names = new Map<string, string>();
  private seen = new Map<string, bigint>(); // tx:logIndex -> block (event de-duplication)
  private primed = false; // false until the first snapshot: never replay old events on load
  private lastPollAt = 0;
  private lastLogBlock = 0n; // RPC fallback: last block whose logs we have read
  private polling = false;
  private apiOk = false;
  /** our own record from a direct read / our own receipt, newer than an edge-cached snapshot */
  private meFresh: { view: PlayerView; block: bigint } | null = null;

  // block clock
  private head = 0n;
  private headAt = 0; // performance.now() when `head` was first seen
  private anchor: { h: bigint; t: number } | null = null;
  private blockMs: number = RULES.blockMs;
  private cooldownBlocks = BigInt(RULES.mineCooldownBlocks);

  // wallet upkeep
  private roomKey: string | null = null;
  private balanceEst = 0n;
  private lastFundAt = -Infinity;
  private gasSeen: Record<string, { used: number; limit: number }> = {};

  // our own long-running actions (so the upkeep does not settle them under our feet)
  private acting = 0;
  private settlingLeftover = false;

  /** undefined = not tried yet; false = the RPC does not support eth_sendRawTransactionSync */
  private syncOk: boolean | undefined;
  /** shown to the player when the RPC is busy and a send is being retried */
  onBusy: ((text: string) => void) | undefined;

  /** dice blocks seen in UpgradeStarted / DuelStarted events (for "kanıtı doğrula") */
  private upgradeTargets = new Map<string, bigint>();
  private duelTargets = new Map<string, bigint>();

  private oddsCache: number[] | null = null;
  private costsCache: number[] | null = null;

  constructor(
    private contract: Addr,
    rpcUrl: string,
  ) {
    this.client = createPublicClient({
      chain: monadTestnet,
      // batch: calls made in the same tick travel as one HTTP request to the server's /rpc proxy
      transport: http(rpcUrl, { retryCount: 1, timeout: 15_000, batch: true }),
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
    this.roomKey = new URLSearchParams(location.search).get('k');
    const address = this.account.address;

    let balance = await this.client.getBalance({ address }).catch(() => 0n);
    if (balance < LOW_BALANCE) {
      this.onStatus?.(`Cüzdan fonlanıyor… ${address.slice(0, 8)}…${address.slice(-4)}`);
      const before = balance;
      let fundErr: FundError | null = null;
      const ask = () => void this.requestFund(true).then((e) => (fundErr = e));
      ask();
      const t0 = Date.now();
      for (let i = 1; ; i++) {
        await sleep(1000);
        balance = await this.client.getBalance({ address }).catch(() => balance);
        if (balance >= LOW_BALANCE || balance > before) break;
        // had some gas already and the treasury did not answer: play on, refill later
        if (balance > 0n && Date.now() - t0 > 12_000) break;
        const err = fundErr as FundError | null;
        if (balance === 0n && err) {
          // waiting will not help: room key wrong, per-wallet limit reached, no treasury key
          if (err.status === 403 || err.status === 429 || err.status === 500) {
            throw new Error(`Cüzdan fonlanamadı: ${err.text}. Görevliye haber ver ya da sayfayı yenile.`);
          }
          this.onStatus?.(`Cüzdan fonlanıyor… (kasa yanıt vermedi: ${err.text}, yeniden deneniyor)`);
        }
        if (balance === 0n && Date.now() - t0 > 45_000) {
          throw new Error(`Cüzdan fonlanamadı${err ? ` (${err.text})` : ''}. Sayfayı yenile ya da biraz sonra tekrar dene.`);
        }
        if (i % 8 === 0) ask();
      }
    }
    this.balanceEst = balance;

    // a busy RPC at startup must not leave the player on an error screen: retry quietly
    let nonce = 0;
    let head = 0n;
    let cooldown: bigint = BigInt(RULES.mineCooldownBlocks);
    for (let attempt = 0; ; attempt++) {
      try {
        [nonce, head, cooldown] = await Promise.all([
          this.client.getTransactionCount({ address, blockTag: 'pending' }),
          this.client.getBlockNumber({ cacheTime: 0 }),
          this.read<bigint>('MINE_COOLDOWN').catch(() => BigInt(RULES.mineCooldownBlocks)),
        ]);
        break;
      } catch (e) {
        if (attempt >= 6) throw isBusy(e) ? new Error(BUSY_TEXT) : e;
        this.onStatus?.('Zincir bağlantısı yoğun, yeniden deneniyor…');
        await sleep(1500 + attempt * 700);
      }
    }
    this.nonce = nonce;
    this.cooldownBlocks = BigInt(cooldown);
    this.noteHead(head);
    await this.measureBlockTime(head);
    this.lastLogBlock = head;

    if (import.meta.env.DEV) {
      (window as unknown as { __demirciGas: unknown }).__demirciGas = this.gasSeen;
      (window as unknown as { __demirciChain: unknown }).__demirciChain = this;
    }

    // first snapshot primes the event de-duplication without replaying history
    await this.poll();
    const loop = async () => {
      await this.poll();
      window.setTimeout(() => void loop(), this.apiOk ? STATE_POLL_MS : FALLBACK_POLL_MS);
    };
    window.setTimeout(() => void loop(), STATE_POLL_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void this.poll();
    });
  }

  me(): Addr {
    return this.account.address;
  }

  /** POST /api/fund with the room key from the page URL (?k=...). Throttled unless forced. Returns the refusal, if any. */
  private async requestFund(force = false): Promise<FundError | null> {
    const now = Date.now();
    if (!force && now - this.lastFundAt < FUND_THROTTLE_MS) return null;
    this.lastFundAt = now;
    try {
      const body: Record<string, string> = { address: this.account.address };
      if (this.roomKey) body.k = this.roomKey;
      const r = await fetch('/api/fund', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (r.ok) return null;
      const raw = await r.text().catch(() => '');
      let text = `HTTP ${r.status}`;
      try {
        text = String((JSON.parse(raw) as { error?: string }).error || text);
      } catch {
        /* not JSON */
      }
      console.warn('fon isteği reddedildi', r.status, raw);
      return { status: r.status, text };
    } catch (e) {
      console.warn('fon isteği gönderilemedi', e);
      return { status: 0, text: 'sunucuya ulaşılamadı' };
    }
  }

  /** After each tx: track the balance locally, read it for real only when it looks low. */
  private async upkeepBalance(spent: bigint): Promise<void> {
    this.balanceEst -= spent;
    if (this.balanceEst >= LOW_BALANCE) return;
    const real = await this.client.getBalance({ address: this.account.address }).catch(() => null);
    if (real === null) return;
    this.balanceEst = real;
    if (real < LOW_BALANCE && Date.now() - this.lastFundAt >= FUND_THROTTLE_MS) {
      console.info(`bakiye düşük (${formatEther(real)} MON), yeniden fon isteniyor`);
      await this.requestFund();
      // re-read soon so a successful refill is noticed
      window.setTimeout(() => {
        void this.client
          .getBalance({ address: this.account.address })
          .then((b) => (this.balanceEst = b))
          .catch(() => undefined);
      }, 3000);
    }
  }

  // ---- block clock ----------------------------------------------------------

  private noteHead(h: bigint): void {
    if (h <= this.head) return;
    const t = performance.now();
    this.head = h;
    this.headAt = t;
    // wall-clock refinement once we have seen a long enough stretch of blocks
    if (!this.anchor) this.anchor = { h, t };
    else if (h - this.anchor.h >= 150n) {
      const ms = (t - this.anchor.t) / Number(h - this.anchor.h);
      if (ms > 50 && ms < 5000) this.blockMs = ms;
      this.anchor = { h, t };
    }
  }

  /**
   * Startup measurement of the block time: average over the last ~100 block timestamps
   * (second resolution: ±1 s over 100 blocks is ±10 ms per block). If timestamps are
   * clamped (e.g. a local chain forcing +1 s per block) the wall-clock refinement in
   * noteHead takes over after ~150 blocks.
   */
  private async measureBlockTime(head: bigint): Promise<void> {
    const span = head > 100n ? 100n : head;
    if (span < 10n) return;
    try {
      const [a, b] = await Promise.all([
        this.client.getBlock({ blockNumber: head - span }),
        this.client.getBlock({ blockNumber: head }),
      ]);
      const ms = (Number(b.timestamp - a.timestamp) * 1000) / Number(span);
      if (ms >= 100 && ms <= 5000) this.blockMs = ms;
    } catch (e) {
      console.warn('blok süresi ölçülemedi', errText(e));
    }
    console.info(`blok süresi ≈ ${Math.round(this.blockMs)} ms, maden bekleme ${this.cooldownBlocks} blok`);
  }

  /** Current head, extrapolated a little from the last sighting (capped: stays conservative). */
  private headEstimate(): number {
    const ahead = Math.min(2, Math.max(0, (performance.now() - this.headAt) / this.blockMs));
    return Number(this.head) + ahead;
  }

  // ---- tx plumbing --------------------------------------------------------

  private read<T>(functionName: string, args: unknown[] = []): Promise<T> {
    return this.client.readContract({ address: this.contract, abi, functionName, args }) as Promise<T>;
  }

  /** eth_call the same calldata first so a revert costs nothing and gives a reason. */
  private async simulate(data: Hex): Promise<Hex | undefined> {
    const r = await this.client.call({ account: this.account.address, to: this.contract, data });
    return r.data;
  }

  /** Sign locally, broadcast raw, wait for the receipt. Does NOT throw on revert. */
  private async sendRaw(data: Hex, key: GasKey): Promise<TransactionReceipt> {
    const gas = GAS_LIMITS[key];
    const nonce = this.nonce++; // synchronous increment: safe for back-to-back sends
    let receipt: TransactionReceipt;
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
      receipt = await this.broadcast(raw);
    } catch (e) {
      // resync the local nonce, the tx may never have made it
      this.nonce = await this.client
        .getTransactionCount({ address: this.account.address, blockTag: 'pending' })
        .catch(() => nonce);
      if (isBusy(e)) throw new Error(BUSY_TEXT);
      const low = /insufficient funds|balance/i.test(errText(e));
      if (low) void this.requestFund();
      throw new Error(low ? 'Cüzdanda gas kalmadı, yeniden fonlanıyor… birazdan tekrar dene.' : errText(e));
    }
    this.noteHead(receipt.blockNumber);
    if (receipt.blockNumber > this.lastTxBlock) this.lastTxBlock = receipt.blockNumber;
    const used = Number(receipt.gasUsed);
    const prev = this.gasSeen[key];
    if (!prev || used > prev.used) this.gasSeen[key] = { used, limit: Number(gas) };
    if (used > Number(gas) * 0.9) console.warn(`gas limiti sınırda: ${key} ${used}/${gas}`);
    // Monad bills the limit, not the usage
    void this.upkeepBalance(gas * (receipt.effectiveGasPrice ?? MAX_FEE));
    return receipt;
  }

  /**
   * Fewest calls per transaction: eth_sendRawTransactionSync returns the receipt in ONE call.
   * If the RPC does not know it, fall back to send + receipt polling (about once per block).
   * The RPC being busy (429 / all upstreams down) gets one quiet retry of the SAME signed tx
   * (same hash, so a double send is harmless), then a plain-Turkish error.
   */
  private async broadcast(raw: Hex): Promise<TransactionReceipt> {
    const hash = keccak256(raw);
    for (let attempt = 0; ; attempt++) {
      try {
        if (this.syncOk !== false) {
          try {
            const r = await this.client.request(
              { method: 'eth_sendRawTransactionSync' as 'eth_sendRawTransaction', params: [raw] },
              { retryCount: 0 },
            );
            this.syncOk = true;
            return formatTransactionReceipt(r as unknown as Parameters<typeof formatTransactionReceipt>[0]);
          } catch (e) {
            if (isUnsupported(e)) {
              this.syncOk = false;
              console.info('eth_sendRawTransactionSync yok, makbuz yoklamaya geçildi');
            } else if (isRejection(e) && attempt === 0) {
              throw e; // never accepted: nonce / funds / invalid
            }
            // otherwise it may or may not be in: (re)send the same tx and wait for its receipt
          }
        }
        try {
          await this.client.request({ method: 'eth_sendRawTransaction', params: [raw] });
        } catch (e) {
          // a retry of a tx that already went in answers "already known" / "nonce too low"
          if (!(attempt > 0 || this.syncOk !== false) || !/already known|known transaction|nonce too low/i.test(errText(e))) throw e;
        }
        // A hall of phones shares the server's upstream quota: poll about once per block.
        return await this.client.waitForTransactionReceipt({ hash, pollingInterval: RPC_POLL_MS, timeout: 30_000 });
      } catch (e) {
        if (attempt === 0 && isBusy(e)) {
          this.onBusy?.(BUSY_TEXT + ' Bir kez daha deneniyor…');
          await sleep(1500 + Math.random() * 1000);
          continue;
        }
        throw e;
      }
    }
  }

  private async tx(functionName: GasKey, args: unknown[], simulate = true): Promise<TransactionReceipt> {
    const data = encodeFunctionData({ abi, functionName, args });
    if (simulate) {
      try {
        await this.simulate(data);
      } catch (e) {
        const err = new Error(errText(e)) as Error & { contractError?: string };
        err.contractError = contractErrorName(e);
        throw err;
      }
    }
    const receipt = await this.sendRaw(data, functionName);
    if (receipt.status !== 'success') {
      // not pre-checked: ask the chain now why it would fail, for a readable message
      if (!simulate) {
        try {
          await this.simulate(data);
        } catch (e) {
          const err = new Error(errText(e)) as Error & { contractError?: string };
          err.contractError = contractErrorName(e);
          throw err;
        }
      }
      throw new Error(`İşlem zincirde geri çevrildi (${functionName})`);
    }
    return receipt;
  }

  private events(receipt: TransactionReceipt, eventName: string): Array<{ args: Record<string, unknown> }> {
    return parseEventLogs({ abi, logs: receipt.logs, eventName, strict: false }) as unknown as Array<{
      args: Record<string, unknown>;
    }>;
  }

  private async waitForBlock(target: bigint): Promise<void> {
    // sleep out the expected time first instead of polling the RPC every block
    const ahead = Number(target) - this.headEstimate();
    if (ahead > 0) await sleep(Math.min(20_000, ahead * this.blockMs + 80));
    for (let i = 0; i < 300; i++) {
      const head = await this.client.getBlockNumber({ cacheTime: 0 });
      this.noteHead(head);
      if (head >= target) return;
      await sleep(Math.min(RPC_POLL_MS, Math.max(200, this.blockMs * 0.9)));
    }
    throw new Error('Zincir ilerlemiyor (blok gelmedi)');
  }

  // ---- views --------------------------------------------------------------

  /** Contract PlayerView order: addr, name, level, best, cevher, wins, losses, burns, pendingBlock, lastMineBlock, duelId, tradeTo, tradeCevher */
  private toView(raw: unknown): PlayerView | null {
    if (!raw) return null;
    const r = raw as Record<string | number, unknown>;
    const g = (k: string, i: number) => (r[k] !== undefined ? r[k] : r[i]);
    const name = String(g('name', 1) ?? '');
    if (!name) return null;
    const addr = String(g('addr', 0)) as Addr;
    this.names.set(addr.toLowerCase(), name);
    const big = (v: unknown) => BigInt((v as string | number | bigint | undefined) ?? 0);
    return {
      addr,
      name,
      level: Number(g('level', 2) ?? 0),
      best: Number(g('best', 3) ?? 0),
      cevher: Number(g('cevher', 4) ?? 0),
      wins: Number(g('wins', 5) ?? 0),
      losses: Number(g('losses', 6) ?? 0),
      burns: Number(g('burns', 7) ?? 0),
      pendingBlock: big(g('pendingBlock', 8)),
      lastMineBlock: big(g('lastMineBlock', 9)),
      duelId: big(g('duelId', 10)),
      tradeTo: (String(g('tradeTo', 11) ?? ZERO_ADDR) || ZERO_ADDR) as Addr,
      tradeCevher: Number(g('tradeCevher', 12) ?? 0),
    };
  }

  private setMeLocal(v: PlayerView, block: bigint): void {
    this.players.set(v.addr.toLowerCase(), v);
    this.meFresh = { view: v, block };
  }

  private setPlayers(list: PlayerView[], head: bigint = this.head): void {
    this.playersHead = head;
    const m = new Map<string, PlayerView>();
    for (const p of list) m.set(p.addr.toLowerCase(), p);
    this.players = m;
    this.playersAt = performance.now();
  }

  private async getPlayerRpc(addr: Addr): Promise<PlayerView | null> {
    const at = this.head;
    const v = this.toView(await this.read('getPlayer', [addr]));
    if (v) this.players.set(addr.toLowerCase(), v);
    if (v && addr.toLowerCase() === this.me().toLowerCase()) this.meFresh = { view: v, block: at };
    return v;
  }

  private async getPlayersRpc(): Promise<PlayerView[]> {
    const out: PlayerView[] = [];
    const count = Number(await this.read<bigint>('playerCount'));
    const PAGE = 100;
    for (let off = 0; off < count; off += PAGE) {
      const arr = await this.read<unknown[]>('getPlayers', [BigInt(off), BigInt(PAGE)]);
      for (const item of arr) {
        const v = this.toView(item);
        if (v) out.push(v);
      }
    }
    return out;
  }

  /** The player's OWN record is always read fresh from the RPC; others come from the shared snapshot. */
  async getPlayer(addr: Addr): Promise<PlayerView | null> {
    const k = addr.toLowerCase();
    const snapshotOk = performance.now() - this.playersAt < STALE_PLAYERS_MS && this.playersHead >= this.lastTxBlock;
    // a snapshot taken after our latest tx already contains its effects, so it serves our own record too
    if (snapshotOk) {
      const hit = this.players.get(k);
      if (hit) return hit;
    }
    if (k === this.me().toLowerCase() && this.meFresh && this.meFresh.block >= this.lastTxBlock) return this.meFresh.view;
    try {
      return await this.getPlayerRpc(addr);
    } catch (e) {
      console.warn('getPlayer', errText(e));
      return this.players.get(k) ?? null;
    }
  }

  async getPlayers(): Promise<PlayerView[]> {
    if (performance.now() - this.playersAt >= STALE_PLAYERS_MS) {
      try {
        this.setPlayers(await this.getPlayersRpc());
      } catch (e) {
        console.warn('getPlayers', errText(e));
      }
    }
    return [...this.players.values()];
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
    return Number(this.cooldownBlocks) * this.blockMs;
  }

  /**
   * The contract accepts mine() when block.number >= lastMineBlock + MINE_COOLDOWN.
   * We wait until the chain HEAD itself has reached that block (one block of slack, so the
   * eth_call pre-check sees it too), using the measured block time for the countdown.
   */
  mineWaitMs(lastMineBlock: bigint): number {
    if (lastMineBlock === 0n) return 0;
    const ready = Number(lastMineBlock + this.cooldownBlocks);
    const left = ready - this.headEstimate();
    return left <= 0 ? 0 : left * this.blockMs + 120;
  }

  // ---- actions ------------------------------------------------------------

  async register(name: string): Promise<void> {
    const clean = clipBytes(name.trim(), 24);
    await this.tx('register', [clean]);
    this.names.set(this.me().toLowerCase(), clean);
  }

  async mine(): Promise<{ cevher: number; tx: string; block: bigint }> {
    // the most frequent action: no eth_call pre-check (the UI already waits out the cooldown);
    // on a revert tx() asks for the reason afterwards
    const receipt = await this.tx('mine', [], false);
    const ev = this.events(receipt, 'Mined')[0];
    const total = Number(ev?.args.cevher ?? 0);
    // The Mined event carries the NEW TOTAL. The amount gained is mineYield(level) = level + 1;
    // mining never changes the level, so the level from the latest snapshot is exact.
    const myLevel = this.players.get(this.me().toLowerCase())?.level ?? 0;
    const gained = myLevel + 1;
    const mine = this.players.get(this.me().toLowerCase());
    if (mine) this.setMeLocal({ ...mine, cevher: total || mine.cevher + gained, lastMineBlock: receipt.blockNumber }, receipt.blockNumber);
    return { cevher: gained, tx: receipt.transactionHash, block: receipt.blockNumber };
  }

  /** Looks up an UpgradeResult somebody else already wrote for us (settleUpgrade is public). */
  private async findUpgradeResult(target: bigint): Promise<{ args: Record<string, unknown>; blockNumber: bigint; transactionHash: string } | null> {
    const head = await this.client.getBlockNumber({ cacheTime: 0 });
    const logs = await this.client.getLogs({ address: this.contract, fromBlock: target, toBlock: head < target + LOG_WINDOW ? head : target + LOG_WINDOW });
    const parsed = parseEventLogs({ abi, logs, eventName: 'UpgradeResult', strict: false }) as unknown as Array<{
      args: Record<string, unknown>;
      blockNumber: bigint;
      transactionHash: string;
    }>;
    return parsed.find((l) => lc(l.args.player) === lc(this.me())) ?? null;
  }

  async upgrade(): Promise<UpgradeResult> {
    this.acting++;
    try {
      const start = await this.tx('startUpgrade', []);
      this.ingestReceipt(start);
      const started = this.events(start, 'UpgradeStarted')[0];
      const target = BigInt((started?.args.targetBlock as bigint | undefined) ?? start.blockNumber + 1n);
      // settleUpgrade needs block.number > target; wait until the head is past it so the
      // eth_call pre-check agrees as well.
      await this.waitForBlock(target + 1n);

      let receipt: TransactionReceipt | undefined;
      let ev: { args: Record<string, unknown> } | undefined;
      for (let attempt = 0; attempt < 6 && !ev; attempt++) {
        try {
          receipt = await this.tx('settleUpgrade', [this.me()]);
          ev = this.events(receipt, 'UpgradeResult')[0];
        } catch (e) {
          if ((e as { contractError?: string }).contractError === 'BekleyenYok') {
            // somebody else settled it first: read their result
            const found = await this.findUpgradeResult(target);
            if (found) {
              ev = found;
              break;
            }
          }
          if (attempt === 5) throw e;
          // rides out a short busy spell of the RPC instead of failing in ~1 s
          await sleep(Math.max(1500, this.blockMs) + Math.random() * 500);
        }
      }
      if (!ev) throw new Error('UpgradeResult olayı bulunamadı');
      const res: UpgradeResult = {
        success: Boolean(ev.args.success),
        from: Number(ev.args.fromLevel),
        to: Number(ev.args.toLevel),
        roll: Number(ev.args.roll),
        odds: Number(ev.args.odds),
        // the dice block: anyone can check rollFor(blockhash(block), player) == roll
        block: target,
        tx: receipt?.transactionHash ?? (ev as { transactionHash?: string }).transactionHash ?? '',
      };
      const mine = this.players.get(this.me().toLowerCase());
      if (mine) this.setMeLocal({ ...mine, level: res.to, pendingBlock: 0n }, receipt?.blockNumber ?? this.head);
      return res;
    } finally {
      this.acting--;
    }
  }

  async challenge(opponent: Addr): Promise<DuelOutcome> {
    this.acting++;
    try {
      const start = await this.tx('challenge', [opponent]);
      const started = this.events(start, 'DuelStarted')[0];
      if (!started) throw new Error('DuelStarted olayı bulunamadı');
      const duelId = BigInt(started.args.duelId as bigint);
      const target = BigInt(started.args.targetBlock as bigint);
      // tell the game right away (fight animation, /ws broadcast); the poll later de-duplicates it
      this.ingestReceipt(start);
      await this.waitForBlock(target + 1n);

      let ev: { args: Record<string, unknown> } | undefined;
      let tx = '';
      for (let attempt = 0; attempt < 6 && !ev; attempt++) {
        try {
          const receipt = await this.tx('settleDuel', [duelId]);
          ev = this.events(receipt, 'DuelResult')[0];
          tx = receipt.transactionHash;
        } catch (e) {
          if ((e as { contractError?: string }).contractError === 'BekleyenYok') {
            const found = await this.findDuelResult(duelId, target);
            if (found) {
              ev = found;
              tx = found.transactionHash;
              break;
            }
          }
          if (attempt === 5) throw e;
          // rides out a short busy spell of the RPC instead of failing in ~1 s
          await sleep(Math.max(1500, this.blockMs) + Math.random() * 500);
        }
      }
      if (!ev) throw new Error('DuelResult olayı bulunamadı');
      return { won: lc(ev.args.winner) === lc(this.me()), roll: Number(ev.args.roll), tx, duelId, targetBlock: target };
    } finally {
      this.acting--;
    }
  }

  private async findDuelResult(duelId: bigint, target: bigint) {
    const head = await this.client.getBlockNumber({ cacheTime: 0 });
    const logs = await this.client.getLogs({ address: this.contract, fromBlock: target, toBlock: head < target + LOG_WINDOW ? head : target + LOG_WINDOW });
    const parsed = parseEventLogs({ abi, logs, eventName: 'DuelResult', strict: false }) as unknown as Array<{
      args: Record<string, unknown>;
      transactionHash: string;
    }>;
    return parsed.find((l) => BigInt(l.args.duelId as bigint) === duelId) ?? null;
  }

  async offerTrade(to: Addr, cevher: number): Promise<void> {
    await this.tx('offerTrade', [to, cevher]);
  }

  async acceptTrade(from: Addr): Promise<void> {
    await this.tx('acceptTrade', [from]);
  }

  async cancelTrade(): Promise<void> {
    await this.tx('cancelTrade', []);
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
        reason: 'Kontratta "gmGrant" diye bir fonksiyon yok. Kılıç seviyesi yalnızca demircide, zincirin attığı zarla değişir.',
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
      const receipt = await this.sendRaw(c.data, 'gm');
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

  // ---- "kanıtı doğrula" ---------------------------------------------------------

  private async diceBlock(n: bigint): Promise<`0x${string}`> {
    const b = await this.client.getBlock({ blockNumber: n });
    if (!b.hash) throw new Error(`Blok ${n} bulunamadı`);
    return b.hash;
  }

  async verifyUpgrade(q: { player: Addr; targetBlock: bigint; roll?: number; odds?: number }): Promise<Verification> {
    const blockHash = await this.diceBlock(q.targetBlock);
    const roll = upgradeRoll(blockHash, q.player);
    const contractRoll = await this.read<number | bigint>('rollFor', [blockHash, q.player]).then(Number).catch(() => undefined);
    const matches = (q.roll === undefined || q.roll === roll) && (contractRoll === undefined || contractRoll === roll);
    return { blockNumber: q.targetBlock, blockHash, roll, expected: q.roll, contractRoll, odds: q.odds, matches };
  }

  async verifyDuel(q: { duelId: bigint; targetBlock: bigint; roll?: number }): Promise<Verification> {
    const blockHash = await this.diceBlock(q.targetBlock);
    const roll = duelRoll(blockHash, q.duelId);
    return { blockNumber: q.targetBlock, blockHash, roll, expected: q.roll, matches: q.roll === undefined || q.roll === roll };
  }

  /** Our own receipt's events go through the same de-duplicated path as the poll (so they fire once, now). */
  private ingestReceipt(receipt: TransactionReceipt): void {
    const parsed = parseEventLogs({ abi, logs: receipt.logs, strict: false }) as unknown as Array<{
      eventName: string;
      args: Record<string, unknown>;
      blockNumber: bigint;
      transactionHash: string;
      logIndex: number;
    }>;
    this.ingest(
      parsed.map((l) => ({ name: l.eventName, args: l.args, block: l.blockNumber, tx: l.transactionHash, logIndex: Number(l.logIndex) })),
      receipt.blockNumber,
    );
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

  private nameOf(addr: unknown): string {
    const a = String(addr ?? '');
    return this.names.get(a.toLowerCase()) ?? `${a.slice(0, 6)}…${a.slice(-4)}`;
  }

  /** One poll: the shared endpoint first, direct RPC only if it fails. */
  private async poll(): Promise<void> {
    if (this.polling) return;
    if (document.hidden && this.primed) return; // phone in the pocket: do not spend the hall's bandwidth
    this.polling = true;
    // back from a long sleep: take the new snapshot as the baseline instead of replaying it
    if (this.primed && performance.now() - this.lastPollAt > 12_000) this.primed = false;
    try {
      try {
        await this.pollApi();
        this.apiOk = true;
      } catch (e) {
        if (this.apiOk) console.warn('/api/state okunamadı, doğrudan RPC’ye geçiliyor', e);
        this.apiOk = false;
        await this.pollRpc();
      }
      this.lastPollAt = performance.now();
      this.primed = true;
      void this.settleLeftovers();
    } catch (e) {
      console.warn('poll', errText(e));
    } finally {
      this.polling = false;
    }
  }

  private async pollApi(): Promise<void> {
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 5000);
    let j: ApiState;
    try {
      const r = await fetch('/api/state', { signal: ctrl.signal, headers: { accept: 'application/json' } });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      j = (await r.json()) as ApiState;
    } finally {
      window.clearTimeout(timer);
    }
    if (!j || !Array.isArray(j.players) || !Array.isArray(j.events) || j.block === undefined) throw new Error('beklenmedik /api/state cevabı');
    const head = BigInt(j.block);
    this.noteHead(head);
    const list: PlayerView[] = [];
    for (const raw of j.players) {
      const v = this.toView(raw);
      if (v) list.push(v);
    }
    this.setPlayers(list, head);
    // keep our own fresher copy if the (edge-cached) snapshot is older than it
    if (this.meFresh && this.meFresh.block > head) this.players.set(this.me().toLowerCase(), this.meFresh.view);
    this.ingest(
      j.events.map((e) => ({ name: e.name, args: e.args ?? {}, block: BigInt(e.block), tx: e.tx, logIndex: Number(e.logIndex) })),
      head,
    );
    if (head > this.lastLogBlock) this.lastLogBlock = head;
  }

  private async pollRpc(): Promise<void> {
    const head = await this.client.getBlockNumber({ cacheTime: 0 });
    this.noteHead(head);
    this.setPlayers(await this.getPlayersRpc());
    let from = this.lastLogBlock + 1n;
    if (!this.primed || head - from > STATE_WINDOW) from = head > STATE_WINDOW ? head - STATE_WINDOW + 1n : 0n;
    const out: RawEvent[] = [];
    while (from <= head) {
      const to = from + LOG_WINDOW - 1n < head ? from + LOG_WINDOW - 1n : head;
      const logs = await this.client.getLogs({ address: this.contract, fromBlock: from, toBlock: to });
      const parsed = parseEventLogs({ abi, logs, strict: false }) as unknown as Array<{
        eventName: string;
        args: Record<string, unknown>;
        blockNumber: bigint;
        transactionHash: string;
        logIndex: number;
      }>;
      for (const l of parsed) out.push({ name: l.eventName, args: l.args, block: l.blockNumber, tx: l.transactionHash, logIndex: Number(l.logIndex) });
      this.lastLogBlock = to;
      from = to + 1n;
    }
    this.ingest(out, head);
  }

  /** De-duplicates by tx + logIndex; on the very first snapshot only records, never replays. */
  private ingest(events: RawEvent[], head: bigint): void {
    events.sort((a, b) => (a.block === b.block ? a.logIndex - b.logIndex : a.block < b.block ? -1 : 1));
    for (const ev of events) {
      const key = `${ev.tx}:${ev.logIndex}`;
      if (this.seen.has(key)) continue;
      this.seen.set(key, ev.block);
      if (ev.name === 'Registered') this.names.set(lc(ev.args.player), String(ev.args.name ?? ''));
      if (ev.name === 'UpgradeStarted') this.upgradeTargets.set(lc(ev.args.player), BigInt(ev.args.targetBlock as bigint));
      if (ev.name === 'DuelStarted') this.duelTargets.set(String(ev.args.duelId), BigInt(ev.args.targetBlock as bigint));
      if (this.primed) this.handle(ev);
    }
    if (this.seen.size > 2000) {
      const cut = head - STATE_WINDOW - 100n;
      for (const [k, b] of this.seen) if (b < cut) this.seen.delete(k);
    }
  }

  private handle(ev: RawEvent): void {
    const a = ev.args;
    const block = ev.block;
    const tx = ev.tx;
    switch (ev.name) {
      case 'Registered':
        this.emit({ type: 'registered', player: a.player as Addr, name: String(a.name ?? ''), block });
        break;
      case 'Mined': {
        // event carries the new total; the gain is mineYield(level) = level + 1
        const player = a.player as Addr;
        const level = this.players.get(lc(player))?.level ?? 0;
        this.emit({ type: 'mined', player, name: this.nameOf(player), cevher: level + 1, block });
        break;
      }
      case 'UpgradeResult':
        this.emit({
          type: 'upgrade',
          player: a.player as Addr,
          name: this.nameOf(a.player),
          from: Number(a.fromLevel),
          to: Number(a.toLevel),
          success: a.success === true || a.success === 'true',
          roll: Number(a.roll),
          odds: Number(a.odds),
          block,
          tx,
          targetBlock: this.upgradeTargets.get(lc(a.player)),
        });
        break;
      case 'DuelStarted':
        this.emit({
          type: 'duelStart',
          duelId: BigInt(a.duelId as bigint),
          challenger: a.challenger as Addr,
          challengerName: this.nameOf(a.challenger),
          opponent: a.opponent as Addr,
          opponentName: this.nameOf(a.opponent),
          targetBlock: BigInt(a.targetBlock as bigint),
          block,
          tx,
        });
        break;
      case 'DuelResult':
        this.emit({
          type: 'duel',
          winner: a.winner as Addr,
          winnerName: this.nameOf(a.winner),
          loser: a.loser as Addr,
          loserName: this.nameOf(a.loser),
          roll: Number(a.roll),
          block,
          tx,
          duelId: BigInt(a.duelId as bigint),
          targetBlock: this.duelTargets.get(String(a.duelId)),
        });
        break;
      case 'TradeOffered':
        this.emit({ type: 'offer', from: a.from as Addr, fromName: this.nameOf(a.from), to: a.to as Addr, toName: this.nameOf(a.to), cevher: Number(a.cevher ?? 0), block, tx });
        break;
      case 'TradeDone':
        this.emit({ type: 'trade', a: a.a as Addr, aName: this.nameOf(a.a), b: a.b as Addr, bName: this.nameOf(a.b), cevher: Number(a.cevher ?? 0), block, tx });
        break;
      default:
        break;
    }
  }

  /**
   * settleUpgrade / settleDuel are public. If a +basma or a duel of ours was left open (tab
   * closed mid-way, or the challenger vanished), settle it so we are not stuck as "busy".
   */
  private async settleLeftovers(): Promise<void> {
    if (this.acting > 0 || this.settlingLeftover) return;
    const me = this.players.get(this.me().toLowerCase());
    if (!me || (me.pendingBlock === 0n && me.duelId === 0n)) return;
    this.settlingLeftover = true;
    try {
      const head = BigInt(Math.floor(this.headEstimate()));
      if (me.pendingBlock > 0n && head > me.pendingBlock + 3n) {
        await this.tx('settleUpgrade', [me.addr]).catch((e) => console.info('bekleyen +basma kapatılamadı:', errText(e)));
      }
      if (me.duelId > 0n) {
        // the challenged side settles too (the contract lets anyone): whoever is first wins the race,
        // the other one's eth_call pre-check sees BekleyenYok and sends nothing
        let target = this.duelTargets.get(String(me.duelId));
        if (target === undefined) {
          const d = (await this.read<readonly [Addr, Addr, bigint]>('duels', [me.duelId])) as readonly [Addr, Addr, bigint];
          target = BigInt(d[2]);
        }
        if (target > 0n && head > target) {
          await this.tx('settleDuel', [me.duelId]).catch((e) => console.info('bekleyen düello kapatılamadı:', errText(e)));
        }
      }
    } catch (e) {
      console.info('settleLeftovers', errText(e));
    } finally {
      this.settlingLeftover = false;
    }
  }
}
