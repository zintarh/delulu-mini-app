"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { useHeldCashback } from "@/hooks/use-held-cashback";

const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 0 });

/**
 * Proof cashback waiting for a move today (lib/rewards/move-gate.ts): top up
 * that card to unlock it before midnight (a cheer only where there's nothing
 * left to top up). Never a dead end: one tap to the card — straight into its
 * top-up sheet, or to its cheers.
 */
export function HeldCashbackBanner({ address }: { address: `0x${string}` }) {
  const { data } = useHeldCashback(address);
  if (!data || data.total <= 0) return null;
  // Top-ups first: they're the move that unlocks a card.
  const first = data.cards.find((c) => c.slug && c.unlockBy === "top_up") ?? data.cards.find((c) => c.slug) ?? null;
  const topUp = data.cards.some((c) => c.unlockBy === "top_up");
  const cheer = data.cards.some((c) => c.unlockBy === "cheer");
  const how = topUp && cheer ? "Top up your card or cheer someone" : topUp ? "Top up your card" : "Cheer someone";
  const n = data.cards.length;
  return (
    <div className="flex items-center gap-3 rounded-2xl border-2 border-yellow-line bg-yellow-soft px-3.5 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-yellow">
        <Lock className="h-4 w-4 text-ink" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-extrabold leading-snug">+{fmt(data.total)} G$ waiting{n > 1 ? ` on ${n} cards` : ""}</p>
        <p className="label-mono m-0 mt-0.5 text-[10px] text-muted-foreground">{how} · before midnight</p>
      </div>
      {first ? (
        <Link
          href={`/bingo/${first.slug}#${first.unlockBy === "top_up" ? "top-up" : "players"}`}
          className="press-edge shrink-0 rounded-xl border-2 border-ink bg-ink px-3 py-1.5 text-xs font-bold text-white no-underline"
        >
          Unlock
        </Link>
      ) : null}
    </div>
  );
}
