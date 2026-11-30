"use client";

import Link from "next/link";
import { Check } from "lucide-react";
import { BoostCard } from "@/components/bingo/boost-card";
import { flexStatus } from "@/components/bingo/bingo-flex-card";
import type { BingoCardView, BingoView } from "@/lib/bingo/view";
import { cn } from "@/lib/utils";
import { ProofThumb } from "@/components/bingo/proof-thumb";

/**
 * The habit you're on, as one path of days. Kept days are green, today is
 * yellow, the rest wait. The full board is on the Bingo page.
 */
export function HomeBingoMini({
  bingo,
  card,
  slug,
  title,
  today,
  onBoosted,
}: {
  bingo?: BingoView;
  card: BingoCardView;
  slug: string;
  title: string;
  /** Today's square, highlighted. */
  today?: number | null;
  onBoosted?: () => void | Promise<void>;
}) {
  const squares = card.squares.filter((s) => !s.bonus);
  const required = squares.length;
  const status = flexStatus(card, required);
  const href = `/bingo/${slug}`;
  const keptCount = squares.filter((s) => s.state !== "empty" && s.state !== "missed").length;
  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center gap-2">
        <Link href={href} className="min-w-0 flex-1 truncate text-[18px] font-bold leading-tight text-ink no-underline">
          {title}
        </Link>
        {bingo ? (
          <BoostCard
            bingo={bingo}
            onBoosted={onBoosted ?? (() => undefined)}
            label="Top up"
            className="h-8 border-line px-2.5 text-[11px] shadow-none"
          />
        ) : null}
      </div>

      <Link href={href} aria-label={`Open ${title}`} className="mt-3 block text-ink no-underline">
        <span className="flex items-center">
          {squares.map((sq, i) => {
            const kept = sq.state !== "empty" && sq.state !== "missed";
            const missed = sq.state === "missed";
            const isToday = today === sq.index && sq.state === "empty";
            return (
              <span key={sq.index} className="flex min-w-0 flex-1 items-center">
                {i > 0 ? <span className={cn("h-1 min-w-1 flex-1", kept ? "bg-[#1f9a5b]" : "bg-well")} /> : null}
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full",
                    kept && "bg-[#1f9a5b] text-white",
                    missed && "bg-line",
                    isToday && "bg-yellow shadow-edge-yellow",
                    !kept && !missed && !isToday && "bg-well",
                  )}
                >
                  {sq.photoUrl && !missed ? (
                    <ProofThumb src={sq.photoUrl} px={64} className="h-full w-full object-cover" />
                  ) : kept ? (
                    <Check className="h-4 w-4" strokeWidth={3} />
                  ) : null}
                </span>
              </span>
            );
          })}
        </span>
        <span className="mt-3 flex items-center justify-between gap-2 text-[13px] font-medium">
          <span className="text-muted-foreground">
            {keptCount} of {required} kept
          </span>
          <span className="rounded-full bg-[#e1f5ea] px-2 py-0.5 text-[12px] font-bold text-[#157041]">{status.label}</span>
        </span>
      </Link>
    </div>
  );
}
