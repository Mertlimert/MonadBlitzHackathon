// "Yazılı oran - gerçekleşen oran": sunucu, kontratın yüklendiği bloktan bu yana bütün UpgradeResult
// olaylarını 100'lük dilimlerle, RPC'yi boğmadan (dilim başına ~0,6 sn) okur ve seviye bazında sayar.
// Bellekte tutulur; yeniden başlatmada baştan sayar. GET /api/odds.
import { decodeEventLog, encodeEventTopics } from 'viem';
import { CONTRACT_ADDRESS, GAME_ABI, publicClient } from './_shared.js';

const STEP = 100n; // Monad'da eth_getLogs en fazla 100 blok
const PACE_MS = 600; // geriye doldururken dilimler arası
const FOLLOW_MS = 4000; // yetişince yeni blokları bu sıklıkla oku

const topic = encodeEventTopics({ abi: GAME_ABI, eventName: 'UpgradeResult' })[0];
const levels = Array.from({ length: 9 }, (_, i) => ({ level: i, odds: null, tries: 0, wins: 0 }));
let fromBlock = null;
let next = null; // okunacak ilk blok
let head = null;
let started = false;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function startOdds(deployBlock) {
  if (started || !CONTRACT_ADDRESS) return;
  started = true;
  fromBlock = BigInt(deployBlock || 0);
  next = fromBlock;
  void loop();
}

async function loop() {
  const client = publicClient();
  for (;;) {
    try {
      head = await client.getBlockNumber({ cacheTime: 0 });
      if (next > head) {
        await sleep(FOLLOW_MS);
        continue;
      }
      const to = next + STEP - 1n < head ? next + STEP - 1n : head;
      const logs = await client.getLogs({ address: CONTRACT_ADDRESS, fromBlock: next, toBlock: to, topics: [topic] });
      for (const log of logs) {
        try {
          const { args } = decodeEventLog({ abi: GAME_ABI, data: log.data, topics: log.topics });
          const l = levels[Number(args.fromLevel)];
          if (!l) continue;
          l.tries++;
          if (args.success) l.wins++;
          l.odds = Number(args.odds);
        } catch {
          /* başka olay */
        }
      }
      next = to + 1n;
      await sleep(next > head ? FOLLOW_MS : PACE_MS);
    } catch (e) {
      // RPC yoğun: aynı dilimi biraz sonra yeniden dene
      await sleep(3000);
    }
  }
}

export function oddsSummary() {
  return {
    from: fromBlock?.toString() ?? null,
    scannedTo: next !== null ? (next - 1n).toString() : null,
    head: head?.toString() ?? null,
    complete: next !== null && head !== null && next > head,
    levels: levels.map((l) => ({
      level: l.level,
      written: l.odds, // kontrattaki oran (baz puan, olaydan)
      tries: l.tries,
      wins: l.wins,
      actual: l.tries ? Math.round((l.wins / l.tries) * 10000) : null, // gerçekleşen (baz puan)
    })),
  };
}
