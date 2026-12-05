"use client";

import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { movementCountdown, movementPhase } from "@/lib/movement/config";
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
  const boosts = data?.me?.boost;
  const cheers = data?.me?.cheer;
  const line =
    !address
      ? "Daily Boosts and Cheers · minimum of 500 G$"
      : `Boosts ${place(boosts?.rank)} · Cheers ${place(cheers?.rank)}`;

  return (
    <Link href="/movement" className={cn("flex items-center justify-between gap-3 rounded-2xl bg-ink px-3 py-2.5 text-white no-underline", className)}>
      <span>
        <span className="block text-[11px] font-bold uppercase tracking-widest text-yellow">{when} · G$ Movement Week</span>
        <span className="block text-sm font-bold">{line}</span>
      </span>
      <span className="shrink-0 text-xs font-bold text-yellow">Boards</span>
    </Link>
  );
}
