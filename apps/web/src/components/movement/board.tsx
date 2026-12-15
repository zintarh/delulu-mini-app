"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { usePfps } from "@/hooks/use-profile-pfp";
import { UserAvatar } from "@/components/ui/user-avatar";
import { LeaderboardPagination } from "@/components/leaderboard-pagination";
import { Flame } from "@/components/ds/art";
import { MOVEMENT, movementCountdown, movementDates, movementPhase } from "@/lib/movement/config";
import type { PointsRow } from "@/lib/movement/points-board";
import { STREAK_HOT } from "@/lib/movement/score";
import { cn } from "@/lib/utils";

const PAGE = 10;
const HOME = 8;
const SCORE = "w-14 shrink-0 text-right";

function fmtAmount(n: number) {
  if (n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return n.toLocaleString("en-US");
}

const MEDALS: Record<number, [string, string]> = {
  1: ["#F6C324", "#C99A0A"],
  2: ["#D9D9D4", "#AFAFA8"],
  3: ["#F2B48A", "#C98352"],
};

function displayName(row: { username: string | null }, isMe: boolean) {
  if (isMe) return "You";
  return row.username ? `@${row.username}` : "Player";
}

function RankBadge({ rank }: { rank: number }) {
  const medal = MEDALS[rank];
  if (medal) {
    return (
      <span
        className="flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-full font-display text-base font-extrabold text-ink"
        style={{ background: medal[0], boxShadow: `0 3px 0 ${medal[1]}` }}
      >
        {rank}
      </span>
    );
  }
  return (
    <span className="w-[30px] shrink-0 text-center font-display text-[22px] font-extrabold uppercase leading-[0.88] tabular-nums">
      {rank}
    </span>
  );
}

/** Green ▲ when they climbed today, red ▼ when they dropped. Nothing when unchanged or new. */
function Move({ n }: { n: number | null }) {
  if (n == null || n === 0) return null;
  const up = n > 0;
  return (
    <span
      className={cn("inline-flex items-center gap-0.5 text-[11px] font-extrabold tabular-nums leading-none", up ? "text-green-edge" : "text-destructive")}
      title={up ? `Up ${n} today` : `Down ${-n} today`}
      aria-label={up ? `Up ${n} place${n === 1 ? "" : "s"} today` : `Down ${-n} place${n === -1 ? "" : "s"} today`}
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d={up ? "M5 1 L9.5 8.5 H0.5 Z" : "M5 9 L9.5 1.5 H0.5 Z"} fill="currentColor"></path>
      </svg>
      {Math.abs(n)}
    </span>
  );
}

/** Home board cells: right-aligned numbers, short enough for the side panel. */
const COL = "label-mono shrink-0 text-right text-[11px] font-semibold tabular-nums";

/** 55,986 → 56k; 1,250,000 → 1.3M. */
function short(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 10_000) return `${Math.round(n / 1_000)}k`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(Math.round(n));
}

function Row({
  row,
  isMe,
  pfp,
  compact,
}: {
  row: PointsRow;
  isMe: boolean;
  pfp: string | null | undefined;
  compact: boolean;
}) {
  const name = displayName(row, isMe);
  const parts = `Top ups ${fmtAmount(row.topUpG)} G$ · Points ${fmtAmount(row.points)} · Flame ${row.flame}`;
  return (
    <div
      className={cn(
        "flex items-center rounded-2xl py-2",
        compact ? "gap-2 px-2" : "gap-3 px-3",
        isMe && "border-2 border-yellow-line bg-yellow-soft shadow-edge-yellow-line",
      )}
      aria-label={`${row.rank}. ${name}. Score ${row.score.total} out of 100. ${parts}.`}
      title={`Top ups ${row.score.topUps} + Points ${row.score.points} + Flame ${row.score.flame} = ${row.score.total}`}
    >
      <span className="flex w-[30px] shrink-0 flex-col items-center gap-1">
        <RankBadge rank={row.rank} />
        <Move n={row.move} />
      </span>
      <span title={name} className="shrink-0">
        <UserAvatar address={row.wallet} username={row.username} pfpUrl={pfp} size={compact ? 32 : 38} />
      </span>
      {compact ? (
        <span className="ml-auto flex items-center">
          <span className={cn(COL, "w-12")}>{short(row.topUpG)}</span>
          <span className={cn(COL, "w-11")}>{short(row.points)}</span>
          <span className={cn(COL, "inline-flex w-9 items-center justify-end gap-0.5")}>
            <Flame size={12} lit={row.flame >= STREAK_HOT} />
            {row.flame}
          </span>
        </span>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-bold">{name}</span>
          <span className="label-mono flex flex-wrap items-center gap-x-2 text-[10px] font-semibold tabular-nums text-muted-foreground">
            <span>⬆ {fmtAmount(row.topUpG)} G$</span>
            <span>★ {fmtAmount(row.points)} pts</span>
            <span className="inline-flex items-center gap-0.5">
              <Flame size={11} lit={row.flame >= STREAK_HOT} /> {row.flame}
            </span>
          </span>
        </span>
      )}
      <span className={cn(SCORE, compact && "w-11")}>
        <span className="font-display text-[18px] font-extrabold tabular-nums leading-none text-ink">{row.score.total.toFixed(1).replace(/\.0$/, "")}</span>
      </span>
    </div>
  );
}

function Head({ compact }: { compact: boolean }) {
  const label = "text-[10px] font-extrabold uppercase leading-tight text-muted-foreground";
  return (
    <div className={cn("flex items-center", compact ? "gap-2 px-2 pb-0.5" : "gap-3 px-3 pb-1")}>
      <span className="w-[30px] shrink-0" />
      <span className={cn("shrink-0", compact ? "w-8" : "w-[38px]")} />
      {compact ? (
        <span className="ml-auto flex items-center">
          <span className={cn(label, "w-12 text-right")}>Top ups</span>
          <span className={cn(label, "w-11 text-right")}>Points</span>
          <span className={cn(label, "w-9 text-right")}>Flame</span>
        </span>
      ) : <span className={cn("min-w-0 flex-1", label)}>Top ups · Points · Flame</span>}
      <span className={cn(SCORE, label, compact && "w-11")}>Score</span>
    </div>
  );
}

/** What the score is made of, in plain words. */
function HowScored({ daysSoFar }: { daysSoFar: number }) {
  const w = MOVEMENT.weights;
  const parts = [
    { pct: w.topUps, name: "Top ups", how: "G$ you top up on your cards this round. Most topped up gets the full " + w.topUps + "." },
    { pct: w.points, name: "Points", how: "Every day you keep earns points — a bigger stake earns more. Most points gets the full " + w.points + "." },
    { pct: w.flame, name: "Flame", how: `Days in a row you post since Monday${daysSoFar > 0 ? ` (${daysSoFar} so far)` : ""}. Miss none and you get the full ${w.flame}.` },
  ];
  return (
    <div className="rounded-2xl border-2 border-line bg-white p-3">
      <p className="m-0 text-[13px] font-extrabold">Your score out of 100</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {parts.map((p) => (
          <div key={p.name} className="rounded-xl bg-yellow-soft px-3 py-2">
            <p className="m-0 text-[13px] font-extrabold">
              <span className="font-display text-[18px]">{p.pct}%</span> {p.name}
            </p>
            <p className="m-0 mt-0.5 text-[11px] font-semibold leading-snug text-muted-foreground">{p.how}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Round 2 (from 14 Dec 2026): rank by points from kept days this round,
 * then G$ topped up, then the photo-streak flame. No cheers.
 */
export function MovementBoard({ compact = false }: { compact?: boolean }) {
  const { address } = useAuth();
  const { data, isLoading, error } = useMovement(address);
  const [page, setPage] = useState(0);
  const phase = movementPhase();
  const dates = movementDates();
  const clock = movementCountdown();
  const meWallet = address?.toLowerCase() ?? null;
  const rows: PointsRow[] = data?.points?.rows ?? [];
  const total = data?.points?.total ?? rows.length;
  const clockLine = phase === "before" ? `Starts in ${clock.label}` : phase === "live" ? `Ends in ${clock.label}` : `${MOVEMENT.name} has ended`;
  const shown = compact ? rows.slice(0, HOME) : rows.slice(page * PAGE, page * PAGE + PAGE);
  const pfps = usePfps([...shown.map((r) => r.wallet), ...(meWallet ? [meWallet] : [])]);
  const meRow = data?.points?.me ?? null;
  const onPage = !!meWallet && shown.some((r) => r.wallet === meWallet);
  const pinMe = !!meWallet && !!meRow && !onPage;
  const empty = rows.length === 0;

  return (
    <section className="flex flex-col gap-3" aria-label={`${MOVEMENT.name} leaderboard`}>
      <header className="flex items-center justify-between gap-4 rounded-[22px] bg-ink px-4 py-3.5 text-white">
        <p className={cn("m-0 min-w-0 font-black tracking-tight", compact ? "text-[18px]" : "text-xl")}>{MOVEMENT.name}</p>
        <div className="shrink-0 text-right">
          <p className="m-0 text-[11px] font-bold uppercase tracking-widest text-yellow">{clockLine}</p>
          <p className="m-0 mt-1 text-[13px] font-semibold text-white/85">{dates.range}</p>
        </div>
      </header>

      {compact ? null : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Link href="/home#top-up" className="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white">
              Top up
            </Link>
            <Link href="/explore" className="rounded-full bg-yellow px-4 py-2 text-sm font-bold text-ink">
              Join a Bingo
            </Link>
          </div>
          <HowScored daysSoFar={data?.points?.daysSoFar ?? 0} />
        </div>
      )}

      {error ? (
        <p className="text-sm font-semibold text-destructive" role="alert">
          {error instanceof Error ? error.message : "The board could not be loaded."}
        </p>
      ) : isLoading && empty ? (
        <div className="flex flex-col gap-1">
          {Array.from({ length: compact ? 5 : 7 }).map((_, i) => (
            <div key={i} className="h-14 animate-pulse rounded-2xl bg-line" />
          ))}
        </div>
      ) : (
        <div>
          <Head compact={compact} />
          {empty ? (
            <p className="m-0 py-6 text-center text-sm font-semibold text-muted-foreground">
              Nobody on the board yet. Keep today on a Bingo card to get on it first.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {shown.map((row) => (
                <Row key={row.wallet} row={row} isMe={row.wallet === meWallet} pfp={pfps[row.wallet]} compact={compact} />
              ))}
              {pinMe && meRow ? <Row row={meRow} isMe pfp={pfps[meWallet!]} compact={compact} /> : null}
            </div>
          )}
          {!isLoading && meWallet && !meRow ? (
            <div
              className={cn(
                "flex items-center rounded-2xl border-2 border-yellow-line bg-yellow-soft py-2 shadow-edge-yellow-line",
                compact ? "gap-2 px-2" : "gap-3 px-3",
              )}
              aria-label="You are not on the board yet"
            >
              <span className="w-[30px] shrink-0 text-center font-display text-[16px] font-extrabold text-muted-foreground">—</span>
              <span title="You" className="shrink-0">
                <UserAvatar address={meWallet} pfpUrl={pfps[meWallet]} size={compact ? 32 : 38} />
              </span>
              {compact ? null : (
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-bold">You</span>
                  <span className="text-[10px] font-semibold text-muted-foreground">Keep today or top up to get on the board</span>
                </span>
              )}
              <span className={cn(SCORE, compact && "ml-auto w-11")}>
                <span className="font-display text-[18px] font-extrabold leading-none text-muted-foreground">0</span>
              </span>
            </div>
          ) : null}
        </div>
      )}

      {!compact && total > PAGE && rows.length > PAGE ? (
        <LeaderboardPagination
          page={page}
          rangeStart={page * PAGE + 1}
          rangeEnd={page * PAGE + shown.length}
          total={rows.length}
          hasNextPage={(page + 1) * PAGE < rows.length}
          onPrev={() => setPage((p) => Math.max(0, p - 1))}
          onNext={() => setPage((p) => p + 1)}
        />
      ) : null}

      {compact ? (
        <Link href="/leaderboard" className="text-center text-[14px] font-bold text-ink no-underline">
          See the full board
        </Link>
      ) : null}
    </section>
  );
}
