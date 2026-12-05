// Bekçi: yarım kalan +basma ve düelloları kasadan kapatır.
// Kontrat zarı blockhash(hedef blok) ile atıyor; 256 blok (~77 sn) sonra blockhash 0 olur ve
// sonuç "tutmadı" sayılır: telefonu kilitlenen oyuncu +3 ve üstünde kılıcını yakar. Tarayıcı
// gizliyken işlemi kendisi bitiremediği için sunucu, hedef bloktan birkaç blok sonra settle çağırır.
// settleUpgrade / settleDuel herkese açık; sonucu yine zincirin zarı belirler, bekçi yalnızca tetikler.
import { encodeFunctionData, parseAbi } from 'viem';
import { CONTRACT_ADDRESS, publicClient } from './_shared.js';
import { treasury, treasuryCall } from './fund.js';

const ABI = parseAbi([
  'function settleUpgrade(address player)',
  'function settleDuel(uint256 duelId)',
  'function duels(uint256) view returns (address challenger, address opponent, uint64 targetBlock)',
]);
const AFTER = 4n; // hedef bloktan bu kadar sonra (oyuncunun kendisi bitirmediyse)
const BEFORE = 250n; // 256 blok sınırından önce
const RETRY_MS = 8000; // aynı iş için en sık deneme
const GAS = { settleUpgrade: 60_000n, settleDuel: 95_000n };

const last = new Map(); // iş anahtarı -> son deneme (ms)
const duelTargets = new Map(); // duelId -> targetBlock
let running = false;
let client = null;

export const keeperEnabled = () => !!treasury() && !!CONTRACT_ADDRESS && process.env.KEEPER !== '0';

async function trySettle(key, functionName, args) {
  const now = Date.now();
  if (now - (last.get(key) || 0) < RETRY_MS) return;
  last.set(key, now);
  const data = encodeFunctionData({ abi: ABI, functionName, args });
  try {
    // önce eth_call: başkası (ya da oyuncu) çoktan kapattıysa gas harcama
    await client.call({ account: treasury().address, to: CONTRACT_ADDRESS, data });
  } catch {
    return;
  }
  try {
    const hash = await treasuryCall(CONTRACT_ADDRESS, data, GAS[functionName]);
    console.log(`bekçi: ${functionName}(${args[0]}) -> ${hash}`);
  } catch (e) {
    console.warn(`bekçi: ${functionName} gönderilemedi`, e?.shortMessage || e?.message || e);
  }
}

/** /api/state yanıtının gövdesiyle çağrılır. */
export async function keep(stateBody) {
  if (running || !keeperEnabled()) return;
  running = true;
  try {
    client ||= publicClient();
    const s = JSON.parse(stateBody);
    const head = BigInt(s.block);
    for (const p of s.players || []) {
      const pending = BigInt(p.pendingBlock || 0);
      if (pending > 0n && head > pending + AFTER && head < pending + BEFORE) {
        await trySettle(`u:${p.addr.toLowerCase()}`, 'settleUpgrade', [p.addr]);
      }
      const duelId = BigInt(p.duelId || 0);
      if (duelId > 0n) {
        let target = duelTargets.get(duelId);
        if (target === undefined) {
          const out = await client.readContract({ address: CONTRACT_ADDRESS, abi: ABI, functionName: 'duels', args: [duelId] });
          target = BigInt(out[2]);
          if (target > 0n) duelTargets.set(duelId, target);
        }
        if (target > 0n && head > target + AFTER && head < target + BEFORE) {
          await trySettle(`d:${duelId}`, 'settleDuel', [duelId]);
        }
      }
    }
    if (last.size > 2000) for (const [k, t] of last) if (Date.now() - t > 60_000) last.delete(k);
    if (duelTargets.size > 2000) duelTargets.clear();
  } catch (e) {
    console.warn('bekçi', e?.message || e);
  } finally {
    running = false;
  }
}
