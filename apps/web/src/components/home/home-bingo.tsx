"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import { bingoStatus } from "@/components/bingo/bingo-tile";
import { useBingoList } from "@/hooks/use-bingo";
import type { BingoView } from "@/lib/bingo/view";
import { FIRST_WEEK_SLUG } from "@/lib/bingo/first-week";
import { fmtG } from "@/lib/bingo/format";
import { seededShuffle, shuffleWindow } from "@/lib/shuffle";
import { useAuth } from "@/hooks/use-auth";
import { useStakeRules } from "@/hooks/use-stake-rules";
import { lowestJoinableStake } from "@/lib/bingo/stake-gate";

const playing = (b: BingoView) => !!b.me && b.me.status === "active" && !b.me.missedDay && b.me.phase !== "ended";

/**
 * Home's Bingo section: the cards you're playing first (next photo one tap
 * away), then Bingos open to join — the big-cashback 7-day ones, with at most
 * one small 3-day Bingo. First Week has its own offer at the top of Home
 * (HomeFirstWeek), so it is never repeated here.
 */
const MORE_TO_PLAY = 4;
const SHUFFLE_HOURS = 6;
/** A Bingo "worth it" on Home pays at least this much cashback at its top stake (the 7-day ones). */
const BIG_CASHBACK = 1_000;
const maxCashback = (b: BingoView) => Math.max(0, ...b.tiers.map((t) => (typeof t.completionReward === "number" ? t.completionReward : 0)));

export function HomeBingo({ newcomer = false, exclude = null }: { newcomer?: boolean; exclude?: string | string[] | null }) {
  const { bingos: all } = useBingoList();
  const { address } = useAuth();
  const hidden = new Set(exclude == null ? [] : Array.isArray(exclude) ? exclude : [exclude]);
  // Cards already shown above aren't repeated here. First Week has its own offer.
  const bingos = all?.filter((b) => !hidden.has(b.slug) && b.slug !== FIRST_WEEK_SLUG) ?? null;
  if (!bingos || bingos.length === 0) return null;

  const mine = bingos.filter(playing);
  // Open to join, or announced and starting soon.
  const open = bingos.filter((b) => !playing(b) && (b.joinable || b.cycle?.phase === "upcoming"));
  // Lead with the juicy ones (7-day, big cashback); at most one small 3-day Bingo, last.
  // Reshuffled every few hours (stable in between, so the page doesn't jump) — Explore has them all.
  const seed = `${address ?? "guest"}:${shuffleWindow(SHUFFLE_HOURS)}`;
  const big = seededShuffle(open.filter((b) => maxCashback(b) >= BIG_CASHBACK), seed);
  const small = seededShuffle(open.filter((b) => maxCashback(b) < BIG_CASHBACK), seed);
  const slots = Math.max(0, MORE_TO_PLAY - mine.length);
  const picks = [...big.slice(0, Math.max(0, slots - (small.length ? 1 : 0))), ...small.slice(0, 1)];
  // Not enough big ones: fill with whatever's left.
  const list = [...mine, ...picks, ...[...big, ...small].filter((b) => !picks.includes(b))].slice(0, MORE_TO_PLAY);
  if (list.length === 0) return null;

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-[20px] font-bold tracking-[-0.01em]">{newcomer ? "Pick a bingo to play" : "More bingos to play"}</h2>
        <Link href="/explore" className="text-[14px] font-semibold text-muted-foreground no-underline hover:text-ink">
          See all
        </Link>
      </div>
      <div className="-mx-5 flex snap-x snap-mandatory gap-3 overflow-x-auto px-5 pb-1 scrollbar-hide lg:mx-0 lg:grid lg:grid-cols-2 lg:gap-3 lg:overflow-visible lg:px-0 lg:pb-0">
        {list.map((b, i) => (
          <HomeBingoPick key={b.id} bingo={b} className={i >= 4 ? "lg:hidden" : undefined} />
        ))}
      </div>
    </section>
  );
}

/** A Bingo on Home: the name, then one line. The board stays on its own page. */
function HomeBingoPick({ bingo, className }: { bingo: BingoView; className?: string }) {
  const { address } = useAuth();
  const { rules } = useStakeRules(address);
  const status = bingoStatus(bingo);
  const live = playing(bingo);
  const joinAt = lowestJoinableStake(bingo, rules);
  const line = live
    ? status.text
    : bingo.joinable && joinAt != null
      ? `${fmtG(joinAt)} G$ · ${bingo.durationDays} days`
      : bingo.joinable
        ? "For new players"
        : status.text;
  return (
    <Link
      href={`/bingo/${bingo.slug}`}
      className={cn(
        "flex w-[200px] shrink-0 snap-start flex-col justify-between rounded-2xl border bg-white p-3.5 text-ink no-underline lg:w-auto",
        live ? "border-[#1f9a5b]" : "border-line",
        className,
      )}
    >
      <span className="line-clamp-2 text-[16px] font-bold leading-snug">{bingo.title}</span>
      <span className={cn("mt-2 text-[13px] font-medium", live ? "text-[#157041]" : "text-muted-foreground")}>{line}</span>
    </Link>
  );
}

