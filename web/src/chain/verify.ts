import { encodeAbiParameters, keccak256, type Hex } from 'viem';
import type { Addr } from './types';

/**
 * The contract's dice, recomputed on the phone (Demirci.sol):
 *   +basma: rollFor(h, player) = keccak256(abi.encode(blockHash, player, "basma")) % 10000
 *   düello: keccak256(abi.encode(blockHash, duelId, "duello")) % 10000
 * If the dice block is older than 256 blocks the contract sees a zero hash and uses 9999.
 */
const BPS = 10000n;
const ZERO_HASH = `0x${'0'.repeat(64)}` as Hex;

export function upgradeRoll(blockHash: Hex, player: Addr): number {
  if (blockHash === ZERO_HASH) return Number(BPS - 1n);
  const enc = encodeAbiParameters([{ type: 'bytes32' }, { type: 'address' }, { type: 'string' }], [blockHash, player, 'basma']);
  return Number(BigInt(keccak256(enc)) % BPS);
}

export function duelRoll(blockHash: Hex, duelId: bigint): number {
  if (blockHash === ZERO_HASH) return Number(BPS - 1n);
  const enc = encodeAbiParameters([{ type: 'bytes32' }, { type: 'uint256' }, { type: 'string' }], [blockHash, duelId, 'duello']);
  return Number(BigInt(keccak256(enc)) % BPS);
}
