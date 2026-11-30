"use client";

import Link from "next/link";
import { Camera } from "lucide-react";
import { BoostCard } from "@/components/bingo/boost-card";
import { MissionSticker } from "@/components/bingo/mission-stickers";
import { flexStatus } from "@/components/bingo/bingo-flex-card";
import { squareTint } from "@/lib/bingo/mission-art";
import type { BingoCardView, BingoView } from "@/lib/bingo/view";
import { cn } from "@/lib/utils";
import { ProofThumb } from "@/components/bingo/proof-thumb";

/**
 * A card you're playing, on Home. Each day is its icon. Today's icon opens
 * the Bingo page straight into the proof sheet.
 */
export function HomeBingoMini({
  bingo,
  card,
  slug,
  title,
  today,
  proofDue = false,
  onBoosted,
}: {
  bingo?: BingoView;
  card: BingoCardView;
  slug: string;
  title: string;
  /** Today's square, when a photo can still go in. */
  today?: number | null;
  proofDue?: boolean;
  onBoosted?: () => void | Promise<void>;
}) {
  const squares = card.squares.filter((s) => !s.bonus);
  const required = squares.length;
  const status = flexStatus(card, required);
  const page = `/bingo/${slug}`;
  const prove = `${page}?prove=1`;
  const todaySquare = today != null ? squares.find((s) => s.index === today) : null;
  const finishing = todaySquare?.state === "confirming";

  return (
    <div className="rounded-2xl border border-line bg-white p-4">
      <div className="flex items-center gap-2">
        <Link href={proofDue ? prove : page} className="min-w-0 flex-1 truncate text-[18px] font-bold leading-tight text-ink no-underline">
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

      <div className="mt-3 grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(3, required)}, minmax(0, 1fr))` }}>
        {squares.map((sq) => {
          const tint = squareTint(sq.index);
          const isToday = proofDue && today === sq.index;
          const missed = sq.state === "missed";
          return (
            <Link
              key={sq.index}
              href={isToday ? prove : page}
              aria-label={isToday ? `Add today's photo for ${sq.title}` : `Day ${sq.index + 1}: ${sq.title}`}
              className={cn(
                "relative flex aspect-square items-center justify-center overflow-hidden rounded-xl no-underline",
                isToday && "ring-2 ring-[#1f9a5b] ring-offset-2",
              )}
              style={{ background: tint.bg }}
            >
              {sq.photoUrl && !missed ? (
                <ProofThumb src={sq.photoUrl} px={200} className="absolute inset-0 h-full w-full object-cover" />
              ) : (
                <MissionSticker title={sq.title} size={22} muted={missed} className={cn(!isToday && sq.state === "empty" && "opacity-60")} />
              )}
            </Link>
          );
        })}
      </div>

      {proofDue ? (
        <Link
          href={prove}
          className="press-edge mt-3 flex h-11 items-center justify-center gap-2 rounded-2xl bg-yellow text-[14px] font-bold text-ink no-underline shadow-edge-yellow"
        >
          <Camera className="h-4 w-4" />
          {finishing ? "Finish today's photo" : `Add day ${(today ?? 0) + 1} photo`}
        </Link>
      ) : (
        <p className="m-0 mt-3 text-[13px] font-medium text-muted-foreground">{status.label}</p>
      )}
    </div>
  );
}
