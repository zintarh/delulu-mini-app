"use client";

import { useState } from "react";
import Link from "next/link";
import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { usePfps } from "@/hooks/use-profile-pfp";
import { UserAvatar } from "@/components/ui/user-avatar";
import { LeaderboardPagination } from "@/components/leaderboard-pagination";
import { Flame } from "@/components/ds/art";
import { MOVEMENT, movementCountdown, movementDates, movementMinLabel, movementPhase } from "@/lib/movement/config";
import type { NamedRow } from "@/lib/movement/report";
import { STREAK_HOT } from "@/lib/movement/score";
import { MOVEMENT_PRIZE_TOTAL, MOVEMENT_PRIZE_WINNERS, movementPrize } from "@/lib/movement/prizes";
import { ACTIVE_POT } from "@/lib/pool/tickets";
import { cn } from "@/lib/utils";

const PAGE = 10;
const HOME = 8;
const COL = "w-[4.75rem] shrink-0 text-center";
const STREAK = "w-11 shrink-0 text-center";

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

function Score({ n }: { n: number }) {
  return <span className="label-mono text-[11px] font-semibold tabular-nums text-ink">{fmtAmount(n)}</span>;
}

function StreakMark({ n }: { n: number }) {
  const hot = n >= STREAK_HOT;
  return (
    <span className="inline-flex items-center justify-center gap-0.5" title={n > 0 ? `${n} day streak` : "No streak yet"}>
      <Flame size={14} lit={hot} />
      <span className="label-mono text-[11px] font-semibold tabular-nums text-ink">{n > 0 ? n : 0}</span>
    </span>
  );
}

/** Prize paid for the week, shown once it has ended. */
function Won({ wallet }: { wallet: string }) {
  const prize = movementPrize(wallet);
  if (!prize) return <span className="label-mono text-[11px] font-semibold text-muted-foreground">—</span>;
  return (
    <span className="label-mono text-[11px] font-extrabold tabular-nums text-green-edge" title={`${prize.g.toLocaleString("en-US")} G$ sent to this wallet`}>
      {fmtAmount(prize.g)}
    </span>
  );
}

function Row({
  row,
  isMe,
  pfp,
  compact,
  ended,
}: {
  row: NamedRow;
  isMe: boolean;
  pfp: string | null | undefined;
  compact: boolean;
  ended: boolean;
}) {
  const name = displayName(row, isMe);
  const prize = ended ? movementPrize(row.wallet) : null;
  return (
    <div
      className={cn(
        "flex items-center rounded-2xl py-2",
        compact ? "gap-2 px-2" : "gap-3 px-3",
        isMe && "border-2 border-yellow-line bg-yellow-soft shadow-edge-yellow-line",
      )}
      aria-label={`${row.rank}. ${name}. ${row.streak} day streak. Daily Boosts ${fmtAmount(row.boostG)}, Cheers ${fmtAmount(row.cheerG)}${prize ? `. Won ${prize.g.toLocaleString("en-US")} G$` : ""}`}
    >
      <RankBadge rank={row.rank} />
      <span title={name} className="shrink-0">
        <UserAvatar address={row.wallet} username={row.username} pfpUrl={pfp} size={compact ? 32 : 38} />
      </span>
      {compact ? null : (
        <span className="flex min-w-0 flex-1 items-center gap-1">
          <span className="truncate font-bold">{name}</span>
          {row.streak >= STREAK_HOT ? <Flame size={16} lit label="On a streak" /> : null}
        </span>
      )}
      <span className={cn(STREAK, compact && "ml-auto")}>
        <StreakMark n={row.streak} />
      </span>
      {ended && compact ? null : (
        <>
          <span className={COL}>
            <Score n={row.boostG} />
          </span>
          <span className={COL}>
            <Score n={row.cheerG} />
          </span>
        </>
      )}
      {ended ? (
        <span className={COL}>
          <Won wallet={row.wallet} />
        </span>
      ) : null}
    </div>
  );
}

function Head({ compact, ended }: { compact: boolean; ended: boolean }) {
  return (
    <div className={cn("flex items-center", compact ? "gap-2 px-2 pb-0.5" : "gap-3 px-3 pb-1")}>
      <span className="w-[30px] shrink-0" />
      <span className={cn("shrink-0", compact ? "w-8" : "w-[38px]")} />
      {compact ? null : <span className="min-w-0 flex-1" />}
      <span className={cn(STREAK, "text-[10px] font-extrabold uppercase leading-tight text-muted-foreground", compact && "ml-auto")}>
        Streak
      </span>
      {ended && compact ? null : (
        <>
          <span className={`${COL} text-[10px] font-extrabold uppercase leading-tight text-muted-foreground`}>
            Daily Boosts
          </span>
          <span className={`${COL} text-[10px] font-extrabold uppercase leading-tight text-muted-foreground`}>
            Cheers
          </span>
        </>
      )}
      {ended ? (
        <span className={`${COL} text-[10px] font-extrabold uppercase leading-tight text-green-edge`}>Won G$</span>
      ) : null}
    </div>
  );
}

/**
 * Rank, name, streak, then Daily Boosts and Cheers as accumulated G$.
 * Rank is G$ (times break a tie). Streak is days in a row of a ranking move.
 */
export function MovementBoard({ compact = false }: { compact?: boolean }) {
  const { address } = useAuth();
  const { data, isLoading, error } = useMovement(address);
  const [page, setPage] = useState(0);
  const phase = movementPhase();
  const dates = movementDates();
  const clock = movementCountdown();
  const meWallet = address?.toLowerCase() ?? null;
  const rows = data?.overall ?? [];
  const min = movementMinLabel();
  const clockLine = phase === "before" ? `Starts in ${clock.label}` : phase === "live" ? `Ends in ${clock.label}` : "This week has ended";
  const shown = compact ? rows.slice(0, HOME) : rows.slice(page * PAGE, page * PAGE + PAGE);
  const pfps = usePfps([...shown.map((r) => r.wallet), ...(meWallet ? [meWallet] : [])]);
  const meRow = meWallet ? rows.find((r) => r.wallet === meWallet) ?? null : null;
  const onPage = !!meWallet && shown.some((r) => r.wallet === meWallet);
  const pinMe = !!meWallet && !!meRow && !onPage;
  const empty = rows.length === 0;
  const ended = phase === "after";
  const myPrize = ended ? movementPrize(meWallet) : null;

  return (
    <section className="flex flex-col gap-3" aria-label="G$ Movement Week leaderboard">
      <header className="flex items-center justify-between gap-4 rounded-[22px] bg-ink px-4 py-3.5 text-white">
        <p className={cn("m-0 min-w-0 font-black tracking-tight", compact ? "text-[18px]" : "text-xl")}>G$ Movement Week</p>
        <div className="shrink-0 text-right">
          <p className="m-0 text-[11px] font-bold uppercase tracking-widest text-yellow">{clockLine}</p>
          <p className="m-0 mt-1 text-[13px] font-semibold text-white/85">{dates.range}</p>
        </div>
      </header>

      {ended ? (
        <div className="rounded-2xl border-2 border-green-line bg-green-soft px-4 py-3">
          <p className="m-0 text-[14px] font-extrabold text-ink">
            {myPrize
              ? `🎉 You won ${myPrize.g.toLocaleString("en-US")} G$. It's already in your wallet.`
              : `Prizes paid: ${MOVEMENT_PRIZE_TOTAL.toLocaleString("en-US")} G$ to ${MOVEMENT_PRIZE_WINNERS} players.`}
          </p>
          {compact ? null : (
            <p className="m-0 mt-1 text-[12px] font-semibold text-muted-foreground">
              Sent straight to each winner&apos;s wallet. Players who showed up every day and put in a good stake won the most.
            </p>
          )}
        </div>
      ) : null}

      {compact || ended ? null : (
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap gap-2">
            <Link href="/home#top-up" className="rounded-full bg-ink px-4 py-2 text-sm font-bold text-white">
              Top up
            </Link>
            <Link href="/explore" className="rounded-full bg-yellow px-4 py-2 text-sm font-bold text-ink">
              Cheer someone
            </Link>
          </div>
          <p className="m-0 text-[12px] font-semibold text-muted-foreground">
            A {min} top-up or cheer ranks you. First {MOVEMENT.dailyBoostCap} top-ups today on each card. You can cheer as many cards as you want. The board adds up the G$ — a bigger amount ranks higher. Come back every day — miss a day and your streak resets. This week&apos;s {ACTIVE_POT.weeklyG.toLocaleString("en-US")} G$ pot (≈ ${ACTIVE_POT.weeklyUsd}) is paid by hand. Nobody is paid more than ${MOVEMENT.capUsd}.
          </p>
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
          <Head compact={compact} ended={ended} />
          {empty ? (
            <p className="m-0 py-6 text-center text-sm font-semibold text-muted-foreground">
              Nobody on the board yet. A {min} top-up or cheer puts you first.
            </p>
          ) : (
            <div className="flex flex-col gap-1">
              {shown.map((row) => (
                <Row key={row.wallet} row={row} isMe={row.wallet === meWallet} pfp={pfps[row.wallet]} compact={compact} ended={ended} />
              ))}
              {pinMe && meRow ? <Row row={meRow} isMe pfp={pfps[meWallet!]} compact={compact} ended={ended} /> : null}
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
              {compact ? null : <span className="min-w-0 flex-1 truncate font-bold">You</span>}
              <span className={cn(STREAK, compact && "ml-auto")}>
                <StreakMark n={0} />
              </span>
              {ended && compact ? null : (
                <>
                  <span className={COL}>
                    <Score n={0} />
                  </span>
                  <span className={COL}>
                    <Score n={0} />
                  </span>
                </>
              )}
              {ended ? <span className={COL} /> : null}
            </div>
          ) : null}
        </div>
      )}

      {!compact && rows.length > PAGE ? (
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
