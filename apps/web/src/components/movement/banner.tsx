"use client";

import { MOVEMENT } from "@/lib/movement/config";
import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { movementCountdown, movementPhase, movementWeightsLabel } from "@/lib/movement/config";
import { cn } from "@/lib/utils";

const place = (rank: number | null | undefined) => (rank == null ? "—" : `#${rank}`);

/**
 * Home strip: your place on each campaign board. Not the season leaderboard.
 */
export function MovementBanner({ className }: { className?: string }) {
  const phase = movementPhase();
  const { address } = useAuth();
  const { data } = useMovement(address);
  if (phase === "after") return null;
  const clock = movementCountdown();
  const when = phase === "before" ? `Starts in ${clock.label}` : `Ends in ${clock.label}`;
  const me = data?.board?.me;
  const line = !address
    ? movementWeightsLabel()
    : me
      ? `${place(me.rank)} · score ${me.score.total} / 100`
      : phase === "before" ? movementWeightsLabel() : "Top up or cheer to get on the board";

  return (
    <Link href="/movement" className={cn("flex items-center justify-between gap-3 rounded-2xl bg-ink px-3 py-2.5 text-white no-underline", className)}>
      <span>
        <span className="block text-[11px] font-bold uppercase tracking-widest text-yellow">{when} · {MOVEMENT.name}</span>
        <span className="block text-sm font-bold">{line}</span>
      </span>
      <span className="shrink-0 text-xs font-bold text-yellow">Board</span>
    </Link>
  );
}
