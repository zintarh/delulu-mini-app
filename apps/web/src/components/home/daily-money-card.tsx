"use client";

import { afterVote } from "@/lib/vote-gate";
import { useEffect, useMemo, useState, useRef } from "react";
import { useReportHomeReady } from "@/components/home/home-ready";
import { formatUnits } from "viem";
import { Loader2, Lock } from "lucide-react";
import { CheckDot, Chest, CoinStack, GameButton, GameCard } from "@/components/ds";
import { useGoodDollarClaim } from "@/hooks/useGoodDollarClaim";
import { formatCountdown } from "@/components/home-stakes-hero";
import { useFaceCheck } from "@/contexts/right-panel-context";
import { useAuth } from "@/hooks/use-auth";
import { MovementAfterClaim, useMovementAfterClaim } from "@/components/movement/after-claim";
import { movementPhase } from "@/lib/movement/config";

/** When this wallet's next free-money claim opens — set after a claim, read on the next visit. */
const CLAIMED_UNTIL_KEY = (address: string) => `delulu:gd-claimed-until:${address.toLowerCase()}`;

function readClaimedUntil(address: string | undefined): number | null {
  if (!address || typeof window === "undefined") return null;
  try {
    const n = Number(window.localStorage.getItem(CLAIMED_UNTIL_KEY(address)));
    return Number.isFinite(n) && n > Date.now() ? n : null;
  } catch {
    return null;
  }
}

function writeClaimedUntil(address: string, until: number) {
  try {
    window.localStorage.setItem(CLAIMED_UNTIL_KEY(address), String(until));
  } catch {
    /* storage blocked — the card just shows its loading state next visit */
  }
}

function useNow(enabled: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled) return;
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, [enabled]);
  return now;
}

/**
 * "1:00 PM · in 4:59" — GoodDollar's claim day starts at a fixed time, not
 * midnight, so the clock time tells people *when* their money comes back
 * (the next claim is often later the same calendar day).
 */
function formatNextClaim(next: Date, now: number): string {
  const remainingSec = Math.floor((next.getTime() - now) / 1000);
  if (remainingSec <= 0) return "opening now…";
  const time = next.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const when = new Date(now).toDateString() === next.toDateString() ? time : `tomorrow ${time}`;
  return `${when} · in ${formatCountdown(remainingSec).label}`;
}

/** Shared by both cards: ticks only while a next-claim time is showing. */
function useNextClaimLabel(hasClaimed: boolean, nextClaimTime: Date | null) {
  const showing = hasClaimed && nextClaimTime != null;
  const now = useNow(showing);
  return showing ? formatNextClaim(nextClaimTime!, now) : null;
}

/** "empty": verified and not yet claimed, but GoodDollar has nothing to pay out right now. */
export type DailyMoneyState = "loading" | "verify" | "claimable" | "claimed" | "empty";

/** Presentational card — every state, no data fetching (see DailyMoneyCard). */
export function DailyMoneyCardView({
  state,
  amount,
  nextClaim,
  claiming = false,
  onClaim,
  onVerify,
}: {
  state: DailyMoneyState;
  amount?: string | null;
  /** Pre-formatted, e.g. "1:00 PM · in 4:59". */
  nextClaim?: string | null;
  claiming?: boolean;
  onClaim?: () => void;
  onVerify?: () => void;
}) {
  if (state === "loading") {
    return (
      <GameCard tone="green" className="flex items-center gap-3 py-3 pl-3.5 pr-3" aria-busy="true" aria-label="Loading free daily money">
        <CoinStack />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="label-mono truncate text-green-edge">Free daily money</span>
          <span className="h-7 w-28 animate-pulse rounded-md bg-green-line/60" />
          <span className="text-xs text-muted-foreground">From GoodDollar</span>
        </div>
      </GameCard>
    );
  }

  if (state === "verify") {
    return (
      <GameCard tone="blue" className="flex flex-col gap-3 p-3.5">
        <div className="flex items-center gap-3">
          <CoinStack locked />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <span className="label-mono truncate text-blue">Free daily money</span>
            <span className="text-base font-extrabold leading-tight">Claim free money every day</span>
            <span className="text-xs leading-snug text-muted-foreground">One quick face check · plus 10× points</span>
          </div>
        </div>
        <GameButton variant="blue" size="sm" full onClick={onVerify}>
          Verify &amp; claim
        </GameButton>
      </GameCard>
    );
  }

  return (
    <GameCard tone="green" className="flex items-center gap-3 py-3 pl-3.5 pr-3">
      <CoinStack />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="label-mono truncate text-green-edge">Free daily money</span>
        {state === "claimable" ? (
          <>
            <span className="truncate font-display text-[clamp(20px,7.2vw,28px)] font-extrabold leading-none">
              {amount} G$
            </span>
            <span className="truncate text-xs text-muted-foreground">From GoodDollar · ready now</span>
          </>
        ) : state === "empty" ? (
          <>
            <span className="text-base font-extrabold leading-tight">Nothing to claim yet</span>
            <span className="truncate text-xs text-muted-foreground">From GoodDollar · check back soon</span>
          </>
        ) : (
          <>
            <span className="text-base font-extrabold leading-tight">Claimed</span>
            {nextClaim ? (
              <span className="truncate text-xs text-muted-foreground">
                Next <span className="font-semibold tabular-nums text-ink">{nextClaim}</span>
              </span>
            ) : null}
          </>
        )}
      </div>
      {state === "claimable" ? (
        <GameButton variant="green" size="sm" className="shrink-0 px-4" onClick={onClaim} disabled={claiming}>
          {claiming ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Claim
        </GameButton>
      ) : state === "claimed" ? (
        <span className="animate-bounce-in">
          <CheckDot size={32} />
        </span>
      ) : null}
    </GameCard>
  );
}

/**
 * Free daily money (GoodDollar UBI) on Home and Rewards.
 * Verified: claim in one tap, then a countdown to the next claim.
 * Not verified: opens the claim/verify panel.
 */
export function DailyMoneyCard() {
  const { isInitialized, isWhitelisted, hasClaimed, entitlement, nextClaimTime, claim, isClaiming, sdkReady } =
    useGoodDollarClaim();
  const { start: startFaceCheck } = useFaceCheck();
  const nextClaim = useNextClaimLabel(hasClaimed, nextClaimTime);

  const amount = useMemo(() => {
    if (entitlement === null) return null;
    const n = parseFloat(formatUnits(entitlement, 18));
    return Number.isFinite(n) ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : null;
  }, [entitlement]);

  const canClaim = !hasClaimed && entitlement !== null && entitlement > 0n;
  const state: DailyMoneyState =
    !isInitialized
      ? "loading"
      : !isWhitelisted
        ? "verify"
        : canClaim
          ? "claimable"
          : hasClaimed
            ? "claimed"
            : "empty";

  // Already claimed today (remembered on this device until the next claim opens)?
  // Then don't render at all — not even a loading state — while GoodDollar answers.
  const { address } = useAuth();
  const [claimedUntil, setClaimedUntil] = useState<number | null>(() => readClaimedUntil(address));
  useEffect(() => setClaimedUntil(readClaimedUntil(address)), [address]);
  useEffect(() => {
    if (!address || !hasClaimed || !nextClaimTime) return;
    const until = nextClaimTime.getTime();
    writeClaimedUntil(address, until);
    setClaimedUntil(until);
  }, [address, hasClaimed, nextClaimTime]);
  // Bring the card back the moment the next claim opens, without a reload.
  useEffect(() => {
    if (!claimedUntil) return;
    const ms = claimedUntil - Date.now();
    if (ms <= 0 || ms > 2_147_000_000) return;
    const id = window.setTimeout(() => setClaimedUntil(null), ms + 1_000);
    return () => window.clearTimeout(id);
  }, [claimedUntil]);
  const knownClaimed = claimedUntil != null && claimedUntil > Date.now();

  useReportHomeReady("money", isInitialized || knownClaimed);

  // Claimed (or nothing to claim) → nothing to do here until the next window opens,
  // so Home doesn't carry a done card all day. Right after claiming in this visit,
  // the "Claimed" state shows briefly so the tap clearly worked, then folds away.
  const [justClaimed, setJustClaimed] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false);
  const prevState = useRef(state);
  useEffect(() => {
    const was = prevState.current;
    prevState.current = state;
    if (was === "claimable" && state === "claimed") {
      setJustClaimed(true);
      if (movementPhase() === "live") setMoveOpen(true);
      const id = window.setTimeout(() => setJustClaimed(false), 3500);
      return () => window.clearTimeout(id);
    }
  }, [state]);

  if (knownClaimed && !justClaimed && state !== "claimable") {
    return <MovementAfterClaim open={moveOpen} onOpenChange={setMoveOpen} />;
  }
  if ((state === "claimed" && !justClaimed) || state === "empty") {
    return <MovementAfterClaim open={moveOpen} onOpenChange={setMoveOpen} />;
  }

  return (
    <>
    <DailyMoneyCardView
      state={state}
      amount={amount}
      nextClaim={nextClaim}
      // The claim itself needs the wallet; until it connects the button waits.
      claiming={isClaiming || !sdkReady}
      onClaim={() => void afterVote(claim)}
      onVerify={startFaceCheck}
    />
    <MovementAfterClaim open={moveOpen} onOpenChange={setMoveOpen} />
    </>
  );
}

/**
 * Daily G$ chest on Rewards (design: Rewards.dc.html): yellow when today's
 * money is ready, blue verify prompt before face verification, quiet once
 * claimed.
 */
export function RewardsDailyCard() {
  const { isInitialized, isWhitelisted, hasClaimed, entitlement, nextClaimTime, claim, isClaiming, sdkReady } =
    useGoodDollarClaim();
  const { start: startFaceCheck } = useFaceCheck();
  const afterClaim = useMovementAfterClaim(claim, hasClaimed);
  const nextClaim = useNextClaimLabel(hasClaimed, nextClaimTime);
  const canClaim = !hasClaimed && entitlement !== null && entitlement > 0n;

  if (!isInitialized) {
    return <div className="h-12 animate-pulse rounded-2xl bg-line" aria-busy="true" />;
  }

  if (!isWhitelisted) {
    return (
      <div className="flex animate-rise items-center gap-4 rounded-[20px] border-2 border-blue-line bg-blue-soft p-4 shadow-edge-blue-line">
        <span className="relative">
          <Chest size={76} grey />
          <span className="absolute -bottom-1 -right-1 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-white bg-ink text-white">
            <Lock className="h-3 w-3" strokeWidth={2.6} />
          </span>
        </span>
        <div className="flex flex-1 flex-col gap-2">
          <div>
            <div className="text-base font-extrabold">Daily G$</div>
            <div className="label-mono mt-0.5 text-[10px] text-blue">Free every day · verify to unlock</div>
          </div>
          <GameButton variant="blue" size="sm" className="self-start" onClick={startFaceCheck}>
            Verify
          </GameButton>
        </div>
      </div>
    );
  }

  // Opened (or nothing to open): nothing to do here, so one slim row — the big
  // chest is only for when money is waiting.
  if (!canClaim) {
    return (
      <>
      <div className="flex animate-rise items-center gap-2.5 rounded-2xl border-2 border-line bg-white px-3 py-2 shadow-edge">
        <Chest size={28} grey />
        <span className="shrink-0 text-[13px] font-extrabold">Daily G$</span>
        <span className="label-mono min-w-0 flex-1 truncate text-right text-[10px] text-muted-foreground">
          {!hasClaimed ? "Nothing yet · check back soon" : nextClaim ? `Opened · next ${nextClaim}` : "Opened"}
        </span>
      </div>
      <MovementAfterClaim open={afterClaim.open} onOpenChange={afterClaim.setOpen} />
      </>
    );
  }

  return (
    <>
    <div className="flex animate-rise items-center gap-4 rounded-[20px] border-2 border-ink bg-white p-4 shadow-[0_4px_0_#161615]">
      <span className="inline-block animate-wiggle">
        <Chest size={76} />
      </span>
      <div className="flex flex-1 flex-col gap-2">
        <div>
          <div className="text-base font-extrabold">Daily G$</div>
          <div className="label-mono mt-0.5 text-[10px] text-green-edge">Face verified · ready</div>
        </div>
        <GameButton variant="ink" size="sm" className="self-start" onClick={() => void afterVote(afterClaim.claim)} disabled={isClaiming || !sdkReady}>
          {isClaiming || !sdkReady ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Open
        </GameButton>
      </div>
    </div>
    <MovementAfterClaim open={afterClaim.open} onOpenChange={afterClaim.setOpen} />
    </>
  );
}
