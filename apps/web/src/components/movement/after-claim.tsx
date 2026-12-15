"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { movementPhase } from "@/lib/movement/config";

/** Open the after-claim sheet once this visit's claim lands, during the live week. */
export function useMovementAfterClaim(claim: () => Promise<void>, hasClaimed: boolean) {
  const [open, setOpen] = useState(false);
  const tapped = useRef(false);
  useEffect(() => {
    if (tapped.current && hasClaimed && movementPhase() === "live") setOpen(true);
  }, [hasClaimed]);
  return {
    claim: async () => {
      tapped.current = true;
      await claim();
    },
    open,
    setOpen,
  };
}

/** After today's claim, during the campaign: the G$ is still theirs until they choose. */
export function MovementAfterClaim({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  if (movementPhase() !== "live") return null;
  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Your G$ is in your wallet">
      <div className="space-y-3 px-1 pb-2">
        <p className="text-sm text-muted-foreground">
          The claim does not count on G$ Movement. Keep today on your card, and top up your stake to earn more points every day you keep.
        </p>
        <Link href="/home" onClick={() => onOpenChange(false)} className="block rounded-2xl bg-ink px-4 py-3 text-center text-sm font-bold text-white">
          Top up my card
        </Link>
        <Link href="/explore" onClick={() => onOpenChange(false)} className="block rounded-2xl bg-yellow px-4 py-3 text-center text-sm font-bold text-ink">
          Join a Bingo
        </Link>
        <button type="button" onClick={() => onOpenChange(false)} className="block w-full rounded-2xl bg-secondary px-4 py-3 text-sm font-bold text-ink">
          Keep it in my wallet
        </button>
        <Link href="/leaderboard" onClick={() => onOpenChange(false)} className="block text-center text-sm font-semibold text-muted-foreground">
          See the board
        </Link>
      </div>
    </ResponsiveSheet>
  );
}
