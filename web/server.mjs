// Demirci oyun sunucusu: tek Node süreci, tek port.
//   /            -> web/dist (derlenmiş oyun)
//   /api/state   -> api/state.js, sunucu belleğinde ~1 sn paylaşılan önbellekle
//   /api/fund    -> api/fund.js
//   /rpc         -> JSON-RPC vekili (api/_rpc.js): telefonlar zincire bunun üzerinden konuşur
//   /api/odds    -> seviye bazında yazılı oran / gerçekleşen oran (UpgradeResult olaylarından)
//   /healthz     -> "ok"
//   /ws          -> canlı konum yayını (WebSocket)
//
// Kullanım:
//   node server.mjs           Monad testnet (kontrat: CONTRACT_ADDRESS ya da contracts/deployments/monadTestnet.json)
//   node server.mjs local     yerel taklit zincir (contracts: npm run node + npm run deploy:local)
// Ortam: PORT (3000), TREASURY_KEY (fon için gizli anahtar), RPC_URLS, FUND_AMOUNT, FUND_LIMIT, ROOM_KEY,
//       KEEPER=0 (yarım kalan +basma / düelloları kasadan kapatan bekçiyi kapatır)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const here = path.dirname(fileURLToPath(import.meta.url));
const local = process.argv[2] === 'local' || process.env.CHAIN === 'local';

// ───────────────────────── yapılandırma (api/_shared.js yüklenmeden ÖNCE) ─────────────────────────

function deployment(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(here, '..', 'contracts', 'deployments', `${name}.json`), 'utf8'));
  } catch {
    return null;
  }
}

if (local) {
  process.env.CONTRACT_ADDRESS ||= deployment('localhost')?.address || '';
  process.env.RPC_URLS ||= 'http://127.0.0.1:8545';
  // Hardhat'in herkesçe bilinen 0 numaralı deneme hesabı; yalnızca yerel zincirde değeri var.
  process.env.TREASURY_KEY ||= '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
} else {
  process.env.CONTRACT_ADDRESS ||= deployment('monadTestnet')?.address || '';
}

const { default: stateHandler } = await import('./api/state.js');
const { default: fundHandler } = await import('./api/fund.js');
const rpc = await import('./api/_rpc.js');
const keeper = await import('./api/_keeper.js');
const oddsStats = await import('./api/_odds.js');
// yazılı / gerçekleşen oran sayacı: kontratın yüklendiği bloktan itibaren yavaşça geriye doldurur
oddsStats.startOdds(local ? 0 : process.env.DEPLOY_BLOCK || deployment('monadTestnet')?.blockNumber || 0);

const PORT = Number(process.env.PORT || 3000);
const DIST = path.join(here, 'dist');

// ───────────────────────── statik dosyalar ─────────────────────────

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.txt': 'text/plain; charset=utf-8',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
};
// zaten sıkıştırılmış biçimler: tekrar sıkıştırmaya değmez
const NO_COMPRESS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.woff2', '.woff', '.mp3', '.ogg']);

/** path -> { raw, br, gz, etag, type, mtime } ; dist küçük (birkaç MB), bellekte tutulur */
const fileCache = new Map();

function loadFile(abs) {
  const st = fs.statSync(abs);
  const hit = fileCache.get(abs);
  if (hit && hit.mtime === st.mtimeMs) return hit;
  const raw = fs.readFileSync(abs);
  const ext = path.extname(abs).toLowerCase();
  const entry = {
    raw,
    type: TYPES[ext] || 'application/octet-stream',
    etag: `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`,
    mtime: st.mtimeMs,
    br: null,
    gz: null,
  };
  if (!NO_COMPRESS.has(ext) && raw.length > 1024) {
    entry.br = zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } });
    entry.gz = zlib.gzipSync(raw, { level: 9 });
  }
  fileCache.set(abs, entry);
  return entry;
}

function cacheControl(rel) {
  if (rel === 'index.html' || rel.endsWith('.html')) return 'no-cache';
  if (rel.startsWith('assets/')) return 'public, max-age=31536000, immutable'; // Vite: içerik özetli adlar
  return 'public, max-age=3600';
}

function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  } catch {
    return send(res, 400, 'bad path');
  }
  if (rel === '' || rel.endsWith('/')) rel += 'index.html';
  let abs = path.resolve(DIST, rel);
  if (abs !== DIST && !abs.startsWith(DIST + path.sep)) return send(res, 403, 'forbidden');
  let isFile = false;
  try {
    isFile = fs.statSync(abs).isFile();
  } catch {
    /* yok */
  }
  if (!isFile) {
    // uzantısız yollar oyuna düşer (ör. /?gm=1 zaten /), uzantılı eksik dosya 404
    if (path.extname(rel)) return send(res, 404, 'yok');
    rel = 'index.html';
    abs = path.join(DIST, rel);
    if (!fs.existsSync(abs)) return send(res, 503, 'Oyun derlenmemiş: web/ içinde npm run build çalıştır.');
  }
  const f = loadFile(abs);
  const headers = {
    'Content-Type': f.type,
    'Cache-Control': cacheControl(rel.replace(/\\/g, '/')),
    ETag: f.etag,
    Vary: 'Accept-Encoding',
    'X-Content-Type-Options': 'nosniff',
  };
  if (req.headers['if-none-match'] === f.etag) {
    res.writeHead(304, headers);
    return res.end();
  }
  const ae = String(req.headers['accept-encoding'] || '');
  let body = f.raw;
  if (f.br && /\bbr\b/.test(ae)) {
    body = f.br;
    headers['Content-Encoding'] = 'br';
  } else if (f.gz && /\bgzip\b/.test(ae)) {
    body = f.gz;
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(req.method === 'HEAD' ? undefined : body);
}

function send(res, status, text, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(text);
}

// ───────────────────────── /api/state: ~1 sn paylaşılan okuma ─────────────────────────

const STATE_TTL_MS = 1000;
let stateCache = null; // { at, status, body }
let stateInflight = null;

/** api/state.js işleyicisini sahte bir yanıt nesnesiyle çalıştırıp sonucu yakalar. */
function runState() {
  return new Promise((resolve) => {
    const out = { statusCode: 200, headers: {} };
    const fake = {
      set statusCode(v) {
        out.statusCode = v;
      },
      get statusCode() {
        return out.statusCode;
      },
      setHeader(k, v) {
        out.headers[k.toLowerCase()] = v;
      },
      end(body) {
        resolve({ at: Date.now(), status: out.statusCode, body: String(body ?? '') });
      },
    };
    Promise.resolve(stateHandler({ method: 'GET', headers: {} }, fake)).catch((e) =>
      resolve({ at: Date.now(), status: 502, body: JSON.stringify({ error: String(e?.message || e) }) })
    );
  });
}

/** Son başarılı okuma bu kadar eskiyse bile bekletmeden verilir (arkada tazelenirken). */
const STATE_STALE_MAX_MS = 15_000;

function refreshState() {
  if (!stateInflight) {
    stateInflight = runState().then((r) => {
      // başarısız okuma, elde iyi bir kopya varken onu ezmesin
      if (r.status === 200 || !stateCache || stateCache.status !== 200 || Date.now() - stateCache.at > STATE_STALE_MAX_MS) stateCache = r;
      stateInflight = null;
      if (r.status === 200) void keeper.keep(r.body);
      return stateCache;
    });
  }
  return stateInflight; // eşzamanlı istekler aynı okumayı bekler
}

async function getState() {
  const age = stateCache ? Date.now() - stateCache.at : Infinity;
  if (age < STATE_TTL_MS) return stateCache;
  // RPC yavaşken (bir okuma 1-2 sn) telefonlar beklemesin: eldekini hemen ver, arkada tazele
  if (stateCache && stateCache.status === 200 && age < STATE_STALE_MAX_MS) {
    void refreshState();
    return stateCache;
  }
  return refreshState();
}

// Bekçi açıkken (TREASURY_KEY var, KEEPER=0 değil) durum, kimse bakmasa da birkaç saniyede bir okunur:
// telefonlar kilitliyken de yarım kalan +basma ve düellolar kapanır.
if (keeper.keeperEnabled()) setInterval(() => void getState(), 3000).unref();

async function serveState(req, res) {
  const r = await getState();
  const body = Buffer.from(r.body);
  const headers = {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
    'X-State-Age': String(Date.now() - r.at), // ms: bu okuma ne kadar eski
  };
  const ae = String(req.headers['accept-encoding'] || '');
  let out = body;
  if (body.length > 1024 && /\bgzip\b/.test(ae)) {
    out = zlib.gzipSync(body, { level: 4 });
    headers['Content-Encoding'] = 'gzip';
    headers.Vary = 'Accept-Encoding';
  }
  headers['Content-Length'] = out.length;
  res.writeHead(r.status, headers);
  res.end(out);
}

// ───────────────────────── HTTP ─────────────────────────

const MAX_BODY = 2048;
const MAX_RPC_BODY = 32 * 1024;

async function readLimited(req, limit) {
  const chunks = [];
  let n = 0;
  for await (const c of req) {
    n += c.length;
    if (n > limit) return null;
    chunks.push(c);
  }
  return Buffer.concat(chunks).toString('utf8');
}

async function serveRpc(req, res) {
  if (req.method === 'GET') {
    // ölçüm: kaç çağrı geldi, kaçı üst uca gitti
    const ups = rpc.UPSTREAMS.map((u) => ({ url: u.url, ok: u.ok, fail: u.fail, resting: Math.max(0, u.until - Date.now()) }));
    return send(res, 200, JSON.stringify({ ...rpc.stats, upstreams: ups }), 'application/json; charset=utf-8');
  }
  if (req.method !== 'POST') return send(res, 405, 'POST gerekli');
  if (Number(req.headers['content-length'] || 0) > MAX_RPC_BODY) return send(res, 413, 'too large');
  const text = await readLimited(req, MAX_RPC_BODY);
  if (text === null) return send(res, 413, 'too large');
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    return send(res, 400, JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON okunamadı' } }), 'application/json');
  }
  const [status, out] = await rpc.handleRpcBody(body);
  res.setHeader('Cache-Control', 'no-store');
  return send(res, status, JSON.stringify(out), 'application/json; charset=utf-8');
}

const server = http.createServer(async (req, res) => {
  let url;
  try {
    url = new URL(req.url || '/', 'http://x');
  } catch {
    return send(res, 400, 'bad url');
  }
  const p = url.pathname;
  try {
    if (p === '/healthz') return send(res, 200, 'ok');
    if (p === '/api/state') return await serveState(req, res);
    if (p === '/rpc') return await serveRpc(req, res);
    if (p === '/api/odds') return send(res, 200, JSON.stringify(oddsStats.oddsSummary()), 'application/json; charset=utf-8');
    if (p === '/api/fund') {
      if (Number(req.headers['content-length'] || 0) > MAX_BODY) return send(res, 413, 'too large');
      return await fundHandler(req, res);
    }
    if (p.startsWith('/api/')) return send(res, 404, 'yok');
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'method');
    return serveStatic(req, res, p);
  } catch (e) {
    console.error('istek hatası', p, e?.message || e);
    if (!res.headersSent) send(res, 500, 'hata');
    else res.end();
  }
});
server.headersTimeout = 15_000;
server.requestTimeout = 30_000;

// ───────────────────────── /ws: canlı konum ─────────────────────────
//
// İstemci -> sunucu (en fazla ~10/sn): {"a":"0x…40 hex","x":1.2,"z":-3.4,"r":1.57,"m":1,"h":7}
//   a: oyuncu adresi, x/z: konum, r: yön (radyan), m: yürüyor mu (0/1), h: vuruş sayacı (her vuruşta artar, 0-255)
// Sunucu -> istemci (~10/sn): {"t":"s","f":0|1,"p":[[a,x,z,r,m,h],…],"g":[a,…]}
//   f=1: tam liste (öncekini değiştir), f=0: yalnız değişenler; g: düşen oyuncular

const MAX_CONNS = 300;
const MAX_MSG_BYTES = 256;
const MAX_MSGS_PER_SEC = 20;
const TICK_MS = 100;
const FULL_EVERY = 30; // her 3 sn'de bir tam liste
const DROP_AFTER_MS = 10_000;
const WORLD_LIMIT = 200; // koordinat sınırı (köy ~±30)

const wss = new WebSocketServer({ noServer: true, maxPayload: MAX_MSG_BYTES, perMessageDeflate: false, clientTracking: true });
/** addr(lowercase) -> { a, x, z, r, m, h, at, dirty } */
const live = new Map();
const gone = new Set();

const ADDR = /^0x[0-9a-fA-F]{40}$/;
const num = (v, lim) => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : null);
const r2 = (v) => Math.round(v * 100) / 100;

function onMessage(ws, data, isBinary) {
  if (isBinary) return;
  const now = Date.now();
  if (now - ws.windowAt >= 1000) {
    ws.windowAt = now;
    ws.count = 0;
  }
  if (++ws.count > MAX_MSGS_PER_SEC) return;
  let m;
  try {
    m = JSON.parse(data.toString());
  } catch {
    return;
  }
  if (!m || typeof m !== 'object' || typeof m.a !== 'string' || !ADDR.test(m.a)) return;
  if (m.t === 'd') return onDuel(ws, m, now);
  const x = num(m.x, WORLD_LIMIT);
  const z = num(m.z, WORLD_LIMIT);
  const r = num(m.r, 10);
  if (x === null || z === null || r === null) return;
  const key = m.a.toLowerCase();
  ws.addr = key;
  const prev = live.get(key);
  const next = { a: m.a, x: r2(x), z: r2(z), r: r2(r), m: m.m ? 1 : 0, h: (Number(m.h) | 0) & 255, at: now, dirty: true };
  if (prev && prev.x === next.x && prev.z === next.z && prev.r === next.r && prev.m === next.m && prev.h === next.h) {
    prev.at = now; // yalnız canlılık
    return;
  }
  live.set(key, next);
  gone.delete(key);
}

// Düello başladı: {"t":"d","id":"12","a":meydan okuyan,"b":rakip,"tb":"zar bloğu"}
// Yalnızca animasyonu eşzamanlamak için hemen herkese yayılır; sonucun kaynağı zincirdeki DuelResult olayı.
// Doğrulama yok (kozmetik), ama her düello kimliği bir kez yayılır ve bağlantı başına 2 sn'de bir.
const DIGITS = /^[0-9]{1,20}$/;
const duelsSeen = new Map(); // id -> ms
function onDuel(ws, m, now) {
  const id = String(m.id ?? '');
  const tb = String(m.tb ?? '');
  if (!DIGITS.test(id) || !DIGITS.test(tb) || typeof m.b !== 'string' || !ADDR.test(m.b)) return;
  if (now - (ws.duelAt || 0) < 2000 || duelsSeen.has(id)) return;
  ws.duelAt = now;
  duelsSeen.set(id, now);
  if (duelsSeen.size > 500) for (const [k, t] of duelsSeen) if (now - t > 120_000) duelsSeen.delete(k);
  const msg = JSON.stringify({ t: 'd', id, a: m.a, b: m.b, tb });
  for (const c of wss.clients) if (c.readyState === 1 && c.bufferedAmount < 256 * 1024) c.send(msg);
}

server.on('upgrade', (req, socket, head) => {
  let p = '';
  try {
    p = new URL(req.url || '/', 'http://x').pathname;
  } catch {
    /* geçersiz */
  }
  if (p !== '/ws' || wss.clients.size >= MAX_CONNS) {
    socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    return socket.destroy();
  }
  wss.handleUpgrade(req, socket, head, (ws) => {
    ws.isAlive = true;
    ws.windowAt = Date.now();
    ws.count = 0;
    ws.fresh = true; // ilk tikte tam liste alsın
    ws.on('pong', () => (ws.isAlive = true));
    ws.on('message', (d, bin) => onMessage(ws, d, bin));
    // sekme kapandı: 10 sn zaman aşımını beklemeden haritadan kalksın (aynı cüzdan başka sekmede açık değilse)
    ws.on('close', () => {
      const k = ws.addr;
      if (!k) return;
      for (const c of wss.clients) if (c !== ws && c.addr === k) return;
      if (live.delete(k)) gone.add(k);
    });
    ws.on('error', () => undefined);
  });
});

const row = (s) => [s.a, s.x, s.z, s.r, s.m, s.h];
let tick = 0;
setInterval(() => {
  tick++;
  const now = Date.now();
  for (const [k, s] of live) {
    if (now - s.at > DROP_AFTER_MS) {
      live.delete(k);
      gone.add(k);
    }
  }
  if (wss.clients.size === 0) {
    for (const s of live.values()) s.dirty = false;
    gone.clear();
    return;
  }
  const full = tick % FULL_EVERY === 0;
  const all = [...live.values()];
  const changed = all.filter((s) => s.dirty);
  let fullMsg = null;
  let deltaMsg = null;
  if (full || [...wss.clients].some((c) => c.fresh)) fullMsg = JSON.stringify({ t: 's', f: 1, p: all.map(row) });
  if (!full && (changed.length || gone.size)) deltaMsg = JSON.stringify({ t: 's', f: 0, p: changed.map(row), g: [...gone] });
  for (const c of wss.clients) {
    if (c.readyState !== 1) continue;
    if (c.bufferedAmount > 256 * 1024) continue; // yavaş istemciyi boğma
    if (full || c.fresh) {
      c.fresh = false;
      c.send(fullMsg);
    } else if (deltaMsg) c.send(deltaMsg);
  }
  for (const s of changed) s.dirty = false;
  gone.clear();
}, TICK_MS);

// ölü bağlantıları temizle
setInterval(() => {
  for (const c of wss.clients) {
    if (!c.isAlive) {
      c.terminate();
      continue;
    }
    c.isAlive = false;
    try {
      c.ping();
    } catch {
      /* kapanıyor */
    }
  }
}, 15_000);

// ───────────────────────── başlat / kapat ─────────────────────────

server.listen(PORT, () => {
  console.log(
    `Demirci sunucusu · http://localhost:${PORT} · ${local ? 'yerel zincir' : 'Monad testnet'} · kontrat ${process.env.CONTRACT_ADDRESS || '(YOK)'} · fon ${process.env.TREASURY_KEY ? 'açık' : 'kapalı (TREASURY_KEY yok)'}`
  );
});

function shutdown() {
  console.log('kapanıyor…');
  for (const c of wss.clients) c.close(1012, 'restart'); // istemciler yeniden bağlanır
  server.close();
  setTimeout(() => process.exit(0), 500).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
