// Yük testi: N sahte oyuncu, YEREL zincire karşı çalışan web/server.mjs'yi zorlar.
// Canlı siteye ya da açık RPC'lere karşı ÇALIŞTIRMA (kasa ve kota harcar).
//
// Önce: contracts/ içinde `npm run node` ve `npm run deploy:local`.
// Kullanım (web/ içinden):
//   node scripts/stress.mjs                     kendi sunucusunu 3100'de açar (yerel zincir), 40 oyuncu, 3 dk
//   node scripts/stress.mjs --players 40 --seconds 180 --port 3100
//   node scripts/stress.mjs --url http://localhost:3000   zaten çalışan bir sunucuya karşı (yalnız localhost)
//
// Her oyuncu: aynı anda /api/fund (ilk ziyaret), bakiye gelene dek bekler, register, sonra
// döngü: mine (bekleme süresine uyar) -> cevher yetince startUpgrade + settleUpgrade; bazıları
// düello açar. Hepsi /ws'ye 10/sn konum yollar ve /api/state'i 1,5 sn'de bir okur.
// Sonunda: uç başına istek / hata / gecikme, fon süreleri, nonce hataları, WS kopmaları, sunucu belleği.
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeErrorResult, encodeFunctionData, keccak256, parseEventLogs } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import WebSocket from 'ws';

const here = path.dirname(fileURLToPath(import.meta.url));
const abi = JSON.parse(fs.readFileSync(path.join(here, '..', 'src', 'chain', 'abi.json'), 'utf8'));

const arg = (name, def) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
const PLAYERS = Number(arg('players', 40));
const SECONDS = Number(arg('seconds', 180));
const PORT = Number(arg('port', 3100));
let BASE = arg('url', '');
if (BASE && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(BASE)) {
  console.error('Bu betik yalnız yerel sunucuya karşı çalışır (http://localhost:…).');
  process.exit(1);
}

const GAS = { register: 140_000n, mine: 80_000n, startUpgrade: 60_000n, settleUpgrade: 60_000n, challenge: 170_000n, settleDuel: 95_000n };
const MAX_FEE = 200_000_000_000n;
const PRIO = 2_000_000_000n;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => performance.now();

// ───────────── ölçüm ─────────────
const stats = new Map(); // ad -> { n, err, lat:[], codes:{} }
function rec(name, ms, ok, code) {
  let s = stats.get(name);
  if (!s) stats.set(name, (s = { n: 0, err: 0, lat: [], codes: {} }));
  s.n++;
  if (!ok) s.err++;
  s.lat.push(ms);
  if (code !== undefined) s.codes[code] = (s.codes[code] || 0) + 1;
}
const errors = new Map(); // metin -> sayı
const noteErr = (k) => errors.set(k, (errors.get(k) || 0) + 1);
const counters = { registered: 0, mined: 0, upgrades: 0, upOk: 0, burns: 0, duels: 0, wsOpen: 0, wsClose: 0, wsErr: 0, wsMsgs: 0, fundedMs: [], unfunded: 0, stuckBusy: 0 };

// ───────────── sunucu ─────────────
let child = null;
async function startServer() {
  const env = {
    ...process.env,
    PORT: String(PORT),
    CHAIN: 'local',
    // Hardhat'in 1 numaralı deneme hesabı: 3000'deki başka bir yerel sunucuyla (0 numara) nonce çakışmasın
    TREASURY_KEY: process.env.STRESS_TREASURY_KEY || '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d',
  };
  child = spawn(process.execPath, ['server.mjs', 'local'], { cwd: path.join(here, '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
  const log = fs.createWriteStream(path.join(here, `stress-server-${PORT}.log`));
  child.stdout.pipe(log);
  child.stderr.pipe(log);
  BASE = `http://localhost:${PORT}`;
  for (let i = 0; i < 50; i++) {
    await sleep(200);
    try {
      if ((await fetch(`${BASE}/healthz`)).ok) return;
    } catch {
      /* henüz değil */
    }
  }
  throw new Error('sunucu açılmadı (log: scripts/stress-server-*.log)');
}

const mem = [];
function sampleMem() {
  if (!child) return;
  try {
    const out = execSync(`powershell -NoProfile -Command "(Get-Process -Id ${child.pid}).WorkingSet64"`, { encoding: 'utf8' }).trim();
    mem.push({ t: Math.round((Date.now() - T0) / 1000), mb: Math.round(Number(out) / 1048576) });
  } catch {
    try {
      const out = fs.readFileSync(`/proc/${child.pid}/status`, 'utf8').match(/VmRSS:\s+(\d+)/);
      if (out) mem.push({ t: Math.round((Date.now() - T0) / 1000), mb: Math.round(Number(out[1]) / 1024) });
    } catch {
      /* ölçülemedi */
    }
  }
}

// ───────────── RPC (sunucunun /rpc vekili üzerinden, telefon gibi) ─────────────
let rpcId = 1;
async function rpc(method, params) {
  const t = now();
  let status = 0;
  try {
    const r = await fetch(`${BASE}/rpc`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id: rpcId++, method, params }),
      signal: AbortSignal.timeout(20_000),
    });
    status = r.status;
    const j = await r.json();
    if (j.error) {
      rec(`rpc ${method}`, now() - t, !isTransport(j.error), status);
      const e = new Error(j.error.message || 'rpc hatası');
      e.data = j.error.data;
      e.code = j.error.code;
      throw e;
    }
    rec(`rpc ${method}`, now() - t, r.ok, status);
    return j.result;
  } catch (e) {
    if (e.code === undefined) rec(`rpc ${method}`, now() - t, false, status || e.name);
    throw e;
  }
}
const isTransport = (err) => err.code === -32005 || /rate|yoğun|timeout|upstream/i.test(err.message || '');

function revertName(e) {
  const d = typeof e?.data === 'string' ? e.data : e?.data?.data;
  if (typeof d !== 'string' || d.length < 10) return undefined;
  try {
    return decodeErrorResult({ abi, data: d }).errorName;
  } catch {
    return undefined;
  }
}

const call = async (fn, args = [], from) => {
  const data = encodeFunctionData({ abi, functionName: fn, args });
  return rpc('eth_call', [{ to: CONTRACT, data, ...(from ? { from } : {}) }, 'latest']);
};

let CONTRACT = '';
let COSTS = [];

class Bot {
  constructor(i) {
    this.i = i;
    this.acc = privateKeyToAccount(generatePrivateKey());
    this.addr = this.acc.address;
    this.nonce = 0;
    // farklı isim uzunlukları; biri 24 baytı aşan Türkçe isim (istemci gibi kırpılır)
    this.name = i % 10 === 0 ? `Çağrışımlı Güçlü Şövalye ${i}` : `Oyuncu${i}ğ`;
    this.level = 0;
    this.cevher = 0;
    this.x = Math.random() * 10 - 5;
    this.z = Math.random() * 10 - 5;
    this.h = 0;
    this.lastMine = 0n;
  }

  async fund() {
    const t = now();
    try {
      const r = await fetch(`${BASE}/api/fund`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: this.addr }) });
      const j = await r.json().catch(() => ({}));
      rec('POST /api/fund', now() - t, r.ok && !j.error, r.status);
      if (j.error) noteErr(`fund: ${j.error}`);
    } catch (e) {
      rec('POST /api/fund', now() - t, false, e.name);
      noteErr(`fund: ${e.message}`);
    }
    // istemcinin init() döngüsü gibi: bakiye gelene dek bekle, 8 sn'de bir yeniden iste
    for (let i = 1; i <= 60; i++) {
      await sleep(1000);
      const b = BigInt(await rpc('eth_getBalance', [this.addr, 'latest']).catch(() => '0x0'));
      if (b > 0n) {
        counters.fundedMs.push(now() - t);
        return true;
      }
      if (i % 8 === 0) {
        const t2 = now();
        const r = await fetch(`${BASE}/api/fund`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: this.addr }) }).catch(() => null);
        rec('POST /api/fund (tekrar)', now() - t2, !!r?.ok, r?.status ?? 'ağ');
      }
    }
    counters.unfunded++;
    return false;
  }

  async send(fn, args) {
    const data = encodeFunctionData({ abi, functionName: fn, args });
    // eth_call ön kontrol (istemci gibi; mine hariç)
    if (fn !== 'mine') {
      try {
        await rpc('eth_call', [{ from: this.addr, to: CONTRACT, data }, 'latest']);
      } catch (e) {
        const n = revertName(e);
        noteErr(`ön kontrol ${fn}: ${n || e.message}`);
        const err = new Error(n || e.message);
        err.contractError = n;
        throw err;
      }
    }
    const nonce = this.nonce++;
    const raw = await this.acc.signTransaction({ chainId: 10143, type: 'eip1559', to: CONTRACT, data, nonce, gas: GAS[fn], maxFeePerGas: MAX_FEE, maxPriorityFeePerGas: PRIO, value: 0n });
    const hash = keccak256(raw);
    const t = now();
    try {
      await rpc('eth_sendRawTransaction', [raw]);
    } catch (e) {
      noteErr(`gönder ${fn}: ${e.message.slice(0, 90)}`);
      this.nonce = Number(BigInt(await rpc('eth_getTransactionCount', [this.addr, 'pending']).catch(() => `0x${nonce.toString(16)}`)));
      throw e;
    }
    for (let i = 0; i < 75; i++) {
      await sleep(400);
      const r = await rpc('eth_getTransactionReceipt', [hash]).catch(() => null);
      if (r) {
        rec(`tx ${fn} (gönder→makbuz)`, now() - t, r.status === '0x1');
        if (r.status !== '0x1') {
          noteErr(`geri çevrildi ${fn}`);
          throw new Error(`revert ${fn}`);
        }
        return r;
      }
    }
    rec(`tx ${fn} (gönder→makbuz)`, now() - t, false, 'zaman aşımı');
    noteErr(`makbuz gelmedi ${fn}`);
    this.nonce = Number(BigInt(await rpc('eth_getTransactionCount', [this.addr, 'pending']).catch(() => `0x${nonce.toString(16)}`)));
    throw new Error(`makbuz yok ${fn}`);
  }

  async head() {
    return BigInt(await rpc('eth_blockNumber', []));
  }

  async waitBlock(target) {
    for (let i = 0; i < 200; i++) {
      if ((await this.head()) >= target) return;
      await sleep(400);
    }
  }

  ws() {
    const url = BASE.replace(/^http/, 'ws') + '/ws';
    const open = () => {
      const s = new WebSocket(url);
      this.sock = s;
      s.on('open', () => counters.wsOpen++);
      s.on('message', () => counters.wsMsgs++);
      s.on('error', (e) => {
        counters.wsErr++;
        noteErr(`ws: ${e.message}`);
      });
      s.on('close', () => {
        counters.wsClose++;
        if (!this.done) setTimeout(open, 1000);
      });
    };
    open();
    this.wsTimer = setInterval(() => {
      if (this.sock?.readyState !== 1) return;
      this.x += Math.random() - 0.5;
      this.z += Math.random() - 0.5;
      this.sock.send(JSON.stringify({ a: this.addr, x: this.x, z: this.z, r: Math.random() * 6, m: 1, h: this.h }));
    }, 100);
  }

  async statePoll() {
    while (!this.done) {
      const t = now();
      try {
        const r = await fetch(`${BASE}/api/state`, { signal: AbortSignal.timeout(5000) });
        const age = Number(r.headers.get('x-state-age') || 0);
        const j = await r.json();
        rec('GET /api/state', now() - t, r.ok, r.status);
        stateAge.push(age);
        const me = j.players?.find((p) => p.addr.toLowerCase() === this.addr.toLowerCase());
        if (me) this.view = me;
      } catch (e) {
        rec('GET /api/state', now() - t, false, e.name);
      }
      await sleep(1500);
    }
  }

  async run(peers, deadline) {
    this.ws();
    void this.statePoll();
    if (!(await this.fund())) return;
    this.nonce = Number(BigInt(await rpc('eth_getTransactionCount', [this.addr, 'pending'])));
    const clip = (s) => {
      const enc = new TextEncoder();
      let out = '';
      for (const ch of s) {
        if (enc.encode(out + ch).length > 24) break;
        out += ch;
      }
      return out;
    };
    try {
      await this.send('register', [clip(this.name)]);
      counters.registered++;
    } catch (e) {
      noteErr(`kayıt olmadı: ${e.message}`);
      return;
    }
    while (Date.now() < deadline) {
      try {
        const cost = COSTS[this.level] ?? 999;
        if (this.level < 9 && this.cevher >= cost) {
          const r = await this.send('startUpgrade', []);
          const ev = parseEventLogs({ abi, logs: r.logs, eventName: 'UpgradeStarted', strict: false })[0];
          const target = BigInt(ev?.args.targetBlock ?? BigInt(r.blockNumber) + 1n);
          await this.waitBlock(target + 1n);
          let res;
          for (let a = 0; a < 4 && !res; a++) {
            try {
              const s = await this.send('settleUpgrade', [this.addr]);
              res = parseEventLogs({ abi, logs: s.logs, eventName: 'UpgradeResult', strict: false })[0];
            } catch (e) {
              if (e.contractError === 'BekleyenYok') break; // başkası kapattı
              await sleep(400);
            }
          }
          this.cevher -= cost;
          counters.upgrades++;
          if (res) {
            if (res.args.success) counters.upOk++;
            else if (Number(res.args.fromLevel) >= 3) counters.burns++;
            this.level = Number(res.args.toLevel);
          } else {
            counters.stuckBusy++;
            noteErr('+basma sonuçlanamadı (oyuncu meşgul kaldı)');
          }
          continue;
        }
        if (this.i % 7 === 0 && Math.random() < 0.15) {
          const opp = peers[(this.i + 1 + Math.floor(Math.random() * (peers.length - 1))) % peers.length];
          if (opp.registeredOk) {
            try {
              const r = await this.send('challenge', [opp.addr]);
              const ev = parseEventLogs({ abi, logs: r.logs, eventName: 'DuelStarted', strict: false })[0];
              await this.waitBlock(BigInt(ev.args.targetBlock) + 1n);
              await this.send('settleDuel', [ev.args.duelId]).catch(() => undefined);
              counters.duels++;
            } catch {
              /* Mesgul / DuelloBeklemesi: normal */
            }
          }
        }
        // maden: bekleme süresine uy (8 blok)
        if (this.lastMine) await this.waitBlock(this.lastMine + 8n);
        const r = await this.send('mine', []);
        this.lastMine = BigInt(r.blockNumber);
        this.cevher += this.level + 1;
        this.h = (this.h + 1) & 255;
        counters.mined++;
      } catch (e) {
        await sleep(800);
      }
    }
  }
}
const stateAge = [];

// ───────────── çalıştır ─────────────
const T0 = Date.now();
if (!BASE) await startServer();
console.log(`sunucu: ${BASE} · ${PLAYERS} oyuncu · ${SECONDS} sn`);
const dep = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'contracts', 'deployments', 'localhost.json'), 'utf8'));
CONTRACT = dep.address;
for (let l = 0; l < 9; l++) COSTS.push(Number(BigInt(await call('cost', [l]))));
sampleMem();
const memTimer = setInterval(sampleMem, 5000);

const bots = Array.from({ length: PLAYERS }, (_, i) => new Bot(i));
const deadline = Date.now() + SECONDS * 1000;
const progress = setInterval(() => {
  console.log(
    `${Math.round((Date.now() - T0) / 1000)} sn · fonlanan ${counters.fundedMs.length}/${PLAYERS} · kayıt ${counters.registered} · maden ${counters.mined} · basma ${counters.upgrades} · ws açık ${counters.wsOpen - counters.wsClose} · bellek ${mem.at(-1)?.mb ?? '?'} MB`,
  );
}, 10_000);
await Promise.all(
  bots.map(async (b) => {
    const orig = b.send.bind(b);
    b.send = async (fn, args) => {
      const r = await orig(fn, args);
      if (fn === 'register') b.registeredOk = true;
      return r;
    };
    await b.run(bots, deadline);
  }),
);
for (const b of bots) {
  b.done = true;
  clearInterval(b.wsTimer);
  b.sock?.close();
}
clearInterval(progress);
clearInterval(memTimer);
sampleMem();

// son durum: meşgul kalan oyuncu var mı?
const final = await fetch(`${BASE}/api/state`).then((r) => r.json()).catch(() => null);
const mine = new Set(bots.map((b) => b.addr.toLowerCase()));
const stuck = final?.players?.filter((p) => mine.has(p.addr.toLowerCase()) && (p.pendingBlock !== '0' || p.duelId !== '0')) ?? [];
const proxy = await fetch(`${BASE}/rpc`).then((r) => r.json()).catch(() => null);

const pct = (a, p) => {
  if (!a.length) return 0;
  const s = [...a].sort((x, y) => x - y);
  return Math.round(s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]);
};
const rows = [...stats.entries()]
  .sort((a, b) => b[1].n - a[1].n)
  .map(([k, s]) => ({ uç: k, istek: s.n, hata: s.err, 'hata%': ((100 * s.err) / s.n).toFixed(1), p50: pct(s.lat, 50), p95: pct(s.lat, 95), max: pct(s.lat, 100), kodlar: JSON.stringify(s.codes) }));
console.log('\n=== uç başına (ms) ===');
console.table(rows);
console.log('=== sayaçlar ===');
console.log({
  ...counters,
  fundedMs: undefined,
  fonlanma_p50_ms: pct(counters.fundedMs, 50),
  fonlanma_p95_ms: pct(counters.fundedMs, 95),
  fonlanma_max_ms: pct(counters.fundedMs, 100),
  state_yasi_p95_ms: pct(stateAge, 95),
  sonda_mesgul_kalan: stuck.map((p) => `${p.name} pend=${p.pendingBlock} duel=${p.duelId}`),
});
console.log('=== hatalar ===');
console.table([...errors.entries()].sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ hata: k, sayi: n })));
console.log('=== sunucu belleği (MB) ===', mem.map((m) => `${m.t}s:${m.mb}`).join(' '));
if (proxy) console.log('=== /rpc vekil sayaçları ===', JSON.stringify(proxy));
fs.writeFileSync(path.join(here, `stress-result-${PORT}.json`), JSON.stringify({ rows, counters, mem, errors: [...errors], stuck, proxy }, null, 2));
if (child) child.kill('SIGTERM');
process.exit(0);
