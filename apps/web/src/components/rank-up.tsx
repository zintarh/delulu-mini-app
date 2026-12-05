"use client";

import Link from "next/link";
import { ChevronRight, Gift, Sprout, TrendingUp } from "lucide-react";
import { LOW_STAKE_POINTS, NEWCOMER_WINDOW_DAYS, POINTS_PER_STAKE_DIVISOR, REGULAR_MIN_STAKE, seasonPointsForStake } from "@/lib/season/rules";
import { CONSISTENCY_BOOST_PER_DAY } from "@/lib/leaderboard/windows";
import { MOVEMENT, movementIsContest, movementMinLabel } from "@/lib/movement/config";
import { ACTIVE_POT } from "@/lib/pool/tickets";
import { cn } from "@/lib/utils";

/**
 * After a proof: "How to rank higher" → How to earn #rank. The welcome bonus
 * and a new player's first week carry the start; after that the stake does the
 * work (points = stake ÷ 10 a kept day, weekly reward by stake range). Numbers
 * come from lib/season/rules.ts and lib/pool/tickets.ts, never retyped.
 */
export function RankUpLink({ className, onNavigate }: { className?: string; onNavigate?: () => void }) {
  const contest = movementIsContest();
  return (
    <Link
      href={contest ? "/leaderboard" : "/how-to-earn#rank"}
      onClick={onNavigate}
      className={cn("flex w-full items-center gap-3 rounded-2xl border-2 border-ink bg-yellow py-2.5 pl-3 pr-2 text-left text-ink no-underline shadow-[0_3px_0_#161615]", className)}
    >
      <TrendingUp className="h-6 w-6 shrink-0" strokeWidth={2.6} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] font-extrabold leading-tight">{contest ? "How to rank this week" : "How to rank higher"}</span>
        <span className="block text-[11px] font-bold text-[#5c4a0a]">
          {contest
            ? `Top up or cheer a ${movementMinLabel()}`
            : "Points, stakes and what changes after your first week"}
        </span>
      </span>
      <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
    </Link>
  );
}

const BOOST = Math.round(CONSISTENCY_BOOST_PER_DAY * 100);
const pts = (stake: number) => seasonPointsForStake(stake).toLocaleString("en-US");

/** How to earn: what the leaderboard counts, and why the stake matters more after week one. */
export function RankUpSection({ className }: { className?: string }) {
  if (movementIsContest()) {
    const min = movementMinLabel();
    const potG = ACTIVE_POT.weeklyG.toLocaleString("en-US");
    return (
      <section id="rank" className={cn("scroll-mt-20", className)} aria-label="How to rank this week">
        <h2 className="m-0 mb-1 text-[20px] font-extrabold tracking-[-0.015em]">How to rank this week</h2>
        <p className="m-0 mb-3 text-[13px] font-semibold leading-snug text-muted-foreground">
          G$ Movement Week ranks by the G$ you top up and cheer, not season points. A {min} counts, and it adds up. Come back every day — miss a day and your streak resets. A tie goes to more times.
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="rounded-[20px] border-2 border-ink bg-white p-3.5 shadow-[0_3px_0_#000]">
            <p className="label-mono m-0 text-[10px] text-muted-foreground">Daily Boosts</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Top up a card you joined</p>
            <p className="m-0 mt-1 text-[13px] font-bold leading-snug">
              First {MOVEMENT.dailyBoostCap} today on each card of a {min} rank.
            </p>
          </div>
          <div className="rounded-[20px] border-2 border-ink bg-yellow-soft p-3.5 shadow-[0_3px_0_#000]">
            <p className="label-mono m-0 text-[10px] text-muted-foreground">Cheers</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Cheer someone else&apos;s card</p>
            <p className="m-0 mt-1 text-[13px] font-bold leading-snug">
              A {min} ranks you. You can cheer as many cards as you want.
            </p>
          </div>
        </div>
        <p className="m-0 mt-3 text-[13px] font-semibold leading-snug text-muted-foreground">
          This week&apos;s {potG} G$ pot (≈ ${ACTIVE_POT.weeklyUsd}) is paid by hand. Nobody is paid more than ${MOVEMENT.capUsd}.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/leaderboard" className="press-edge inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-ink px-3.5 py-2 text-[13px] font-extrabold text-white no-underline">
            See the board <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
          <Link href="/home#top-up" className="inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-[13px] font-extrabold text-ink no-underline">
            Top up
          </Link>
          <Link href="/explore" className="inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-yellow px-3.5 py-2 text-[13px] font-extrabold text-ink no-underline">
            Cheer someone
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section id="rank" className={cn("scroll-mt-20", className)} aria-label="How to rank higher">
      <h2 className="m-0 mb-1 text-[20px] font-extrabold tracking-[-0.015em]">How to rank higher</h2>
      <p className="m-0 mb-3 text-[13px] font-semibold leading-snug text-muted-foreground">
        The leaderboard ranks by points. Points come from your stake, so the more you stake on your goal, the higher you climb.
      </p>

      <div className="rounded-[20px] border-2 border-ink bg-white p-3.5 shadow-[0_3px_0_#000]">
        <p className="label-mono m-0 text-[10px] text-muted-foreground">Every day you keep</p>
        <p className="m-0 mt-0.5 font-display text-[22px] font-extrabold leading-tight">Points = your stake ÷ {POINTS_PER_STAKE_DIVISOR}</p>
        <p className="m-0 mt-1 text-[13px] font-bold">
          1,000 G$ = {pts(1_000)} pts · 10,000 G$ = {pts(10_000)} pts · 100,000 G$ = {pts(100_000)} pts
        </p>
        <p className="m-0 mt-1 text-[12px] font-semibold text-muted-foreground">
          Under {REGULAR_MIN_STAKE.toLocaleString("en-US")} G$ it&apos;s only {LOW_STAKE_POINTS} pts a day. Keep your streak going and each day adds {BOOST}% more.
        </p>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <div className="rounded-[20px] border-2 border-green-line bg-green-soft p-3.5">
          <p className="m-0 flex items-center gap-1.5 text-[14px] font-extrabold text-green-edge">
            <Sprout className="h-4 w-4" aria-hidden /> Your first weeks
          </p>
          <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0 text-[13px] font-bold leading-snug">
            <li>A one-time welcome bonus on Your First Week card</li>
            <li>Your first {NEWCOMER_WINDOW_DAYS} days pay like a 1,000 G$ stake in the weekly pool</li>
          </ul>
        </div>
        <div className="rounded-[20px] border-2 border-ink bg-yellow-soft p-3.5">
          <p className="m-0 flex items-center gap-1.5 text-[14px] font-extrabold">
            <TrendingUp className="h-4 w-4" aria-hidden /> After that
          </p>
          <ul className="m-0 mt-1.5 flex list-none flex-col gap-1 p-0 text-[13px] font-bold leading-snug">
            <li>The welcome bonus is done. Your stake earns for you</li>
            <li>Bigger stake = more points and a higher weekly reward</li>
          </ul>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Link href="/play" className="press-edge inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-ink px-3.5 py-2 text-[13px] font-extrabold text-white no-underline">
          Stake more on a goal <ChevronRight className="h-4 w-4" aria-hidden />
        </Link>
        <Link href="/how-to-earn#tickets" className="inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-[13px] font-extrabold text-ink no-underline">
          What your stake pays
        </Link>
        <Link href="/how-to-earn#climb" className="inline-flex items-center gap-1.5 rounded-xl border-2 border-ink bg-white px-3.5 py-2 text-[13px] font-extrabold text-ink no-underline">
          <Gift className="h-4 w-4" aria-hidden /> No G$? Claim free daily
        </Link>
      </div>
    </section>
  );
}
