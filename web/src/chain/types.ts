export type Addr = `0x${string}`;

export interface PlayerView {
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
  /** open duel id (0 = none) */
  duelId: bigint;
  /** whom this player has offered a sword trade to (ZERO_ADDR = no open offer) */
  tradeTo: Addr;
  /** cevher this player adds on top of the sword swap */
  tradeCevher: number;
}

export const ZERO_ADDR: Addr = '0x0000000000000000000000000000000000000000';

export type GameEvent =
  | { type: 'registered'; player: Addr; name: string; block: bigint }
  /** `cevher` is the amount GAINED by this mine (level + 1), not the new total */
  | { type: 'mined'; player: Addr; name: string; cevher: number; block: bigint }
  | { type: 'offer'; from: Addr; fromName: string; to: Addr; toName: string; cevher: number; block: bigint; tx: string }
  /** `targetBlock` = the dice block (its hash decides the roll), when known; `block` = block the result landed in */
  | { type: 'upgrade'; player: Addr; name: string; from: number; to: number; success: boolean; roll: number; odds: number; block: bigint; tx: string; targetBlock?: bigint }
  /** a duel was opened on chain; the result follows as a 'duel' event once `targetBlock` has passed (~1-2 blocks) */
  | { type: 'duelStart'; duelId: bigint; challenger: Addr; challengerName: string; opponent: Addr; opponentName: string; targetBlock: bigint; block: bigint; tx: string }
  | { type: 'duel'; winner: Addr; winnerName: string; loser: Addr; loserName: string; roll: number; block: bigint; tx: string; duelId?: bigint; targetBlock?: bigint }
  | { type: 'trade'; a: Addr; aName: string; b: Addr; bName: string; cevher: number; block: bigint; tx: string };

export interface UpgradeResult {
  success: boolean;
  from: number;
  to: number;
  roll: number;
  odds: number;
  /** the DICE block (UpgradeStarted.targetBlock): verify with verifyUpgrade({ player, targetBlock: block, roll }) */
  block: bigint;
  tx: string;
}

export interface DuelOutcome {
  won: boolean;
  roll: number;
  tx: string;
  duelId: bigint;
  /** the dice block: verify with verifyDuel({ duelId, targetBlock, roll }) */
  targetBlock: bigint;
}

/** "Kanıtı doğrula": the roll recomputed on this device from the dice block's hash. */
export interface Verification {
  blockNumber: bigint;
  blockHash: `0x${string}`;
  /** roll computed here, in the browser */
  roll: number;
  /** roll the chain reported (event); undefined if not given */
  expected?: number;
  /** cross-check: the contract's own rollFor() view (upgrades on the real chain only) */
  contractRoll?: number;
  /** odds in basis points at the time, when known (roll < odds = success) */
  odds?: number;
  matches: boolean;
}

export type GmKind = 'grant' | 'odds' | 'dupe';

export interface Chain {
  init(): Promise<void>; // create/load burner wallet, make sure it has gas
  me(): Addr;
  register(name: string): Promise<void>;
  getPlayer(addr: Addr): Promise<PlayerView | null>;
  getPlayers(): Promise<PlayerView[]>;
  odds(): Promise<number[]>; // success chance in basis points for upgrading FROM level 0..8
  costs(): Promise<number[]>; // cevher cost for upgrading FROM level 0..8
  /** full mining cooldown in ms (cooldown blocks x measured block time) */
  mineCooldownMs(): number;
  /** ms until a mine() sent now is accepted, for a player whose last mine landed in `lastMineBlock` */
  mineWaitMs(lastMineBlock: bigint): number;
  /** `cevher` = amount gained (level + 1), `block` = block the mine landed in */
  mine(): Promise<{ cevher: number; tx: string; block: bigint }>;
  upgrade(): Promise<UpgradeResult>; // startUpgrade, wait one block, settle
  challenge(opponent: Addr): Promise<DuelOutcome>;
  /** recompute a +basma roll from the dice block's hash (fetched via the RPC) */
  verifyUpgrade(q: { player: Addr; targetBlock: bigint; roll?: number; odds?: number }): Promise<Verification>;
  /** recompute a duel roll from the dice block's hash */
  verifyDuel(q: { duelId: bigint; targetBlock: bigint; roll?: number }): Promise<Verification>;
  offerTrade(to: Addr, cevher: number): Promise<void>;
  acceptTrade(from: Addr): Promise<void>;
  cancelTrade(): Promise<void>;
  gmAttempt(kind: GmKind): Promise<{ reverted: boolean; tx?: string; reason: string }>;
  onEvent(cb: (e: GameEvent) => void): () => void;
  explorerTx(tx: string): string; // https://testnet.monadscan.com/tx/<hash>
}

/** Game rules, mirrored from the contract. Used by MockChain and as a fallback in RealChain. */
export const RULES = {
  maxLevel: 9,
  odds: [10000, 9500, 9000, 8000, 7000, 6000, 5000, 4000, 3000],
  costs: [1, 2, 3, 4, 5, 6, 7, 8, 9],
  burnFromLevel: 3,
  mineCooldownBlocks: 8,
  blockMs: 300,
} as const;

export const EXPLORER = 'https://testnet.monadscan.com';
