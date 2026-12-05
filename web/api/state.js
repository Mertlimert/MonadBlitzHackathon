// GET /api/state
// Bütün oyuncular + son olaylar. Kenar önbelleğinde 1 saniye tutulur; böylece aynı
// salondaki onlarca telefon RPC'yi ayrı ayrı yoklamaz, hepsi tek bir okumayı paylaşır.
import { decodeEventLog } from 'viem';
import { CONTRACT_ADDRESS, GAME_ABI, json, publicClient } from './_shared.js';

const WINDOW = 100n; // Monad RPC'lerinde eth_getLogs en fazla 100 blok
const WINDOWS = 3;

export default async function handler(req, res) {
  if (!CONTRACT_ADDRESS) return json(res, 500, { error: 'CONTRACT_ADDRESS tanımlı değil' });
  try {
    const client = publicClient();
    const head = await client.getBlockNumber();

    const ranges = [];
    for (let i = 0; i < WINDOWS; i++) {
      const to = head - BigInt(i) * WINDOW;
      const from = to - WINDOW + 1n;
      if (to < 0n) break;
      ranges.push([from < 0n ? 0n : from, to]);
    }

    const [players, ...logChunks] = await Promise.all([
      client.readContract({
        address: CONTRACT_ADDRESS,
        abi: GAME_ABI,
        functionName: 'getPlayers',
        args: [0n, 300n],
      }),
      ...ranges.map(([fromBlock, toBlock]) =>
        client.getLogs({ address: CONTRACT_ADDRESS, fromBlock, toBlock }).catch(() => [])
      ),
    ]);

    const events = [];
    for (const log of logChunks.flat()) {
      try {
        const ev = decodeEventLog({ abi: GAME_ABI, data: log.data, topics: log.topics });
        events.push({
          name: ev.eventName,
          args: ev.args,
          block: log.blockNumber,
          tx: log.transactionHash,
          logIndex: log.logIndex,
        });
      } catch {
        // tanımadığımız olay: geç
      }
    }
    events.sort((a, b) => (a.block === b.block ? a.logIndex - b.logIndex : a.block < b.block ? -1 : 1));

    return json(res, 200, { block: head, players, events }, 'public, s-maxage=1, stale-while-revalidate=3');
  } catch (e) {
    return json(res, 502, { error: String(e?.shortMessage || e?.message || e) });
  }
}
