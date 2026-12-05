// POST /api/fund  { address, k }
// Oyuncunun tarayıcısındaki geçici cüzdana işlem ücreti için küçük bir miktar testnet MON yollar.
// Oyuncu cüzdan kurmaz, onay penceresi görmez; ücreti oyun kasası karşılar.
import { createWalletClient, isAddress, parseEther } from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import { json, monadTestnet, poolTransport, publicClient } from './_shared.js';

const AMOUNT = parseEther(process.env.FUND_AMOUNT || '0.3');
const MIN_BALANCE = parseEther(process.env.FUND_MIN_BALANCE || '0.06');
const ROOM_KEY = process.env.ROOM_KEY || '';
const PER_ADDRESS_LIMIT = Number(process.env.FUND_LIMIT || 6);

// Tek süreçte (server.mjs) kalıcı; sunucusuz ortamda yalnızca aynı örnek içinde kaba bir fren.
const counts = new Map();
// Yakın zamanda fonlanan adresler: işlem daha bloğa girmeden gelen ikinci istek çift ödeme yapmasın.
const recent = new Map();
const RECENT_MS = 20_000;
// Kasa işlemleri sırayla gönderilir; nonce yerelde sayılır (aynı anda gelen istekler çakışmasın).
let queue = Promise.resolve();
let nextNonce = null;
function serial(fn) {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

async function readBody(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') return JSON.parse(req.body || '{}');
  const chunks = [];
  for await (const c of req) chunks.push(c);
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
}

export default async function handler(req, res) {
  if (req.method === 'OPTIONS') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Headers', 'content-type');
    res.statusCode = 204;
    return res.end();
  }
  if (req.method !== 'POST') return json(res, 405, { error: 'POST gerekli' });

  const key = process.env.TREASURY_KEY;
  if (!key) return json(res, 500, { error: 'TREASURY_KEY tanımlı değil' });

  let body;
  try {
    body = await readBody(req);
  } catch {
    return json(res, 400, { error: 'gövde okunamadı' });
  }
  const address = body?.address;
  if (!address || !isAddress(address, { strict: false })) return json(res, 400, { error: 'adres geçersiz' });
  if (ROOM_KEY && body?.k !== ROOM_KEY) return json(res, 403, { error: 'oda anahtarı yanlış' });

  const who = address.toLowerCase();
  const used = counts.get(who) || 0;
  if (used >= PER_ADDRESS_LIMIT) return json(res, 429, { error: 'bu cüzdan için sınır doldu' });
  const last = recent.get(who);
  if (last && Date.now() - last < RECENT_MS) return json(res, 200, { ok: true, funded: false, pending: true });

  try {
    const pub = publicClient();
    const balance = await pub.getBalance({ address });
    if (balance >= MIN_BALANCE) return json(res, 200, { ok: true, funded: false, balance });

    const account = privateKeyToAccount(key.startsWith('0x') ? key : `0x${key}`);
    const wallet = createWalletClient({
      account,
      chain: monadTestnet,
      transport: poolTransport(),
    });
    const gasPrice = await pub.getGasPrice();

    const result = await serial(async () => {
      if (recent.has(who) && Date.now() - recent.get(who) < RECENT_MS) return { ok: true, funded: false, pending: true };
      let lastError;
      for (let attempt = 0; attempt < 4; attempt++) {
        try {
          const chainNonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
          const nonce = nextNonce !== null && nextNonce > chainNonce ? nextNonce : chainNonce;
          const hash = await wallet.sendTransaction({
            to: address,
            value: AMOUNT,
            gas: 21000n,
            nonce,
            maxFeePerGas: gasPrice * 2n,
            maxPriorityFeePerGas: 2_000_000_000n,
          });
          nextNonce = nonce + 1;
          counts.set(who, used + 1);
          recent.set(who, Date.now());
          return { ok: true, funded: true, tx: hash, amount: AMOUNT };
        } catch (e) {
          lastError = e;
          nextNonce = null; // zincirden yeniden oku
          await new Promise((r) => setTimeout(r, 350 + Math.random() * 400));
        }
      }
      return { error: String(lastError?.shortMessage || lastError?.message || lastError) };
    });
    if (recent.size > 5000) for (const [k, t] of recent) if (Date.now() - t > RECENT_MS) recent.delete(k);
    return json(res, result.error ? 502 : 200, result);
  } catch (e) {
    return json(res, 502, { error: String(e?.shortMessage || e?.message || e) });
  }
}

// ───────── kasadan başka işlemler (bekçi: takılı +basma / düello kapatma) ─────────
// Fon gönderimiyle AYNI sıra ve nonce sayacını kullanır: iki iş birbirinin nonce'unu ezmez.
let treasuryAccount = null;
export function treasury() {
  const k = process.env.TREASURY_KEY;
  if (!k) return null;
  treasuryAccount ||= privateKeyToAccount(k.startsWith('0x') ? k : `0x${k}`);
  return treasuryAccount;
}

/** Kasadan sözleşme çağrısı: yerelde imzalar, havuz üzerinden yollar, hash döner (makbuz beklemez). */
export async function treasuryCall(to, data, gas) {
  const account = treasury();
  if (!account) throw new Error('TREASURY_KEY tanımlı değil');
  const pub = publicClient();
  const gasPrice = await pub.getGasPrice();
  return serial(async () => {
    const chainNonce = await pub.getTransactionCount({ address: account.address, blockTag: 'pending' });
    const nonce = nextNonce !== null && nextNonce > chainNonce ? nextNonce : chainNonce;
    try {
      const raw = await account.signTransaction({
        chainId: monadTestnet.id,
        type: 'eip1559',
        to,
        data,
        gas,
        nonce,
        maxFeePerGas: gasPrice * 2n,
        maxPriorityFeePerGas: 2_000_000_000n,
        value: 0n,
      });
      const hash = await pub.request({ method: 'eth_sendRawTransaction', params: [raw] });
      nextNonce = nonce + 1;
      return hash;
    } catch (e) {
      nextNonce = null;
      throw e;
    }
  });
}
