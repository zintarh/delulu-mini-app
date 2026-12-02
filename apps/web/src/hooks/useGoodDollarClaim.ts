"use client";

import { useState, useCallback, useEffect } from "react";
import { formatUnits, parseAbi } from "viem";
import { usePublicClient } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/hooks/use-auth";
import { useClaimSDK } from "@/hooks/use-claim-sdk";
import { CELO_MAINNET_ID, GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { IDENTITY_ADDRESS } from "@/lib/identity/status";
import { recordAppEarned } from "@/lib/record-app-earned";

/** GoodDollar UBIScheme on Celo (production) — same address the citizen SDK uses. */
const UBI_SCHEME_ADDRESS = "0x43d72Ff17701B2DA814620735C39C620Ce0ea4A1" as const;
const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const READ_ABI = parseAbi([
  "function getWhitelistedRoot(address account) view returns (address)",
  "function checkEntitlement(address _member) view returns (uint256)",
  "function periodStart() view returns (uint256)",
  "function currentDay() view returns (uint256)",
]);
const DAY_MS = 86_400_000;

type DailyClaim = {
  isWhitelisted: boolean;
  entitlement: bigint | null;
  hasClaimed: boolean;
  nextClaimTime: Date | null;
};

/** One Celo read shared by every card that mounts this hook. */
const claimByAddress = new Map<string, { at: number; data: DailyClaim }>();
const claimInflight = new Map<string, Promise<DailyClaim>>();
const CLAIM_FRESH_MS = 60_000;

async function readDailyClaim(
  client: NonNullable<ReturnType<typeof usePublicClient>>,
  member: `0x${string}`,
  force: boolean,
): Promise<DailyClaim> {
  const key = member.toLowerCase();
  if (!force) {
    const hit = claimByAddress.get(key);
    if (hit && Date.now() - hit.at < CLAIM_FRESH_MS) return hit.data;
    const pending = claimInflight.get(key);
    if (pending) return pending;
  }

  const job = (async (): Promise<DailyClaim> => {
    const root = await client.readContract({
      address: IDENTITY_ADDRESS,
      abi: READ_ABI,
      functionName: "getWhitelistedRoot",
      args: [member],
    });
    const whitelisted = root !== ZERO_ADDRESS;
    let amount = 0n;
    let next: Date | null = null;
    if (whitelisted) {
      amount = await client.readContract({
        address: UBI_SCHEME_ADDRESS,
        abi: READ_ABI,
        functionName: "checkEntitlement",
        args: [member],
      });
      if (amount === 0n) {
        const [start, day] = await Promise.all([
          client.readContract({ address: UBI_SCHEME_ADDRESS, abi: READ_ABI, functionName: "periodStart" }),
          client.readContract({ address: UBI_SCHEME_ADDRESS, abi: READ_ABI, functionName: "currentDay" }),
        ]);
        const ref = new Date(Number(start) * 1000 + Number(day) * DAY_MS);
        next = ref < new Date() ? new Date(ref.getTime() + DAY_MS) : ref;
      }
    }
    return {
      isWhitelisted: whitelisted,
      entitlement: amount,
      hasClaimed: whitelisted && amount === 0n,
      nextClaimTime: next,
    };
  })();

  claimInflight.set(key, job);
  try {
    const data = await job;
    claimByAddress.set(key, { at: Date.now(), data });
    return data;
  } finally {
    if (claimInflight.get(key) === job) claimInflight.delete(key);
  }
}

export interface RefreshStatusResult {
  isWhitelisted: boolean;
  entitlement: bigint | null;
  hasClaimed: boolean;
}

export interface UseGoodDollarClaimReturn {
  isLoading: boolean;
  isClaiming: boolean;
  isVerifying: boolean;
  isWhitelisted: boolean;
  entitlement: bigint | null;
  hasClaimed: boolean;
  nextClaimTime: Date | null;
  claim: () => Promise<void>;
  refreshStatus: () => Promise<RefreshStatusResult>;
  startVerifying: () => void;
  stopVerifying: () => void;
  error: Error | null;
  isInitialized: boolean;
  /** True once the wallet-backed SDK is ready, so claim() can actually run. */
  sdkReady: boolean;
}

export function useGoodDollarClaim(): UseGoodDollarClaimReturn {
  const { address } = useAuth();
  const { claimSDK: claimSDKInstance, isReady } = useClaimSDK();
  const queryClient = useQueryClient();

  const [isClaiming, setIsClaiming] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [isWhitelisted, setIsWhitelisted] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [entitlement, setEntitlement] = useState<bigint | null>(null);
  const [hasClaimed, setHasClaimed] = useState(false);
  const [nextClaimTime, setNextClaimTime] = useState<Date | null>(null);
  /** Bumped when the next claim opens, to re-run the pre-SDK read below. */
  const [claimWindowTick, setClaimWindowTick] = useState(0);
  const [isInitialized, setIsInitialized] = useState(false);

  const isLoading = !isReady;
  const celoClient = usePublicClient({ chainId: CELO_MAINNET_ID });

  const applyClaim = useCallback((data: DailyClaim) => {
    setIsWhitelisted(data.isWhitelisted);
    setEntitlement(data.entitlement);
    setHasClaimed(data.hasClaimed);
    setNextClaimTime(data.nextClaimTime);
  }, []);

  // One Celo read for the whole page. The SDK's status call walks XDC and
  // Fuse whenever today's entitlement is already 0, which is the usual case
  // after a claim. That walk is what filled the console with dead Fuse hosts
  // and spent the rate limit before a proof could be sent.
  useEffect(() => {
    if (!address || !celoClient) {
      if (!address) setIsInitialized(false);
      return;
    }
    let cancelled = false;
    void readDailyClaim(celoClient, address as `0x${string}`, false)
      .then((data) => {
        if (cancelled) return;
        applyClaim(data);
        setIsInitialized(true);
      })
      .catch(() => {
        if (!cancelled) setIsInitialized(true);
      });
    return () => {
      cancelled = true;
    };
  }, [address, celoClient, claimWindowTick, applyClaim]);

  // Re-read once, when the next claim window opens.
  useEffect(() => {
    if (!hasClaimed || !nextClaimTime || !address) return;
    const delay = Math.max(0, nextClaimTime.getTime() - Date.now()) + 2_000;
    if (delay > 2_147_000_000) return;
    const id = setTimeout(() => {
      claimByAddress.delete(address.toLowerCase());
      setClaimWindowTick((t) => t + 1);
    }, delay);
    return () => clearTimeout(id);
  }, [hasClaimed, nextClaimTime, address]);

  // While the face-check modal is open, one whitelist read every 5s.
  useEffect(() => {
    if (!isVerifying || !address || !celoClient) return;
    const member = address as `0x${string}`;
    const id = setInterval(() => {
      void celoClient
        .readContract({
          address: IDENTITY_ADDRESS,
          abi: READ_ABI,
          functionName: "getWhitelistedRoot",
          args: [member],
        })
        .then((root) => {
          if (root === ZERO_ADDRESS) return;
          setIsWhitelisted(true);
          setIsVerifying(false);
          claimByAddress.delete(member.toLowerCase());
          setClaimWindowTick((t) => t + 1);
        })
        .catch(() => {});
    }, 5_000);
    return () => clearInterval(id);
  }, [isVerifying, address, celoClient]);

  const refreshStatus = useCallback(async (): Promise<RefreshStatusResult> => {
    if (!address || !celoClient) {
      return { isWhitelisted: false, entitlement: null, hasClaimed: false };
    }
    const member = address as `0x${string}`;
    claimByAddress.delete(member.toLowerCase());
    const data = await readDailyClaim(celoClient, member, true);
    applyClaim(data);
    setIsInitialized(true);
    return {
      isWhitelisted: data.isWhitelisted,
      entitlement: data.entitlement,
      hasClaimed: data.hasClaimed,
    };
  }, [address, celoClient, applyClaim]);

  const startVerifying = useCallback(() => {
    setIsVerifying(true);
  }, []);

  const stopVerifying = useCallback(() => {
    setIsVerifying(false);
  }, []);

  const claim = async () => {
    if (!claimSDKInstance) return;

    try {
      setIsClaiming(true);
      // Capture entitlement before claim — SDK clears it after a successful claim.
      const amountGd =
        entitlement != null && entitlement > BigInt(0)
          ? Number(formatUnits(entitlement, 18))
          : 0;

      await claimSDKInstance.claim();

      await new Promise((resolve) => setTimeout(resolve, 2000));

      // The claim SDK tops up CELO gas. Refresh the balance only — wiping
      // every query refetches the whole home screen at once.
      void queryClient.invalidateQueries({ queryKey: ["balance"] });

      recordAppEarned({
        address,
        amount: Number.isFinite(amountGd) ? amountGd : 0,
        tokenAddress: GOODDOLLAR_ADDRESSES.mainnet,
        kind: "ubi",
      });

      if (address && celoClient) {
        const member = address as `0x${string}`;
        claimByAddress.delete(member.toLowerCase());
        const data = await readDailyClaim(celoClient, member, true);
        applyClaim(data);
      }

      try {
        const confettiModule = await import("canvas-confetti");
        const confetti = confettiModule.default || confettiModule;
        if (confetti && typeof confetti === "function") {
          confetti({
            particleCount: 150,
            spread: 70,
            origin: { y: 0.6 },
            colors: ["#f6c324", "#2db36f", "#ec4899", "#161615"],
          });
        }
      } catch {
        // optional
      }
    } catch (error: unknown) {
      console.error("Claim failed:", error);
      setError(error instanceof Error ? error : new Error("Claim failed"));
    } finally {
      setIsClaiming(false);
    }
  };

  return {
    isLoading,
    isClaiming,
    isVerifying,
    isWhitelisted,
    entitlement,
    hasClaimed,
    nextClaimTime,
    claim,
    refreshStatus,
    startVerifying,
    stopVerifying,
    error,
    isInitialized,
    sdkReady: isReady,
  };
}
