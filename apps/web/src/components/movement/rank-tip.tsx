"use client";

import Link from "next/link";
import { Lulu } from "@/components/ds";
import { RankUpLink } from "@/components/rank-up";
import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { movementPhase } from "@/lib/movement/config";
import { rankTip } from "@/lib/movement/rank-tip";
import { cn } from "@/lib/utils";

const btn = "press-edge inline-flex h-10 flex-1 items-center justify-center rounded-full border-2 border-ink px-4 text-[13px] font-extrabold text-ink no-underline shadow-[0_2px_0_#161615]";

/**
 * After a proof, while G$ Movement is live: Lulu lets the player in on how to
 * climb, with the way to do it. Outside the round it's the usual "How to rank" link.
 * `onTopUp`: opens this card's own top-up sheet; null when the card can't be topped up any more.
 */
export function RankTip({ className, onNavigate, onTopUp }: { className?: string; onNavigate?: () => void; onTopUp?: (() => void) | null }) {
  const live = movementPhase() === "live";
  const { address } = useAuth();
  const { data, isFetched } = useMovement(live ? address : null);
  if (!live) return <RankUpLink className={className} onNavigate={onNavigate} />;
  // Wait for their numbers, so the tip doesn't change while they're reading it.
  if (!isFetched) return null;
  const board = data?.board;

  return (
    <div className={cn("w-full animate-rise rounded-[22px] border-2 border-ink bg-yellow-soft p-3.5 text-left shadow-[0_3px_0_#161615]", className)}>
      <div className="flex items-start gap-3">
        <span className="shrink-0">
          <Lulu size={52} mood="kept" wave />
        </span>
        <div className="min-w-0 flex-1">
          <p className="m-0 text-[12px] font-extrabold text-[#5c4a0a]">Psst, let me put you on 🤫</p>
          <p className="m-0 mt-0.5 text-[15px] font-extrabold leading-snug">{rankTip(board?.me ?? null, board?.daysSoFar ?? 1, data?.movesToday ?? 0)}</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        {onTopUp ? (
          <button type="button" onClick={onTopUp} className={cn(btn, "bg-yellow")}>
            Top up
          </button>
        ) : onTopUp === undefined ? (
          <Link href="/home#top-up" onClick={onNavigate} className={cn(btn, "bg-yellow")}>
            Top up
          </Link>
        ) : null}
        <Link href="/explore" onClick={onNavigate} className={cn(btn, "bg-white")}>
          Cheer someone
        </Link>
      </div>
    </div>
  );
}
