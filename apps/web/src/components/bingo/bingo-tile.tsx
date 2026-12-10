"use client";

import Link from "next/link";
import { ChevronRight, Clock, Grid3x3, Users } from "lucide-react";
import { BingoBoardBackground } from "@/components/bingo/bingo-board";
import { buildSquares, type BingoView } from "@/lib/bingo/view";
import { bingoTheme } from "@/lib/bingo/theme";
import { fmtDay, fmtG, fmtRange, fmtUntil } from "@/lib/bingo/format";
import { cn } from "@/lib/utils";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { useEarnFacts } from "@/hooks/use-earn-facts";
import { ngnWorthShowing } from "@/lib/earn/format";
import { useAuth } from "@/hooks/use-auth";
import { useStakeRules } from "@/hooks/use-stake-rules";
import { joinCtaLabel, lowestJoinableStake, type BingoStakeGate } from "@/lib/bingo/stake-gate";

/** "Day 3 of 7" / "Starts Wed 18 Nov" / "3 days · start anytime" — the same everywhere. */
export function bingoStatus(b: BingoView): { text: string; live: boolean } {
  const me = b.me;
  if (b.enrollment === "rolling") {
    if (me && me.phase === "live" && me.status === "active" && !me.missedDay) return { text: `Day ${(me.today ?? 0) + 1} of ${b.durationDays}`, live: true };
    return { text: `${b.durationDays} days · start anytime`, live: false };
  }
  const c = b.cycle;
  if (!c) return { text: "Coming soon", live: false };
  if (c.phase === "upcoming") return { text: `Starts ${fmtDay(c.startsAt)}`, live: false };
  if (c.phase === "ended") return { text: "Finished", live: false };
  return { text: `Day ${(c.today ?? 0) + 1} of ${b.durationDays}`, live: true };
}

function bingoCta(b: BingoView, rules: BingoStakeGate) {
  const me = b.me;
  const required = b.missions.filter((m) => !m.bonus).length;
  const minStake = Math.min(...b.tiers.map((t) => t.stake));
  if (me && me.requiredFilled >= required) return "Card complete 🎉";
  if (me && me.missedDay) return b.joinable ? "Start a fresh card" : "Card ended";
  if (me && me.status === "active" && me.phase !== "ended") {
    if (me.phase === "upcoming") return `Opens in ${fmtUntil(me.nextSquareAt ?? me.startedAt)}`;
    if (!me.todayUsed) return me.today === required - 1 ? "Last square today!" : "Add today's photo";
    return me.nextSquareAt ? `Done today · next in ${fmtUntil(me.nextSquareAt)}` : `${me.requiredFilled}/${required} squares`;
  }
  if (b.joinable) return joinCtaLabel(b, rules);
  if (b.cycle?.phase === "upcoming") return `From ${fmtG(minStake)} G$ · joining opens soon`;
  return "See players";
}

/** Compact row (Bingo hub, Home): your card if you're in, else the empty card. */
export function BingoTile({ bingo, className }: { bingo: BingoView; className?: string }) {
  const { address } = useAuth();
  const { rules } = useStakeRules(address);
  const c = bingo.cycle;
  const squares = bingo.me ? bingo.me.squares : buildSquares(bingo.missions, [], false);
  const status = bingoStatus(bingo);
  return (
    <Link
      href={`/bingo/${bingo.slug}`}
      className={cn("press-edge flex gap-3.5 rounded-[20px] border-2 border-line bg-white p-3 text-ink no-underline shadow-edge [contain:paint]", className)}
    >
      {/* The card fills the thumbnail top to bottom: photos as they come in, our stickers until then. */}
      <span className="relative w-[92px] shrink-0 self-stretch overflow-hidden rounded-xl ring-2 ring-line">
        <BingoBoardBackground squares={squares} sticker={squares.length <= 3 ? 26 : 20} stack className="absolute inset-0 min-h-[96px] bg-white" theme={bingoTheme(bingo)} />
      </span>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="label-mono text-[10px] text-muted-foreground">
          {bingo.durationDays}-day Bingo{c ? ` · ${fmtRange(c.startsAt, c.endsAt)}` : ""}
        </span>
        <span className="mt-0.5 font-display text-[19px] font-extrabold uppercase leading-[0.95]">{bingo.title}</span>
        <span className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] font-bold">
          <span className={cn("rounded-full px-2 py-0.5", status.live ? "bg-green-soft text-green-edge" : "bg-yellow-soft text-[#8a6a00]")}>{status.text}</span>
          <span className="inline-flex items-center gap-1 text-muted-foreground">
            <Users className="h-3 w-3" /> {bingo.players}
          </span>
        </span>
        <span className="mt-auto flex items-center justify-between pt-2 text-[13px] font-extrabold">
          {bingoCta(bingo, rules)}
          <ChevronRight className="h-4 w-4" />
        </span>
      </div>
    </Link>
  );
}

/**
 * Bingo in the campaign lists (Explore): same size and feel as a campaign
 * banner card, with a BINGO badge and a collage of players' real photos
 * (or the empty card until the first square fills).
 */
/**
 * What a Bingo pays, at a glance: G$ a day, the biggest cashback for finishing,
 * and the most you can take home over the whole card (≈ ₦ at today's rate).
 * Different Bingos pay differently — this is what makes the bigger one worth it.
 */
function useEarnInfo(bingo: BingoView) {
  const facts = useEarnFacts();
  const days = bingo.missions.filter((m) => !m.bonus).length || bingo.durationDays;
  const perDay = bingo.rewards.perProof;
  const back = Math.max(0, ...bingo.tiers.map((t) => (typeof t.completionReward === "number" ? t.completionReward : 0)));
  const total = perDay * days + back;
  const stake = Math.min(...bingo.tiers.map((t) => t.stake).filter((n) => n > 0));
  // The cashback for the stake the card shows, so the two always match.
  const atStake = bingo.tiers.find((t) => t.stake === stake);
  const backAtStake = typeof atStake?.completionReward === "number" ? atStake.completionReward : 0;
  // Naira when it's a real amount; small ones fall back to G$ (see ngnWorthShowing).
  const ngn = (g: number) => (facts ? ngnWorthShowing(g * facts.gdUsd * facts.ngnPerUsd) : null);
  const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : String(n));
  return { days, perDay, back, backAtStake, total, stake, ngn, k };
}

export function BingoBannerCard({
  bingo,
  className,
  pin,
  action,
}: {
  bingo: BingoView;
  className?: string;
  /** Board card: compact, height from this aspect class. */
  pin?: string;
  /** Replaces the link to the Bingo page. The card still looks the same. */
  action?: { label: string; busy?: boolean; disabled?: boolean; onClick: () => void };
}) {
  const { address } = useAuth();
  const { rules } = useStakeRules(address);
  const status = bingoStatus(bingo);
  const earn = useEarnInfo(bingo);
  const joinAt = lowestJoinableStake(bingo, rules);
  const playing = !!bingo.me && bingo.me.status === "active" && bingo.me.phase !== "ended" && !bingo.me.missedDay;
  const squares = bingo.me ? bingo.me.squares : buildSquares(bingo.missions, [], false);
  const theme = bingoTheme(bingo);
  // The card opens the Bingo; "View players" (a sibling link on top) jumps to its leaderboard.
  return (
    <div
      className={cn(
        "group relative block min-w-0 overflow-hidden bg-ink text-white no-underline",
        pin ? `${pin} w-full touch-pan-y rounded-[22px]` : "aspect-[16/11] min-h-[264px] animate-rise rounded-[32px] active:scale-[0.98]",
        // A press-scale on touch waits to see if the finger is a tap, which freezes the scroll.
        "shadow-[0_4px_0_#161615] [contain:paint]",
        className,
      )}
    >
      {action ? (
        <button
          type="button"
          aria-label={action.label}
          onClick={action.onClick}
          disabled={action.busy || action.disabled}
          className="absolute inset-0 z-[3] border-0 bg-transparent p-0 disabled:cursor-wait"
        />
      ) : (
        <Link href={`/bingo/${bingo.slug}`} aria-label={bingo.title} className="absolute inset-0 z-[1]" />
      )}
      {/* The board is the card — photos as they come in, stickers until then — with the words on a gradient over it. */}
      <BingoBoardBackground squares={squares} className="absolute inset-0" theme={theme} />
      {/* Only the bottom darkens, for the title — the stickers/photos above stay bright. */}
      <div className="absolute inset-x-0 bottom-0 h-[62%] bg-gradient-to-t from-black/95 via-black/65 to-transparent" aria-hidden />

      <div className={cn("pointer-events-none absolute z-[2] flex flex-wrap items-center", pin ? "inset-x-2.5 top-2.5 gap-1" : "inset-x-5 top-5 gap-2")}>
        <span
          className={cn("inline-flex items-center gap-1.5 rounded-full font-extrabold uppercase tracking-wide", !theme && "bg-yellow text-ink", pin ? "px-2 py-1 text-[10px]" : "px-3 py-1.5 text-[12px]")}
          style={theme ? { background: theme.badge.bg, color: theme.badge.text } : undefined}
        >
          <Grid3x3 className="h-3.5 w-3.5" strokeWidth={2.6} /> Bingo
        </span>
        {/* The cashback, loud: what finishing pays at the top level. */}
        {/* The most this Bingo pays back (its top stake) — "up to", since the line below shows the smallest stake. */}
        {earn.back > 0 && !playing ? (
          <span className={cn("inline-flex items-center rounded-full bg-green-strong font-extrabold text-white", pin ? "px-1.5 py-0.5 text-[9px]" : "px-2.5 py-1 text-[11px]")}>
            {earn.back > earn.backAtStake ? "Up to " : ""}+{earn.k(earn.back)} G$ back
          </span>
        ) : null}
        {/* Only while you're playing ("Day 2 of 7") — the squares already say 3 or 7 days. */}
        {status.live ? (
          <span className={cn("inline-flex items-center gap-1.5 rounded-full bg-white font-extrabold text-ink", pin ? "px-2 py-1 text-[10px]" : "px-3 py-1.5 text-[12px]")}>
            <Clock className="h-3.5 w-3.5" strokeWidth={2.6} />
            {status.text}
          </span>
        ) : null}
      </div>

      <div className={cn("pointer-events-none absolute z-[2]", pin ? "inset-x-3 bottom-3" : "inset-x-5 bottom-5")}>
        <h3 className={cn("m-0 line-clamp-2 font-extrabold leading-[1.15] tracking-[-0.01em] text-white [text-wrap:balance]", pin ? "text-[15px]" : "text-[22px]")}>
          {bingo.title}
        </h3>
        {/* One plain line: what you put in and for how long. The full breakdown is on the Bingo page. */}
        {!playing && bingo.joinable && joinAt != null ? (
          <p className={cn("m-0 mt-0.5 font-semibold text-white/85", pin ? "text-[11px]" : "text-[13px]")}>
            <b className="font-extrabold text-white">{earn.k(joinAt)} G$</b> · {earn.days} days
          </p>
        ) : (
          <p className={cn("m-0 mt-1 font-semibold text-white/85", pin ? "text-[11px] leading-snug" : "text-[13px]")}>{bingoCta(bingo, rules)}</p>
        )}
        {action ? (
          <span
            className={cn(
              "mt-2 flex w-full items-center justify-center rounded-xl bg-yellow font-extrabold uppercase text-ink shadow-[0_3px_0_#b38f00]",
              pin ? "h-9 px-3 text-[11px]" : "h-11 px-4 text-[13px]",
              action.busy && "opacity-70",
            )}
          >
            {action.label}
          </span>
        ) : null}
        {bingo.players > 0 && !action ? (
          <Link
            href={`/bingo/${bingo.slug}#players`}
            aria-label={`See the ${bingo.players.toLocaleString()} ${bingo.players === 1 ? "player" : "players"}`}
            className={cn(
              // Solid tint, not backdrop-blur: a blur over the photos re-renders every frame while a row of cards scrolls.
              "pointer-events-auto relative z-[2] inline-flex items-center gap-1.5 rounded-full bg-black/40 font-bold transition-transform active:scale-95 text-white no-underline hover:bg-black/55",
              pin ? "mt-1.5 py-0.5 pl-0.5 pr-1.5 text-[11px]" : "mt-2 py-1 pl-1 pr-2 text-[12px]",
            )}
          >
            {bingo.faces?.length ? (
              <AvatarStack participants={bingo.faces} total={bingo.players} max={3} size={pin ? 18 : 22} className="[&>*]:ring-ink" />
            ) : (
              <Users className="ml-1 h-3.5 w-3.5" />
            )}
            {bingo.faces?.length ? null : <span>{bingo.players.toLocaleString()}</span>}
            <ChevronRight className="-ml-0.5 h-3.5 w-3.5" strokeWidth={2.6} aria-hidden />
          </Link>
        ) : null}
      </div>
    </div>
  );
}
