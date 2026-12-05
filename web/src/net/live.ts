/**
 * Live positions over a WebSocket at ws(s)://<same host>/ws (served by web/server.mjs).
 *
 * Out (~9/s, only when something changed, plus a 3 s keep-alive):
 *   {"a": address, "x", "z", "r": yaw, "m": walking 0/1, "h": swing counter 0-255}
 * In (~10/s): {"t":"s","f":1|0,"p":[[a,x,z,r,m,h],...],"g":[gone addresses]}
 *   f=1 replaces the whole list, f=0 only carries the players that changed.
 *
 * Duel start (either way): {"t":"d","id":duelId,"a":challenger,"b":opponent,"tb":dice block}
 *   only to start the fight animation on every screen at once; the result always comes from the chain.
 *
 * Purely cosmetic: if WebSocket is missing or the server is down the game runs as before.
 */

export interface LiveState {
  x: number;
  z: number;
  r: number;
  moving: boolean;
  hits: number;
  /** performance.now() of the last update received for this player */
  at: number;
}

const SEND_MS = 110;
const KEEPALIVE_MS = 3000;
/** the server drops silent players after 10 s; we drop them a bit later if no update arrives */
const STALE_MS = 12_000;

type Row = [string, number, number, number, number, number];

export interface LiveDuel {
  duelId: bigint;
  challenger: string;
  opponent: string;
  targetBlock: bigint;
}

export class LiveNet {
  /** called when somebody (us included) announces a duel start */
  onDuel: ((d: LiveDuel) => void) | undefined;
  /** lowercase address -> latest state (excludes ourselves) */
  readonly states = new Map<string, LiveState>();
  connected = false;

  private ws: WebSocket | null = null;
  private retryMs = 1000;
  private stopped = false;
  private out: { x: number; z: number; r: number; m: number; h: number } | null = null;
  private sentKey = '';
  private sentAt = 0;
  private timer: number | undefined;
  private readonly meKey: string;

  constructor(private readonly me: string) {
    this.meKey = me.toLowerCase();
  }

  start(): void {
    if (typeof WebSocket === 'undefined') return;
    this.connect();
    this.timer = window.setInterval(() => this.flush(), SEND_MS);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !this.ws) this.connect();
    });
  }

  stop(): void {
    this.stopped = true;
    window.clearInterval(this.timer);
    this.ws?.close();
  }

  /** Our own state; sent on the next tick if it changed. */
  update(x: number, z: number, r: number, moving: boolean, hits: number): void {
    this.out = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, r: Math.round(r * 100) / 100, m: moving ? 1 : 0, h: hits & 255 };
  }

  /** Announce a duel we just opened on chain (challenger side). */
  sendDuel(duelId: bigint, opponent: string, targetBlock: bigint): void {
    try {
      if (this.ws?.readyState === 1) this.ws.send(JSON.stringify({ t: 'd', a: this.me, id: String(duelId), b: opponent, tb: String(targetBlock) }));
    } catch {
      /* closing */
    }
  }

  /** Players heard from recently. */
  fresh(now = performance.now()): Map<string, LiveState> {
    for (const [k, s] of this.states) if (now - s.at > STALE_MS) this.states.delete(k);
    return this.states;
  }

  private connect(): void {
    if (this.stopped || this.ws) return;
    let ws: WebSocket;
    try {
      const proto = location.protocol === 'https:' ? 'wss' : 'ws';
      ws = new WebSocket(`${proto}://${location.host}/ws`);
    } catch {
      this.retry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.connected = true;
      this.retryMs = 1000;
      this.sentKey = ''; // announce ourselves right away
    };
    ws.onmessage = (ev) => this.onMessage(ev.data);
    ws.onclose = () => {
      this.connected = false;
      this.ws = null;
      this.retry();
    };
    ws.onerror = () => undefined; // onclose follows
  }

  private retry(): void {
    if (this.stopped) return;
    const wait = this.retryMs * (0.75 + Math.random() * 0.5); // jitter: a hall of phones does not reconnect in lockstep
    this.retryMs = Math.min(8000, this.retryMs * 1.6);
    window.setTimeout(() => this.connect(), wait);
  }

  private flush(): void {
    const ws = this.ws;
    if (!ws || ws.readyState !== 1 || !this.out || document.hidden) return;
    const o = this.out;
    const key = `${o.x},${o.z},${o.r},${o.m},${o.h}`;
    const now = performance.now();
    if (key === this.sentKey && now - this.sentAt < KEEPALIVE_MS) return;
    this.sentKey = key;
    this.sentAt = now;
    try {
      ws.send(JSON.stringify({ a: this.me, ...o }));
    } catch {
      /* closing */
    }
  }

  private onMessage(data: unknown): void {
    if (typeof data !== 'string') return;
    let msg: { t?: string; f?: number; p?: Row[]; g?: string[]; id?: string; a?: string; b?: string; tb?: string };
    try {
      msg = JSON.parse(data);
    } catch {
      return;
    }
    if (msg?.t === 'd') {
      try {
        if (typeof msg.a === 'string' && typeof msg.b === 'string')
          this.onDuel?.({ duelId: BigInt(String(msg.id)), challenger: msg.a, opponent: msg.b, targetBlock: BigInt(String(msg.tb)) });
      } catch {
        /* malformed */
      }
      return;
    }
    if (msg?.t !== 's' || !Array.isArray(msg.p)) return;
    const now = performance.now();
    if (msg.f) {
      const keep = new Set<string>();
      for (const row of msg.p) if (Array.isArray(row) && typeof row[0] === 'string') keep.add(row[0].toLowerCase());
      for (const k of this.states.keys()) if (!keep.has(k)) this.states.delete(k);
    }
    for (const row of msg.p) {
      if (!Array.isArray(row) || typeof row[0] !== 'string') continue;
      const k = row[0].toLowerCase();
      if (k === this.meKey) continue;
      const [, x, z, r, m, h] = row;
      if (![x, z, r].every((v) => typeof v === 'number' && Number.isFinite(v))) continue;
      this.states.set(k, { x, z, r, moving: !!m, hits: Number(h) | 0, at: now });
    }
    if (Array.isArray(msg.g)) for (const a of msg.g) if (typeof a === 'string') this.states.delete(a.toLowerCase());
  }
}
