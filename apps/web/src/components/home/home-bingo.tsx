"use client";

import Image from "next/image";
import Link from "next/link";
import { MissionSticker } from "@/components/bingo/mission-stickers";
import { bingoTheme } from "@/lib/bingo/theme";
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
 * away), then Bingos open to join — new Bingos first (made in the last
 * NEW_DAYS days, rotating), then the big-cashback 7-day ones, with at most
 * one small 3-day Bingo. First Week has its own offer at the top of Home
 * (HomeFirstWeek), so it is never repeated here.
 */
const MORE_TO_PLAY = 4;
const SHUFFLE_HOURS = 6;
/** A Bingo counts as new on Home for this long after it's made. */
const NEW_DAYS = 21;
const isNew = (b: BingoView) => !!b.createdAt && Date.now() - Date.parse(b.createdAt) < NEW_DAYS * 86_400_000;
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
  // New Bingos lead (the player hasn't played them: played ones are already left out of the list).
  const fresh = seededShuffle(open.filter(isNew), seed);
  const older = open.filter((b) => !isNew(b));
  const big = seededShuffle(older.filter((b) => maxCashback(b) >= BIG_CASHBACK), seed);
  const small = seededShuffle(older.filter((b) => maxCashback(b) < BIG_CASHBACK), seed);
  const slots = Math.max(0, MORE_TO_PLAY - mine.length - fresh.length);
  const picks = [...fresh, ...big.slice(0, Math.max(0, slots - (small.length ? 1 : 0))), ...small.slice(0, slots > 0 ? 1 : 0)];
  // Not enough: fill with whatever's left.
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

/**
 * A Bingo on Home, as a small advert: the card's cover photo (or its own
 * colours and big sticker until it has one), the name, and one line.
 */
function HomeBingoPick({ bingo, className }: { bingo: BingoView; className?: string }) {
  const { address } = useAuth();
  const { rules } = useStakeRules(address);
  const status = bingoStatus(bingo);
  const live = playing(bingo);
  const joinAt = lowestJoinableStake(bingo, rules);
  const theme = bingoTheme(bingo);
  const accent = theme?.badge ?? { bg: "#F6C324", text: "#161615" };
  const line = live
    ? status.text
    : bingo.joinable && joinAt != null
      ? `${fmtG(joinAt)} G$ · ${bingo.durationDays} days`
      : bingo.joinable
        ? "For new players"
        : status.text;
  const icon = bingo.missions.find((m) => !m.bonus)?.title ?? bingo.title;
  return (
    <Link
      href={`/bingo/${bingo.slug}`}
      className={cn(
        "relative flex h-[236px] w-[200px] shrink-0 snap-start flex-col justify-end overflow-hidden rounded-2xl text-white no-underline shadow-[0_3px_0_#161615] [contain:paint] lg:w-auto",
        live && "ring-[3px] ring-[#1f9a5b]",
        className,
      )}
      style={bingo.coverImageUrl ? undefined : { background: `linear-gradient(160deg, ${theme?.fill[0] ?? "#F6C324"} 0%, ${theme?.fill[1] ?? "#161615"} 100%)` }}
    >
      {bingo.coverImageUrl ? (
        <Image src={bingo.coverImageUrl} alt="" fill sizes="(min-width: 1024px) 320px, 200px" className="object-cover" />
      ) : (
        // No photo yet: the card's own sticker, big, on its colours.
        <span className="absolute inset-x-0 top-6 flex justify-center" aria-hidden>
          <MissionSticker title={icon} size={104} palette={theme?.sticker} fallback={theme?.fallback} className="drop-shadow-[0_4px_0_rgba(0,0,0,0.25)]" />
        </span>
      )}
      {/* Darken the bottom for the words; the picture above stays bright. */}
      <span className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black/90 via-black/55 to-transparent" aria-hidden />
      <span className="relative z-[1] flex flex-col gap-1 p-3">
        <span className="line-clamp-2 text-[18px] font-extrabold leading-tight [text-wrap:balance]">{bingo.title}</span>
        <span className={cn("text-[12px] font-semibold", live ? "text-[#8ef0b8]" : "text-white/85")}>{line}</span>
        <span
          className="mt-1 inline-flex w-fit items-center rounded-full px-2.5 py-1 text-[11px] font-extrabold uppercase"
          style={{ background: accent.bg, color: accent.text }}
        >
          {live ? "Open card" : "Play"} →
        </span>
      </span>
    </Link>
  );
}
