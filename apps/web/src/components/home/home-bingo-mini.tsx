"use client";

import Link from "next/link";
import { Camera } from "lucide-react";
import { BoostCard } from "@/components/bingo/boost-card";
import { MissionSticker } from "@/components/bingo/mission-stickers";
import { flexStatus } from "@/components/bingo/bingo-flex-card";
import { ProofThumb } from "@/components/bingo/proof-thumb";
import { fmtG } from "@/lib/bingo/format";
import { proofTimingLine } from "@/lib/next-step";
import type { BingoCardView, BingoView } from "@/lib/bingo/view";
import { cn } from "@/lib/utils";
import { bingoTheme, themeCssVars } from "@/lib/bingo/theme";
import type { CSSProperties } from "react";
import { movementPhase } from "@/lib/movement/config";
import { MovesToday } from "@/components/movement/moves-today";
import { useMovement } from "@/hooks/use-movement";
import { useAuth } from "@/hooks/use-auth";

/**
 * A card you're playing, on Home. A kept day shows the photo that filled it.
 * An empty day shows that day's icon. Today's square opens the proof sheet.
 * Wears the card's own colour (lib/bingo/theme.ts) instead of yellow.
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
  const keptCount = squares.filter((s) => s.state === "filled").length;
  // Starting stake plus every top-up, so the number grows when they add more.
  const staked = bingo?.me?.boost?.pot ?? card.stake;
  const timing =
    bingo?.me && bingo.me.phase !== "ended" && !bingo.me.missedDay
      ? proofTimingLine(bingo.me, bingo.enrollment === "rolling")
      : null;
  const { address } = useAuth();
  const { data: week } = useMovement(address);
  const weekLive = movementPhase() === "live";
  const boardRank = week?.board?.me?.rank;
  const theme = bingoTheme({ slug, title });
  // Scoped here: the yellow tokens inside this card take the card's colour.
  const vars = themeCssVars(theme) as CSSProperties | null;

  return (
    <div className={cn("rounded-2xl bg-white p-4", vars ? "border-2 border-yellow-line" : "border border-line")} style={vars ?? undefined}>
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

      <div className="mt-3">
        <div className="mb-2 flex items-center justify-between gap-2 text-[13px] font-semibold">
          <span>
            {keptCount} of {required} kept
          </span>
          <span className="font-bold text-ink">{fmtG(staked)} G$</span>
        </div>
        <div className="mb-2 h-1.5 overflow-hidden rounded-full bg-well">
          <div className="h-full rounded-full bg-[#1f9a5b]" style={{ width: `${required ? (keptCount / required) * 100 : 0}%` }} />
        </div>
        <div className="grid gap-1.5" style={{ gridTemplateColumns: `repeat(${Math.max(3, required)}, minmax(0, 1fr))` }}>
          {squares.map((sq) => {
            const done = sq.state === "filled";
            const missed = sq.state === "missed";
            const photo = !missed && sq.photoUrl ? sq.photoUrl : null;
            const isToday = !done && !missed && today === sq.index;
            return (
              <Link
                key={sq.index}
                href={isToday ? prove : page}
                aria-label={isToday ? `Add today's photo for ${sq.title}` : `Day ${sq.index + 1}: ${sq.title}`}
                className={cn(
                  "relative flex aspect-square items-center justify-center overflow-hidden rounded-lg border-2 no-underline",
                  done && "border-[#157041]",
                  isToday && "border-yellow-edge bg-yellow",
                  missed && "border-line bg-well",
                  !done && !isToday && !missed && "border-line bg-white",
                  photo && !done && "border-[#157041]",
                )}
              >
                {photo ? (
                  <ProofThumb src={photo} px={200} alt={sq.title} className="absolute inset-0 h-full w-full object-cover" />
                ) : (
                  <MissionSticker title={sq.title} size={20} muted={missed} palette={theme?.sticker} fallback={theme?.fallback} />
                )}
              </Link>
            );
          })}
        </div>
      </div>

      {proofDue ? (
        <Link
          href={prove}
          className="press-edge mt-3 flex h-11 items-center justify-center gap-2 rounded-2xl bg-yellow text-[14px] font-bold text-ink no-underline shadow-edge-yellow"
        >
          <Camera className="h-4 w-4" />
          {finishing ? "Finish today's photo" : `Add day ${(today ?? 0) + 1} photo`}
        </Link>
      ) : null}
      {weekLive ? (
        <Link href="/movement" className="mt-2 block text-[12px] font-bold text-ink no-underline">
          <MovesToday className="mb-1" />
          G$ Movement: split your G$ into 5 moves a day
          {boardRank != null ? ` · you’re #${boardRank}` : ""}.
        </Link>
      ) : null}
      <p className="m-0 mt-2 text-[12px] font-medium text-muted-foreground">{timing ?? status.label}</p>
    </div>
  );
}
