// Vercel sunucu fonksiyonlarının ortak parçaları.
import { createPublicClient, custom, defineChain } from 'viem';
import { UPSTREAMS, request } from './_rpc.js';

export const monadTestnet = defineChain({
  id: 10143,
  name: 'Monad Testnet',
  nativeCurrency: { name: 'MON', symbol: 'MON', decimals: 18 },
  rpcUrls: { default: { http: ['https://testnet-rpc.monad.xyz'] } },
});

export const RPC_URLS = UPSTREAMS.map((u) => u.url);

/** Yedekli uç havuzu (api/_rpc.js): 429 / 5xx / zaman aşımında sıradaki uca geçer. */
export const poolTransport = () => custom({ request }, { retryCount: 0 });

export const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS || process.env.VITE_CONTRACT_ADDRESS || '';

export function publicClient() {
  return createPublicClient({
    chain: monadTestnet,
    transport: poolTransport(),
  });
}

export const GAME_ABI = [
  {
    type: 'function',
    name: 'getPlayers',
    stateMutability: 'view',
    inputs: [
      { name: 'offset', type: 'uint256' },
      { name: 'limit', type: 'uint256' },
    ],
    outputs: [
      {
        name: 'out',
        type: 'tuple[]',
        components: [
          { name: 'addr', type: 'address' },
          { name: 'name', type: 'string' },
          { name: 'level', type: 'uint8' },
          { name: 'best', type: 'uint8' },
          { name: 'cevher', type: 'uint32' },
          { name: 'wins', type: 'uint32' },
          { name: 'losses', type: 'uint32' },
          { name: 'burns', type: 'uint32' },
          { name: 'pendingBlock', type: 'uint64' },
          { name: 'lastMineBlock', type: 'uint64' },
          { name: 'duelId', type: 'uint64' },
          { name: 'tradeTo', type: 'address' },
          { name: 'tradeCevher', type: 'uint32' },
        ],
      },
    ],
  },
  { type: 'event', name: 'Registered', inputs: [{ name: 'player', type: 'address', indexed: true }, { name: 'name', type: 'string', indexed: false }] },
  {
    type: 'event',
    name: 'UpgradeStarted',
    inputs: [
      { name: 'player', type: 'address', indexed: true },
      { name: 'level', type: 'uint8', indexed: false },
      { name: 'targetBlock', type: 'uint64', indexed: false },
    ],
  },
  { type: 'event', name: 'Mined', inputs: [{ name: 'player', type: 'address', indexed: true }, { name: 'cevher', type: 'uint32', indexed: false }] },
  {
    type: 'event',
    name: 'UpgradeResult',
    inputs: [
      { name: 'player', type: 'address', indexed: true },
      { name: 'fromLevel', type: 'uint8', indexed: false },
      { name: 'toLevel', type: 'uint8', indexed: false },
      { name: 'success', type: 'bool', indexed: false },
      { name: 'roll', type: 'uint16', indexed: false },
      { name: 'odds', type: 'uint16', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'DuelStarted',
    inputs: [
      { name: 'duelId', type: 'uint256', indexed: true },
      { name: 'challenger', type: 'address', indexed: true },
      { name: 'opponent', type: 'address', indexed: true },
      { name: 'targetBlock', type: 'uint64', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'DuelResult',
    inputs: [
      { name: 'duelId', type: 'uint256', indexed: true },
      { name: 'winner', type: 'address', indexed: true },
      { name: 'loser', type: 'address', indexed: true },
      { name: 'roll', type: 'uint16', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'TradeOffered',
    inputs: [
      { name: 'from', type: 'address', indexed: true },
      { name: 'to', type: 'address', indexed: true },
      { name: 'cevher', type: 'uint32', indexed: false },
    ],
  },
  {
    type: 'event',
    name: 'TradeDone',
    inputs: [
      { name: 'a', type: 'address', indexed: true },
      { name: 'b', type: 'address', indexed: true },
      { name: 'cevher', type: 'uint32', indexed: false },
    ],
  },
];

export function json(res, status, body, cache) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (cache) res.setHeader('Cache-Control', cache);
  res.end(JSON.stringify(body, (_k, v) => (typeof v === 'bigint' ? v.toString() : v)));
}
