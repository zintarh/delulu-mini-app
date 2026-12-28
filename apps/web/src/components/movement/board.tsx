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
import type { RoundRow } from "@/lib/movement/round-board";
import { MovesToday } from "@/components/movement/moves-today";
import { STREAK_HOT } from "@/lib/movement/score";
import { cn } from "@/lib/utils";

const PAGE = 10;
const HOME = 5;

function fmtAmount(n: number) {
  if (n <= 0) return "0";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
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

function Row({
  row,
  isMe,
  pfp,
  compact,
}: {
  row: RoundRow;
  isMe: boolean;
  pfp: string | null | undefined;
  compact: boolean;
}) {
  const name = displayName(row, isMe);
  const people = `${row.people} ${row.people === 1 ? "person" : "people"}`;
  const parts = `${row.moves} ${row.moves === 1 ? "move" : "moves"} · ${fmtAmount(row.movedG)} G$ moved · Cheered ${people} · Flame ${row.flame}`;
  return (
    <div
      className={cn(
        "flex items-center rounded-2xl",
        compact ? "gap-2.5 px-2 py-2" : "gap-3 px-3 py-3",
        isMe && "border-2 border-yellow-line bg-yellow-soft shadow-edge-yellow-line",
      )}
      aria-label={`${row.rank}. ${name}. Score ${row.score.total} out of 100. ${parts}.`}
      title={`Moves ${row.score.moves} + G$ moved ${row.score.moved} + Cheers ${row.score.cheers} + Flame ${row.score.flame} = ${row.score.total}`}
    >
      <RankBadge rank={row.rank} />
      <span className="shrink-0">
        <UserAvatar address={row.wallet} username={row.username} pfpUrl={pfp} size={compact ? 30 : 40} />
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={cn("truncate font-bold", compact ? "text-[14px]" : "text-[15px]")}>{name}</span>
          {compact ? null : <Move n={row.move} />}
        </span>
        {compact ? null : (
          <span className="flex items-center flex-wrap gap-x-2 whitespace-nowrap text-[12px] font-semibold tabular-nums text-muted-foreground">
            <span title="Top ups and cheers">{row.moves} {row.moves === 1 ? "move" : "moves"}</span>
            <span title="G$ moved">{fmtAmount(row.movedG)} G$</span>
            <span title={`Cheered ${people}`}>👏 {row.people}</span>
            <span className="inline-flex items-center gap-0.5" title="Days in a row with a photo">
              <Flame size={12} lit={row.flame >= STREAK_HOT} /> {row.flame}
            </span>
          </span>
        )}
      </span>
      <span className="shrink-0 text-right font-display text-[18px] font-extrabold tabular-nums leading-none text-ink">
        {row.score.total.toFixed(1).replace(/\.0$/, "")}
      </span>
    </div>
  );
}

function Head() {
  return (
    <div className="flex items-center justify-between px-3 pb-1 text-[10px] font-extrabold uppercase text-muted-foreground">
      <span>Player</span>
      <span>Score</span>
    </div>
  );
}

/** What the score is made of, in plain words. */
function HowScored({ daysSoFar }: { daysSoFar: number }) {
  const w = MOVEMENT.weights;
  const min = MOVEMENT.moveG;
  const parts = [
    { pct: w.moves, name: `${MOVEMENT.movesPerDay} moves a day`, how: `A move is one top up or cheer of ${min} G$ or more (100 G$ in your first days on Delulu). Each one is worth ${w.moves / MOVEMENT.movesPerDay}%, so split your G$ instead of sending it all at once. Averaged over every day${daysSoFar > 0 ? ` (${daysSoFar} so far)` : ""}.` },
    { pct: w.moved, name: "G$ moved", how: `All your top ups and cheers added up. Levels: ${MOVEMENT.movedLevels.map((n) => `${n / 1000}k`).join(", ")}. If you two cheer each other, only the difference counts.` },
    { pct: w.cheers, name: "Cheers", how: `How many different people you cheer. ${MOVEMENT.cheerPeople} people gets the full ${w.cheers}.` },
    { pct: w.flame, name: "Flame", how: `Days in a row with a photo since the round began. Miss none for the full ${w.flame}.` },
  ];
  return (
    <details className="group rounded-2xl border-2 border-line bg-white px-4 py-3">
      <summary className="flex cursor-pointer list-none items-center justify-between text-[14px] font-extrabold [&::-webkit-details-marker]:hidden">
        How the score works
        <span className="text-muted-foreground transition-transform group-open:rotate-180" aria-hidden>⌄</span>
      </summary>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        {parts.map((p) => (
          <div key={p.name} className="rounded-xl bg-yellow-soft px-3 py-2">
            <p className="m-0 text-[13px] font-extrabold">
              <span className="font-display text-[18px]">{p.pct}%</span> {p.name}
            </p>
            <p className="m-0 mt-0.5 text-[11px] font-semibold leading-snug text-muted-foreground">{p.how}</p>
          </div>
        ))}
      </div>
      <p className="m-0 mt-2 text-[12px] font-semibold leading-snug text-muted-foreground">
        Top up as much as you like. One cheer per card a day. Prizes are paid by hand when it ends. Nobody is paid more than ${MOVEMENT.capUsd}.
      </p>
    </details>
  );
}

/** The G$ Movement board: score out of 100 from days moved, G$ moved, cheers and flame. */
export function MovementBoard({ compact = false }: { compact?: boolean }) {
  const { address } = useAuth();
  const { data, isLoading, error } = useMovement(address);
  const [page, setPage] = useState(0);
  const phase = movementPhase();
  const dates = movementDates();
  const clock = movementCountdown();
  const meWallet = address?.toLowerCase() ?? null;
  const rows: RoundRow[] = data?.board?.rows ?? [];
  const total = data?.board?.total ?? rows.length;
  const clockLine = phase === "before" ? `Starts in ${clock.label}` : phase === "live" ? `Ends in ${clock.label}` : `${MOVEMENT.name} has ended`;
  const shown = compact ? rows.slice(0, HOME) : rows.slice(page * PAGE, page * PAGE + PAGE);
  const pfps = usePfps([...shown.map((r) => r.wallet), ...(meWallet ? [meWallet] : [])]);
  const meRow = data?.board?.me ?? null;
  const onPage = !!meWallet && shown.some((r) => r.wallet === meWallet);
  const pinMe = !!meWallet && !!meRow && !onPage;
  const empty = rows.length === 0;

  return (
    <section className="flex flex-col gap-3" aria-label={`${MOVEMENT.name} leaderboard`}>
      <header className="flex items-center justify-between gap-4 rounded-[22px] bg-ink px-4 py-3.5 text-white">
        <p className={cn("m-0 min-w-0 font-black tracking-tight", compact ? "text-[18px]" : "text-xl")}>{MOVEMENT.name}</p>
        <div className="shrink-0 text-right">
          <p className="m-0 text-[11px] font-bold uppercase tracking-widest text-yellow">{clockLine}</p>
          {compact ? null : <p className="m-0 mt-1 text-[13px] font-semibold text-white/85">{dates.range}</p>}
        </div>
      </header>

      {compact ? null : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Link href="/home#top-up" className="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white">
              Top up
            </Link>
            <Link href="/explore" className="rounded-full bg-yellow px-4 py-2 text-sm font-bold text-ink">
              Cheer someone
            </Link>
          </div>
          <MovesToday className="px-1" />
          <HowScored daysSoFar={data?.board?.daysSoFar ?? 0} />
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
          {compact ? null : <Head />}
          {empty ? (
            <p className="m-0 py-6 text-center text-sm font-semibold text-muted-foreground">
              {phase === "before" ? `The board opens ${dates.start}.` : "Nobody on the board yet. Top up or cheer to get on it first."}
            </p>
          ) : (
            <div className={cn("flex flex-col", compact ? "gap-0.5" : "gap-1 rounded-[22px] bg-white p-1.5")}>
              {shown.map((row) => (
                <Row key={row.wallet} row={row} isMe={row.wallet === meWallet} pfp={pfps[row.wallet]} compact={compact} />
              ))}
              {pinMe && meRow ? <Row row={meRow} isMe pfp={pfps[meWallet!]} compact={compact} /> : null}
            </div>
          )}
          {!isLoading && phase !== "before" && meWallet && !meRow ? (
            <div
              className={cn(
                "flex items-center rounded-2xl border-2 border-yellow-line bg-yellow-soft py-2 shadow-edge-yellow-line",
                compact ? "gap-2 px-2" : "gap-3 px-3",
              )}
              aria-label="You are not on the board yet"
            >
              <span className="w-[30px] shrink-0 text-center font-display text-[16px] font-extrabold text-muted-foreground">—</span>
              <span title="You" className="shrink-0">
                <UserAvatar address={meWallet} pfpUrl={pfps[meWallet]} size={compact ? 30 : 40} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-bold">You</span>
                {compact ? null : <span className="text-[12px] font-semibold text-muted-foreground">Top up or cheer to get on the board</span>}
              </span>
              <span className="shrink-0 font-display text-[18px] font-extrabold leading-none text-muted-foreground">0</span>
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
