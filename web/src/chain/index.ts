import type { Addr, Chain } from './types';
import { MockChain } from './mock';
import { RealChain } from './real';

export * from './types';

const address = (import.meta.env.VITE_CONTRACT_ADDRESS as string | undefined)?.trim();
// Default: the game server's own /rpc proxy (same origin). The hall shares one IP and the public
// Monad RPCs rate-limit it (429), so phones never talk to them directly.
const rpc = (import.meta.env.VITE_RPC_URL as string | undefined)?.trim() || new URL('/rpc', location.href).href;

/** True when no contract address is configured and the in-memory simulation is used. */
export const isMock = !address;

export function createChain(onStatus?: (text: string) => void): Chain {
  if (address) {
    const real = new RealChain(address as Addr, rpc);
    real.onStatus = onStatus;
    return real;
  }
  return new MockChain();
}
