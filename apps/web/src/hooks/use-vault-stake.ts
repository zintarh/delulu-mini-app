"use client";

import { useCallback } from "react";
import { usePublicClient, useReadContracts } from "wagmi";
import { erc20Abi, formatUnits, keccak256, toHex, zeroAddress } from "viem";
import { REWARD_VAULT_ABI } from "@/lib/abi/reward-vault";
import { CELO_MAINNET_ID, GOODDOLLAR_ADDRESSES, getRewardVaultAddress } from "@/lib/constant";
import { useUnifiedWriteContract } from "@/hooks/use-unified-write-contract";
import { useAuth } from "@/hooks/use-auth";

const VAULT = (() => {
  try {
    return getRewardVaultAddress(CELO_MAINNET_ID);
  } catch {
    return undefined;
  }
})();
const G = GOODDOLLAR_ADDRESSES.mainnet as `0x${string}`;
/** G$ (a SuperToken) refusing the pull: "SuperToken: transfer amount exceeds allowance", or our friendly copy of it. */
const ALLOWANCE_ERROR = /exceeds allowance|insufficient allowance|approval hasn't gone through/i;

/**
 * The transaction was sent (G$ may already have left the wallet) but its
 * receipt didn't come back in time. Never tell the player "nothing was taken":
 * carry on with the hash and let the server confirm it.
 */
export class SentUnconfirmedError extends Error {
  constructor(public hash: `0x${string}`) {
    super("Sent — still confirming.");
  }
}

/** Purchase kinds, as the vault's `kind` (keccak256 of the name). */
export const PURCHASE = {
  STREAK_FREEZE: keccak256(toHex("STREAK_FREEZE")),
} as const;

/**
 * G$ a player holds inside the RewardVault (v3): stake-only credit (welcome
 * gift, referrals) and unclaimed rewards. Both can be staked straight from the
 * vault — no wallet G$ and no approval needed. `live` is false before the v3
 * upgrade (stakeCredit doesn't exist yet), and then everything reads 0.
 */
export function useVaultFunds(address: `0x${string}` | undefined) {
  const { data, refetch, isLoading } = useReadContracts({
    allowFailure: true,
    query: { enabled: !!VAULT && !!address, staleTime: 15_000 },
    contracts: address && VAULT
      ? [
          { address: VAULT, abi: REWARD_VAULT_ABI, functionName: "stakeCredit", args: [address, G], chainId: CELO_MAINNET_ID },
          { address: VAULT, abi: REWARD_VAULT_ABI, functionName: "pendingReward", args: [address, G], chainId: CELO_MAINNET_ID },
        ]
      : [],
  });
  const credit = data?.[0]?.status === "success" ? Number(formatUnits(data[0].result as bigint, 18)) : 0;
  const rewards = data?.[1]?.status === "success" ? Number(formatUnits(data[1].result as bigint, 18)) : 0;
  const live = data?.[0]?.status === "success";
  return { live, credit, rewards, total: credit + rewards, refetch, isLoading };
}

export type VaultStakeInput = {
  stakeAmountWei: bigint;
  /** Allow unclaimed rewards to cover what credit doesn't (a rollover). */
  useRewards: boolean;
  destinationType: number;
  cadence: number;
  totalPeriods: number;
  periodSeconds: number;
  firstDeadline: number;
  verifier?: `0x${string}`;
};

/** Stake from the vault (credit first, then rewards) and wait until it's mined. */
export function useVaultStake() {
  const publicClient = usePublicClient({ chainId: CELO_MAINNET_ID });
  const { writeContractAsync } = useUnifiedWriteContract();
  const owner = useAuth().address;

  /**
   * Approve the vault for `amountWei` G$ — skipped when an earlier approval already covers it
   * (one signature fewer). `force` approves anyway: the allowance we read is for the signed-in
   * address, and the wallet that actually signs can differ or a node can lag behind it.
   */
  const ensureAllowance = useCallback(
    async (amountWei: bigint, force = false) => {
      if (!VAULT || !publicClient) throw new Error("Not available right now.");
      if (owner && !force) {
        const allowance = await publicClient
          .readContract({ address: G, abi: erc20Abi, functionName: "allowance", args: [owner, VAULT] })
          .catch(() => 0n);
        if (allowance >= amountWei) return;
      }
      const approve = await writeContractAsync({ address: G, abi: erc20Abi, functionName: "approve", args: [VAULT, amountWei] });
      await publicClient.waitForTransactionReceipt({ hash: approve, timeout: 120_000 });
      // The node the next call is estimated on can lag the approval by a block or two, and the
      // cheer/purchase then fails with "exceeds allowance". Wait until the allowance shows.
      if (owner) {
        for (let i = 0; i < 10; i++) {
          const now = await publicClient
            .readContract({ address: G, abi: erc20Abi, functionName: "allowance", args: [owner, VAULT] })
            .catch(() => 0n);
          if (now >= amountWei) break;
          await new Promise((r) => setTimeout(r, 1500));
        }
      }
    },
    [owner, publicClient, writeContractAsync],
  );

  const stakeFromVaultAndWait = useCallback(
    async (i: VaultStakeInput): Promise<`0x${string}`> => {
      if (!VAULT) throw new Error("Rewards aren't available right now.");
      const hash = await writeContractAsync({
        address: VAULT,
        abi: REWARD_VAULT_ABI,
        functionName: "stakeFromVault",
        args: [G, i.stakeAmountWei, i.useRewards, i.destinationType, zeroAddress, i.cadence, i.totalPeriods, BigInt(i.periodSeconds), BigInt(i.firstDeadline), i.verifier ?? zeroAddress],
      });
      const receipt = await publicClient!.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (receipt.status !== "success") throw new Error("Staking didn't go through. Nothing was taken — try again.");
      return hash;
    },
    [publicClient, writeContractAsync],
  );

  /**
   * Send a vault call that pulls `amountWei` G$. If G$ says "exceeds allowance" (checked before
   * anything is sent): wait once for a lagging node, then approve again from the wallet that is
   * actually signing, then retry. Never surface "approval hasn't gone through" on the first try.
   */
  const sendPullingG = useCallback(
    async (amountWei: bigint, call: Parameters<typeof writeContractAsync>[0]): Promise<`0x${string}`> => {
      await ensureAllowance(amountWei);
      for (let attempt = 0; ; attempt++) {
        try {
          return await writeContractAsync(call);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (attempt >= 3 || !ALLOWANCE_ERROR.test(msg)) throw e;
          console.warn("[vault] allowance not seen yet — retrying", attempt + 1, msg);
          if (attempt === 1) await ensureAllowance(amountWei, true);
          else await new Promise((r) => setTimeout(r, 2500));
        }
      }
    },
    [ensureAllowance, writeContractAsync],
  );

  /** Pay G$ from the wallet into the pot for something in the app (approve + purchase). */
  const purchaseAndWait = useCallback(
    async (amountWei: bigint, kind: `0x${string}`, ref: `0x${string}`): Promise<`0x${string}`> => {
      if (!VAULT) throw new Error("Not available right now.");
      const hash = await sendPullingG(amountWei, { address: VAULT, abi: REWARD_VAULT_ABI, functionName: "purchase", args: [G, amountWei, kind, ref] });
      const receipt = await publicClient!.waitForTransactionReceipt({ hash, timeout: 120_000 });
      if (receipt.status !== "success") throw new Error("Payment didn't go through. Nothing was taken — try again.");
      return hash;
    },
    [sendPullingG, publicClient],
  );

  /** Cheer another player with G$ (approve only if needed, then cheer — signed by the player's own wallet); they get it minus the pot's cut. */
  const cheerAndWait = useCallback(
    async (to: `0x${string}`, amountWei: bigint, ref: `0x${string}`): Promise<`0x${string}`> => {
      if (!VAULT) throw new Error("Cheers aren't available right now.");
      const hash = await sendPullingG(amountWei, { address: VAULT, abi: REWARD_VAULT_ABI, functionName: "cheer", args: [to, G, amountWei, ref] });
      const receipt = await publicClient!.waitForTransactionReceipt({ hash, timeout: 120_000 }).catch(() => null);
      if (!receipt) throw new SentUnconfirmedError(hash);
      if (receipt.status !== "success") throw new Error("The cheer didn't go through. Nothing was taken — try again.");
      return hash;
    },
    [sendPullingG, publicClient],
  );

  return { stakeFromVaultAndWait, purchaseAndWait, cheerAndWait };
}
