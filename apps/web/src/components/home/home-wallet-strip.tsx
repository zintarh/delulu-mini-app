"use client";

import { useMemo } from "react";
import Link from "next/link";
import { MovementAfterClaim, useMovementAfterClaim } from "@/components/movement/after-claim";
import { movementMinLabel, movementPhase } from "@/lib/movement/config";
import { formatUnits } from "viem";
import { Gift, Loader2, ShieldCheck, ShoppingBag } from "lucide-react";
import { Coin } from "@/components/ds";
import { useReportHomeReady } from "@/components/home/home-ready";
import { useGoodDollarClaim } from "@/hooks/useGoodDollarClaim";
import { useGoodDollarPrice } from "@/hooks/use-gooddollar-price";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { useFaceCheck } from "@/contexts/right-panel-context";
import { GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { BUY_GD_URL } from "@/lib/buy-gd";
import { afterVote } from "@/lib/vote-gate";
import { cn } from "@/lib/utils";

/** Where to buy more G$ (lib/buy-gd.ts). Kept under the old name for existing imports. */
export const GET_GD_URL = BUY_GD_URL;

const fmtG = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, "")}M` : n >= 10_000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : Math.floor(n).toLocaleString("en-US");

/** "1:00 PM" / "tomorrow 1:00 PM" — GoodDollar's claim day starts at a fixed time. */
function nextLabel(next: Date | null) {
  if (!next) return null;
  const time = next.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return new Date().toDateString() === next.toDateString() ? time : `tomorrow ${time}`;
}

/**
 * Home's money row, in G$: what you hold, today's G$ price, and the two ways to
 * get more — the free daily claim (verify → claim → next time) and a swap.
 * Replaces the big daily-money card: one compact strip, always in the same place.
 */
export function HomeWalletStrip({ className }: { className?: string }) {
  const { formatted, isLoading: balanceLoading } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const { usd } = useGoodDollarPrice();
  const { isInitialized, isWhitelisted, hasClaimed, entitlement, nextClaimTime, claim, isClaiming, sdkReady } = useGoodDollarClaim();
  const { start: startFaceCheck } = useFaceCheck();
  const afterClaim = useMovementAfterClaim(claim, hasClaimed);
  const weekLive = movementPhase() === "live";
  useReportHomeReady("money", isInitialized);

  const balance = Number(formatted) || 0;
  const claimable = useMemo(() => (entitlement != null && entitlement > 0n && !hasClaimed ? Number(formatUnits(entitlement, 18)) : 0), [entitlement, hasClaimed]);
  const perK = usd ? usd * 1000 : null;

  const claimButton = !isInitialized ? (
    <span className="flex h-11 flex-1 items-center justify-center rounded-2xl bg-line">
      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
    </span>
  ) : !isWhitelisted ? (
    <button type="button" onClick={startFaceCheck} className={btn("bg-ink text-white shadow-edge-ink")}>
      <ShieldCheck className="h-4 w-4" /> Verify for free G$
    </button>
  ) : claimable > 0 ? (
    <button type="button" onClick={() => void afterVote(afterClaim.claim)} disabled={isClaiming || !sdkReady} className={btn("bg-green text-white shadow-edge-green")}>
      {isClaiming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />} Claim {fmtG(claimable)} G$
    </button>
  ) : (
    <span className={btn("bg-well text-muted-foreground shadow-none")}>
      <Gift className="h-4 w-4" /> {nextLabel(nextClaimTime) ? `Free G$ at ${nextLabel(nextClaimTime)}` : "Claimed today"}
    </span>
  );

  return (
    <section className={cn("rounded-2xl border border-line bg-white p-3.5 text-ink", className)} aria-label="Your G$">
      <div className="flex items-end justify-between gap-3">
        <Link href="/wallet" className="min-w-0 text-ink no-underline">
          <p className="m-0 flex items-center gap-1.5 text-[22px] font-bold leading-none tabular-nums">
            <Coin size={20} />
            {balanceLoading ? "…" : fmtG(balance)}
            <span className="text-[13px] font-medium text-muted-foreground">G$</span>
          </p>
        </Link>
        {perK ? (
          <p className="m-0 shrink-0 text-right text-[11px] font-semibold text-muted-foreground">
            G$ price
            <span className="block text-[13px] font-semibold text-ink">1K G$ ≈ ${perK < 0.1 ? perK.toFixed(3) : perK.toFixed(2)}</span>
          </p>
        ) : null}
      </div>
      <div className="mt-3 flex gap-2">
        {claimButton}
        <a href={GET_GD_URL} target="_blank" rel="noopener noreferrer" className={btn("flex-none border border-line bg-white px-4 text-ink shadow-none")}>
          <ShoppingBag className="h-4 w-4" /> Buy G$
        </a>
      </div>
      {weekLive ? (
        <Link href="/movement" className="mt-2 block text-[12px] font-bold text-ink no-underline">
          This week: a {movementMinLabel()} top-up or cheer ranks. Claim does not.
        </Link>
      ) : null}
      <MovementAfterClaim open={afterClaim.open} onOpenChange={afterClaim.setOpen} />
    </section>
  );
}

function btn(extra: string) {
  return cn("press-edge flex h-11 flex-1 items-center justify-center gap-1.5 rounded-2xl text-[13px] font-bold no-underline disabled:opacity-70", extra);
}
