// GET /api/state
// Bütün oyuncular + son ~300 bloğun olayları. Aynı salondaki onlarca telefon RPC'yi ayrı ayrı
// yoklamaz: server.mjs bu yanıtı ~1 sn paylaşır (Vercel'de kenar önbelleği aynı işi görürdü).
//
// Olaylar artımlı okunur: süreç bellekte son 300 bloğun olaylarını tutar ve her çağrıda yalnızca
// yeni blokları ister. Böylece bir okuma, 300 bloğu baştan taramak yerine genelde 3 RPC çağrısıdır
// (blok numarası, oyuncu listesi, yeni bloklar). Public RPC yavaş ve IP başına sınırlı olduğu için önemli.
import { decodeEventLog } from 'viem';
import { CONTRACT_ADDRESS, GAME_ABI, json, publicClient } from './_shared.js';

const WINDOW = 100n; // Monad RPC'lerinde eth_getLogs en fazla 100 blok
const KEEP = 300n; // yanıtta tutulan blok sayısı

let client = null;
/** son okunan blok; bu blok dahil olaylar `events` içinde */
let lastTo = -1n;
/** tx:logIndex -> olay */
let events = new Map();

function decode(log) {
  try {
    const ev = decodeEventLog({ abi: GAME_ABI, data: log.data, topics: log.topics });
    return { name: ev.eventName, args: ev.args, block: log.blockNumber, tx: log.transactionHash, logIndex: log.logIndex };
  } catch {
    return null; // tanımadığımız olay
  }
}

export default async function handler(req, res) {
  if (!CONTRACT_ADDRESS) return json(res, 500, { error: 'CONTRACT_ADDRESS tanımlı değil' });
  try {
    client ||= publicClient();
    const head = await client.getBlockNumber({ cacheTime: 0 });
    const floor = head >= KEEP ? head - KEEP + 1n : 0n;
    let from = lastTo + 1n;
    if (from < floor) from = floor; // ilk okuma ya da uzun ara: yalnızca son 300 blok

    const ranges = [];
    for (let a = from; a <= head; a += WINDOW) ranges.push([a, a + WINDOW - 1n < head ? a + WINDOW - 1n : head]);

    const [players, ...chunks] = await Promise.all([
      client.readContract({ address: CONTRACT_ADDRESS, abi: GAME_ABI, functionName: 'getPlayers', args: [0n, 300n] }),
      ...ranges.map(([fromBlock, toBlock]) => client.getLogs({ address: CONTRACT_ADDRESS, fromBlock, toBlock })),
    ]);

    for (const log of chunks.flat()) {
      const ev = decode(log);
      if (ev) events.set(`${ev.tx}:${ev.logIndex}`, ev);
    }
    // uçlar arası geçişte bir uç birkaç blok geride olabilir: son blokları bir sonraki okumada yeniden iste
    // (olaylar tx:logIndex ile birleştiği için tekrar sorun değil)
    if (head - 3n > lastTo) lastTo = head - 3n;
    for (const [k, ev] of events) if (ev.block < floor) events.delete(k);

    const list = [...events.values()].sort((a, b) =>
      a.block === b.block ? a.logIndex - b.logIndex : a.block < b.block ? -1 : 1
    );
    return json(res, 200, { block: head, players, events: list }, 'public, s-maxage=1, stale-while-revalidate=3');
  } catch (e) {
    // bir pencere okunamadıysa lastTo ilerlemedi: sonraki çağrı aynı yerden devam eder
    return json(res, 502, { error: String(e?.shortMessage || e?.message || e) });
  }
}
