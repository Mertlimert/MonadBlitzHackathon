// Yedekli JSON-RPC havuzu: oyun sunucusunun /rpc vekili ve kendi okumaları (/api/state, /api/fund) bunu kullanır.
// Salonun ortak IP'si açık RPC'lerde sık 429 alıyor; bu yüzden telefonlar zincire doğrudan değil,
// sunucu üzerinden konuşur. Sunucu sıradaki uca gider; 429 / 5xx / zaman aşımında bir sonrakine geçer
// ve sorunlu ucu kısa süre dinlendirir. Herkes için aynı olan sık okumalar kısa süre önbelleklenir,
// aynı anda gelen aynı okumalar tek bir üst istekte birleşir.
import { keccak256 } from 'viem';

export const UPSTREAMS = (
  process.env.RPC_URLS ||
  'https://rpc.ankr.com/monad_testnet,https://testnet-rpc.monad.xyz,https://rpc-testnet.monadinfra.com'
)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((url) => ({ url, until: 0, strikes: 0, ok: 0, fail: 0 }));

/** telefonlardan gelen /rpc isteklerinde izin verilen yöntemler */
export const ALLOWED = new Set([
  'eth_chainId',
  'eth_blockNumber',
  'eth_getBalance',
  'eth_getTransactionCount',
  'eth_call',
  'eth_estimateGas',
  'eth_gasPrice',
  'eth_maxPriorityFeePerGas',
  'eth_sendRawTransaction',
  'eth_sendRawTransactionSync',
  'eth_getTransactionReceipt',
  'eth_getTransactionByHash', // viem bunu makbuz beklerken soruyor
  'eth_getBlockByNumber',
  'eth_getLogs',
]);

/** yöntem -> önbellek süresi (ms); Infinity = kalıcı */
const TTL = {
  eth_chainId: Infinity,
  eth_blockNumber: 250,
  eth_gasPrice: 250,
  eth_maxPriorityFeePerGas: 1000,
};
/** aynı anda gelen aynı isteği tek üst isteğe indirgenebilecek okumalar */
const SHAREABLE = new Set([
  'eth_chainId',
  'eth_blockNumber',
  'eth_gasPrice',
  'eth_maxPriorityFeePerGas',
  'eth_getBalance',
  'eth_getTransactionCount',
  'eth_call',
  'eth_getTransactionReceipt',
  'eth_getTransactionByHash',
  'eth_getBlockByNumber',
  'eth_getLogs',
  'eth_estimateGas',
]);

const TIMEOUT_MS = 6000;
const SYNC_TIMEOUT_MS = 12_000;
const cache = new Map(); // key -> { at, result }
const inflight = new Map(); // key -> Promise<{result}|{error}>
export const stats = { calls: 0, upstream: 0, cached: 0, shared: 0, failover: 0, byMethod: {} };

const RATE_LIMIT = /rate limit|too many requests|exceeded|capacity|try again later/i;

class Busy extends Error {}

function rest(u, status) {
  u.strikes = Math.min(u.strikes + 1, 4);
  u.until = Date.now() + 2000 * 2 ** (u.strikes - 1); // 2, 4, 8, 16 sn
  u.fail++;
  if (u.strikes >= 2) console.warn(`rpc: ${u.url} dinlendiriliyor (${status}), ${(u.until - Date.now()) / 1000} sn`);
}

function order() {
  const now = Date.now();
  const ready = UPSTREAMS.filter((u) => u.until <= now);
  const resting = UPSTREAMS.filter((u) => u.until > now).sort((a, b) => a.until - b.until);
  return [...ready, ...resting];
}

async function post(u, body, timeout) {
  const r = await fetch(u.url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  });
  const text = await r.text();
  if (r.status === 429 || r.status >= 500) throw new Busy(`HTTP ${r.status} ${text.slice(0, 80)}`);
  let j;
  try {
    j = JSON.parse(text);
  } catch {
    throw new Busy(`HTTP ${r.status} JSON değil: ${text.slice(0, 80)}`);
  }
  if (j?.error && (j.error.code === -32005 || j.error.code === -32007 || RATE_LIMIT.test(String(j.error.message)))) {
    throw new Busy(`rpc hatası ${j.error.code} ${j.error.message}`);
  }
  return j;
}

/**
 * Tek bir çağrıyı üst uçlara sırayla dener. Sonuç: { result } ya da { error: {code, message, data} }.
 * Bir uç JSON-RPC hatası (ör. revert, nonce) dönerse o hata aynen döner: bu "uç bozuk" demek değildir.
 */
async function upstreamCall(method, params) {
  const timeout = method === 'eth_sendRawTransactionSync' ? SYNC_TIMEOUT_MS : TIMEOUT_MS;
  let lastErr = 'uç yok';
  let tried = 0;
  for (const u of order()) {
    if (tried >= 3) break;
    tried++;
    if (tried > 1) stats.failover++;
    stats.upstream++;
    try {
      const j = await post(u, { jsonrpc: '2.0', id: 1, method, params }, timeout);
      u.strikes = 0;
      u.until = 0;
      u.ok++;
      if (j.error) {
        const msg = String(j.error.message || '');
        // gönderim: bu uç desteklemiyorsa sıradakini dene
        if (method === 'eth_sendRawTransactionSync' && (j.error.code === -32601 || /not (found|supported)|unknown method|does not exist/i.test(msg))) {
          lastErr = msg;
          continue;
        }
        // önceki uç zaman aşımına uğramış ama işlemi almış olabilir: aynı işlem, hash'i ver
        if (method === 'eth_sendRawTransaction' && tried > 1 && /already known|known transaction|already imported/i.test(msg)) {
          return { result: keccak256(params[0]) };
        }
        return { error: j.error };
      }
      return { result: j.result ?? null };
    } catch (e) {
      lastErr = e?.name === 'TimeoutError' ? 'zaman aşımı' : String(e?.message || e);
      rest(u, lastErr);
      // senkron gönderimde zaman aşımı: işlem gitmiş olabilir; başka uca tekrar yollamak yerine
      // istemci hash ile makbuz beklemeye geçsin
      if (method === 'eth_sendRawTransactionSync' && e?.name === 'TimeoutError') break;
    }
  }
  return { error: { code: -32005, message: `Zincir sunucuları şu an yoğun (${lastErr})` } };
}

/** Önbellek + birleştirme ile tek çağrı. */
export async function call(method, params = []) {
  stats.calls++;
  stats.byMethod[method] = (stats.byMethod[method] || 0) + 1;
  const ttl = TTL[method];
  const key = SHAREABLE.has(method) ? `${method}:${JSON.stringify(params)}` : null;
  if (key && (ttl || method === 'eth_getTransactionReceipt')) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < (hit.ttl ?? ttl)) {
      stats.cached++;
      return { result: hit.result };
    }
  }
  if (key && inflight.has(key)) {
    stats.shared++;
    return inflight.get(key);
  }
  const p = upstreamCall(method, params).then((out) => {
    if (ttl && key && 'result' in out && out.result !== null) cache.set(key, { at: Date.now(), result: out.result });
    // henüz bloğa girmemiş işlemin makbuzu: 300 ms boyunca aynı yanıtı ver (her telefon her an sormasın)
    else if (key && method === 'eth_getTransactionReceipt' && 'result' in out && out.result === null) {
      if (cache.size > 5000) for (const [k, v] of cache) if (v.ttl) cache.delete(k);
      cache.set(key, { at: Date.now(), result: null, ttl: 300 });
    }
    return out;
  });
  if (key) {
    inflight.set(key, p);
    p.finally(() => inflight.delete(key));
  }
  return p;
}

const MAX_BATCH = 25;

/** /rpc: telefonlardan gelen JSON-RPC gövdesi (tekil ya da toplu). Dönüş: [httpStatus, yanıt nesnesi]. */
export async function handleRpcBody(body) {
  const one = async (req) => {
    const id = req && (typeof req.id === 'number' || typeof req.id === 'string') ? req.id : null;
    if (!req || typeof req !== 'object' || req.jsonrpc !== '2.0' || typeof req.method !== 'string') {
      return { jsonrpc: '2.0', id, error: { code: -32600, message: 'geçersiz istek' } };
    }
    if (!ALLOWED.has(req.method)) return { jsonrpc: '2.0', id, error: { code: -32601, message: `izin yok: ${req.method}` } };
    const params = req.params === undefined ? [] : req.params;
    if (!Array.isArray(params)) return { jsonrpc: '2.0', id, error: { code: -32602, message: 'params dizi olmalı' } };
    const out = await call(req.method, params);
    return { jsonrpc: '2.0', id, ...out };
  };
  if (Array.isArray(body)) {
    if (body.length === 0 || body.length > MAX_BATCH) {
      return [400, { jsonrpc: '2.0', id: null, error: { code: -32600, message: `toplu istek 1-${MAX_BATCH} öğe olmalı` } }];
    }
    return [200, await Promise.all(body.map(one))];
  }
  const out = await one(body);
  return [out.error?.code === -32005 ? 503 : 200, out];
}

/** viem `custom` taşıyıcısı için: sunucunun kendi okumaları da aynı havuzu kullanır. */
export async function request({ method, params }) {
  const out = await call(method, params ?? []);
  if ('result' in out) return out.result;
  const err = new Error(out.error?.message || 'rpc hatası');
  err.code = out.error?.code;
  err.data = out.error?.data;
  throw err;
}
