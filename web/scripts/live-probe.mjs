// Canlı sitede TEK bir yeni cüzdanla oyuncu akışını ölçer (kasa 0,3 MON harcar; az çalıştır).
//   node scripts/live-probe.mjs [site] [rpc]
// Ölçtükleri: /api/fund -> bakiye gelme süresi, uzun Türkçe isimle kayıt, maden bekleme süresi
// istemcinin tahminiyle zincirin kabulü arasındaki fark (TasHenuzHazirDegil geri çevirmeleri),
// +basma başlat -> sonuç süresi.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createPublicClient, decodeErrorResult, encodeFunctionData, http, parseEventLogs } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';

const here = path.dirname(fileURLToPath(import.meta.url));
const abi = JSON.parse(fs.readFileSync(path.join(here, '..', 'src', 'chain', 'abi.json'), 'utf8'));
const SITE = process.argv[2] || 'https://oyun.stilsan.com';
const RPC = process.argv[3] || 'https://rpc.ankr.com/monad_testnet';
const CONTRACT = JSON.parse(fs.readFileSync(path.join(here, '..', '..', 'contracts', 'deployments', 'monadTestnet.json'), 'utf8')).address;
const keyFile = path.join(here, '.live-probe-key'); // aynı cüzdanı yeniden kullan (kasayı korumak için)
const pk = fs.existsSync(keyFile) ? fs.readFileSync(keyFile, 'utf8').trim() : generatePrivateKey();
fs.writeFileSync(keyFile, pk);
const acc = privateKeyToAccount(pk);
const pub = createPublicClient({ transport: http(RPC, { retryCount: 3 }) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(new Date().toISOString().slice(11, 23), ...a);
const GAS = { register: 140_000n, mine: 80_000n, startUpgrade: 60_000n, settleUpgrade: 60_000n };

let nonce;
async function send(fn, args = []) {
  const data = encodeFunctionData({ abi, functionName: fn, args });
  const raw = await acc.signTransaction({ chainId: 10143, type: 'eip1559', to: CONTRACT, data, nonce: nonce++, gas: GAS[fn], maxFeePerGas: 200_000_000_000n, maxPriorityFeePerGas: 2_000_000_000n });
  const t = Date.now();
  const hash = await pub.request({ method: 'eth_sendRawTransaction', params: [raw] });
  const r = await pub.waitForTransactionReceipt({ hash, pollingInterval: 300, timeout: 60_000 });
  let why = '';
  if (r.status !== 'success') {
    try {
      await pub.call({ account: acc.address, to: CONTRACT, data, blockNumber: r.blockNumber });
    } catch (e) {
      let c = e;
      for (let i = 0; c && i < 8; i++, c = c.cause) {
        const d = typeof c.data === 'string' ? c.data : c.data?.data;
        if (typeof d === 'string' && d.length >= 10) {
          try {
            why = decodeErrorResult({ abi, data: d }).errorName;
          } catch {
            /* */
          }
          break;
        }
      }
    }
  }
  log(`${fn} ${r.status} blok ${r.blockNumber} ${Date.now() - t} ms gas ${r.gasUsed}/${GAS[fn]} ${why} ${hash}`);
  return r;
}

log('cüzdan', acc.address, 'kontrat', CONTRACT);
let bal = await pub.getBalance({ address: acc.address });
if (bal === 0n) {
  const t = Date.now();
  const r = await fetch(`${SITE}/api/fund`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ address: acc.address }) });
  log('/api/fund', r.status, await r.text());
  for (let i = 0; i < 60 && bal === 0n; i++) {
    await sleep(500);
    bal = await pub.getBalance({ address: acc.address });
  }
  log('bakiye geldi', bal, 'süre', Date.now() - t, 'ms');
}
nonce = await pub.getTransactionCount({ address: acc.address, blockTag: 'pending' });
const me0 = await pub.readContract({ address: CONTRACT, abi, functionName: 'getPlayer', args: [acc.address] }).catch(() => null);
if (!me0?.name) {
  // 24 baytı aşan Türkçe isim: istemci 24 bayta kırpar; burada kırpmadan önce kontrat ne diyor bakalım
  const long = 'Çağlayan Şükrü Gümüşoğlu';
  log('isim bayt', new TextEncoder().encode(long).length);
  try {
    await pub.call({ account: acc.address, to: CONTRACT, data: encodeFunctionData({ abi, functionName: 'register', args: [long] }) });
    log('uzun isim kabul edilirdi');
  } catch (e) {
    log('uzun isim reddi:', e.shortMessage?.slice(0, 80));
  }
  await send('register', ['Hata Avcısı']);
}

// maden: istemci gibi, son kesim + 8 blok olduğunda gönder; geri çevrilmeleri say
const rounds = Number(process.argv[4] || 6);
let reverts = 0;
let last = 0n;
for (let i = 0; i < rounds; i++) {
  if (last) {
    for (;;) {
      const h = await pub.getBlockNumber({ cacheTime: 0 });
      if (h >= last + 8n) break;
      await sleep(250);
    }
  }
  const r = await send('mine');
  if (r.status !== 'success') reverts++;
  else last = r.blockNumber;
}
log(`maden: ${rounds} deneme, ${reverts} geri çevrildi`);

const me = await pub.readContract({ address: CONTRACT, abi, functionName: 'getPlayer', args: [acc.address] });
log('durum', me.level, 'cevher', me.cevher);
const cost = Number(await pub.readContract({ address: CONTRACT, abi, functionName: 'cost', args: [me.level] }));
if (me.cevher >= cost && me.level < 9) {
  const t = Date.now();
  const s = await send('startUpgrade');
  const ev = parseEventLogs({ abi, logs: s.logs, eventName: 'UpgradeStarted', strict: false })[0];
  const target = ev.args.targetBlock;
  for (;;) {
    const h = await pub.getBlockNumber({ cacheTime: 0 });
    if (h > target) break;
    await sleep(200);
  }
  const r = await send('settleUpgrade', [acc.address]);
  const res = parseEventLogs({ abi, logs: r.logs, eventName: 'UpgradeResult', strict: false })[0];
  log('basma sonucu', res?.args, 'toplam', Date.now() - t, 'ms');
}
log('bakiye', await pub.getBalance({ address: acc.address }));
