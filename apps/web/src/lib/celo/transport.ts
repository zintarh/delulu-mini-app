import { fallback, http, type HttpTransportConfig, type Transport } from "viem";

export const FORNO_URL = "https://forno.celo.org";

/**
 * Celo transport: the configured RPC (Alchemy) first, then the public forno
 * node. When Alchemy rate-limits ("Request exceeds defined limit") or is down,
 * calls move to forno instead of failing the player's action.
 */
export function celoTransport(primary?: string | null, config?: HttpTransportConfig): Transport {
  const url =
    primary || process.env.NEXT_PUBLIC_CELO_RPC_URL || process.env.NEXT_PUBLIC_RPC_URL || process.env.CELO_RPC_URL || FORNO_URL;
  if (url === FORNO_URL) return http(FORNO_URL, config);
  return fallback([http(url, { retryCount: 0, ...config }), http(FORNO_URL, config)]);
}
