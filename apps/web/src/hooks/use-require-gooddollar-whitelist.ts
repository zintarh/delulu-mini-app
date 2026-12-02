"use client";

import { useCallback, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { parseAbi } from "viem";
import { usePublicClient } from "wagmi";
import { useAuth } from "@/hooks/use-auth";
import { useClaimPanel } from "@/contexts/right-panel-context";
import type { GoodDollarWhitelistAction } from "@/lib/gooddollar-whitelist";
import { CELO_MAINNET_ID, isGoodDollarToken, GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { IDENTITY_ADDRESS } from "@/lib/identity/status";
import { useTokenBalance } from "@/hooks/use-token-balance";

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const ROOT_ABI = parseAbi([
  "function getWhitelistedRoot(address account) view returns (address)",
]);

/**
 * Before tipping or creating a delulu, ensure the wallet is GoodDollar-whitelisted.
 * If the user already holds G$ (sent from another account), skip the whitelist check —
 * the whitelist only gates zero-balance wallets that need to claim UBI first.
 */
export function useRequireGoodDollarWhitelist() {
  const { authenticated, address } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const celoClient = usePublicClient({ chainId: CELO_MAINNET_ID });
  const { openForWhitelist } = useClaimPanel();
  const [isChecking, setIsChecking] = useState(false);

  const { balance: gdBalance } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const gdBalanceNum = Number(gdBalance?.formatted ?? "0");
  const hasGdBalance = Number.isFinite(gdBalanceNum) && gdBalanceNum > 0;

  const ensureWhitelisted = useCallback(
    async (
      action: GoodDollarWhitelistAction,
      tokenAddress?: string,
    ): Promise<boolean> => {
      // Non-G$ tokens never need whitelist
      if (tokenAddress && !isGoodDollarToken(tokenAddress)) {
        return true;
      }
      if (!authenticated) {
        const redirect =
          action === "create" ? "/board" : pathname || "/";
        router.push(`/sign-in?redirect=${encodeURIComponent(redirect)}`);
        return false;
      }

      // User already holds G$ — whitelist is only required to claim UBI (zero-balance)
      if (hasGdBalance) return true;

      if (!address || !celoClient) {
        openForWhitelist(action);
        return false;
      }

      setIsChecking(true);
      try {
        // One Celo read. The SDK status call walks other chains when the
        // wallet has nothing to claim today.
        const root = await celoClient.readContract({
          address: IDENTITY_ADDRESS,
          abi: ROOT_ABI,
          functionName: "getWhitelistedRoot",
          args: [address as `0x${string}`],
        });
        if (root !== ZERO_ADDRESS) return true;
        openForWhitelist(action);
        return false;
      } catch {
        openForWhitelist(action);
        return false;
      } finally {
        setIsChecking(false);
      }
    },
    [address, authenticated, celoClient, hasGdBalance, openForWhitelist, pathname, router],
  );

  return { ensureWhitelisted, isChecking };
}
