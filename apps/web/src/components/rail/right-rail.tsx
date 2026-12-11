"use client";

import { useMemo } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { formatUnits } from "viem";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeftRight, ChevronRight, Gift, Loader2, ShieldCheck } from "lucide-react";
import { BuyGdButton } from "@/components/wallet/buy-gd-sheet";
import { FlowStateCard } from "@/components/home/flow-state-card";
import { Coin, Flame, Trophy } from "@/components/ds";
import { UserAvatar } from "@/components/ui/user-avatar";
import { usePfps } from "@/hooks/use-profile-pfp";
import { useAuth } from "@/hooks/use-auth";
import { useUserStreak } from "@/hooks/useUserStreak";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { useGoodDollarClaim } from "@/hooks/useGoodDollarClaim";
import { useFaceCheck } from "@/contexts/right-panel-context";
import { GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { ACTIVE_POT } from "@/lib/pool/tickets";
import { afterVote } from "@/lib/vote-gate";
import { cn } from "@/lib/utils";
import { MovementAfterClaim, useMovementAfterClaim } from "@/components/movement/after-claim";
import { MovementBoard } from "@/components/movement/board";
import { MOVEMENT, movementIsContest, movementMinLabel, movementPhase } from "@/lib/movement/config";

/**
 * The desktop status column (≥1280px), Duolingo-style: what you have and where you
 * stand, always in view while the centre scrolls. Phones never see it; the same
 * things live in each page's own flow there.
 */

const fmt = (n: number) => Math.floor(n).toLocaleString("en-US");
const fmtShort = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M` : n >= 10_000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k` : fmt(n);

/** Pages that are a focused flow (create, onboarding, a share card) keep the full width. */
export function showsRightRail(pathname: string): boolean {
  if (pathname === "/forfeit" || pathname.startsWith("/forfeit/new")) return false;
  return !(
    pathname.startsWith("/board") ||
    pathname === "/play" ||
    pathname === "/profile/flex" ||
    pathname.startsWith("/daily-claim/verify") ||
    pathname.startsWith("/join/") ||
    pathname.startsWith("/partner/")
  );
}

function Card({ children, className }: { children: React.ReactNode; className?: string }) {
  return <section className={cn("rounded-2xl border border-line bg-white p-4", className)}>{children}</section>;
}

function CardTitle({ children, href, action }: { children: React.ReactNode; href?: string; action?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between">
      <h2 className="m-0 text-[17px] font-bold">{children}</h2>
      {href ? (
        <Link href={href} className="text-[13px] font-semibold text-muted-foreground no-underline hover:text-ink">
          {action ?? "View"}
        </Link>
      ) : null}
    </div>
  );
}

/** Streak · G$ · Weekly Pot share, one row at the top. */
function StatRow({ address }: { address: string }) {
  const { currentStreak } = useUserStreak(address);
  const { formatted } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const balance = Number(formatted) || 0;
  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-2 gap-2">
        <Link href="/streaks" className="flex items-center gap-2 rounded-2xl border border-line bg-white px-3 py-2.5 text-ink no-underline hover:bg-well">
          <Flame size={22} lit={currentStreak > 0} />
          <span className="min-w-0">
            <span className="block text-[17px] font-bold leading-none tabular-nums">{currentStreak}</span>
            <span className="block text-[12px] font-medium text-muted-foreground">day streak</span>
          </span>
        </Link>
        <Link href="/rewards" className="flex items-center gap-2 rounded-2xl border border-line bg-white px-3 py-2.5 text-ink no-underline hover:bg-well">
          <Coin size={22} />
          <span className="min-w-0">
            <span className="block truncate text-[17px] font-bold leading-none tabular-nums">{fmtShort(balance)}</span>
            <span className="block text-[12px] font-medium text-muted-foreground">G$ in wallet</span>
          </span>
        </Link>
      </div>
      <BuyGdButton
        className={cn(
          "press-edge flex h-10 w-full items-center justify-center gap-1.5 rounded-2xl text-[13px] font-bold",
          balance < 500 ? "bg-ink text-white shadow-edge-ink" : "border border-line bg-white text-ink hover:bg-well",
        )}
      >
        <ArrowLeftRight className="h-4 w-4" /> Swap
      </BuyGdButton>
    </div>
  );
}

/** Today's free G$: verify, claim, or when it comes back. */
function ClaimCard() {
  const { isInitialized, isWhitelisted, hasClaimed, entitlement, nextClaimTime, claim, isClaiming, sdkReady } = useGoodDollarClaim();
  const { start: startFaceCheck } = useFaceCheck();
  const afterClaim = useMovementAfterClaim(claim, hasClaimed);
  const weekLive = movementPhase() === "live";
  const claimable = useMemo(
    () => (entitlement != null && entitlement > 0n && !hasClaimed ? Number(formatUnits(entitlement, 18)) : 0),
    [entitlement, hasClaimed],
  );
  const next = nextClaimTime ? nextClaimTime.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" }) : null;

  const button = "flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-[15px] font-bold disabled:opacity-60";
  // GoodDollar's SDK can take a while: show the card once its state is known, never a lasting spinner.
  if (!isInitialized) return null;
  return (
    <>
    <Card>
      <CardTitle>Free G$ today</CardTitle>
      {!isInitialized ? (
        <span className={cn(button, "bg-well")}>
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </span>
      ) : !isWhitelisted ? (
        <>
          <p className="m-0 mb-3 text-[14px] font-semibold text-muted-foreground">One quick face check unlocks free G$ every day.</p>
          <button type="button" onClick={startFaceCheck} className={cn(button, "press-edge bg-ink text-white shadow-edge-ink")}>
            <ShieldCheck className="h-4 w-4" /> Verify to claim
          </button>
        </>
      ) : claimable > 0 ? (
        <button
          type="button"
          onClick={() => void afterVote(afterClaim.claim)}
          disabled={isClaiming || !sdkReady}
          className={cn(button, "press-edge bg-green text-white shadow-edge-green")}
        >
          {isClaiming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Gift className="h-4 w-4" />} Claim {fmt(claimable)} G$
        </button>
      ) : (
        <p className="m-0 text-[14px] font-semibold text-muted-foreground">
          Claimed for today.{next ? ` Next one at ${next}.` : ""}
        </p>
      )}
      {weekLive ? (
        <Link href="/movement" className="mt-2 block text-[12px] font-bold text-ink no-underline">
          This week: a {movementMinLabel()} top-up or cheer ranks. Claim does not.
        </Link>
      ) : null}
    </Card>
    <MovementAfterClaim open={afterClaim.open} onOpenChange={afterClaim.setOpen} />
    </>
  );
}

type PotView = {
  start: string;
  end: string;
  potG: number;
  perTicket: number;
  me: { days: string[]; keptToday: boolean; estimate: number; tickets: number; onTrack: boolean; streakWeeks?: number } | null;
};

/** The reward pool on the homepage sidebar: 1,000,000 G$, about $100. */
function PotCard({ address }: { address: string | null }) {
  const contest = movementIsContest();
  const { data } = useQuery<PotView>({
    queryKey: ["rail-pot", address],
    queryFn: async () => {
      const r = await fetch("/api/pot", { credentials: "include" });
      if (!r.ok) throw new Error("pot");
      return r.json();
    },
    staleTime: 60_000,
    enabled: !contest,
  });

  if (contest) {
    return (
      <Card>
        <CardTitle href="/leaderboard" action="See the board">
          G$ Movement Week
        </CardTitle>
        <p className="m-0 text-[28px] font-bold leading-none">
          {fmt(ACTIVE_POT.weeklyG)} <span className="text-[15px] font-semibold text-muted-foreground">G$</span>
        </p>
        <p className="m-0 mt-1 text-[13px] font-semibold text-muted-foreground">≈ ${ACTIVE_POT.weeklyUsd}</p>
        <p className="m-0 mt-3 text-[14px] font-semibold leading-snug text-muted-foreground">
          Paid by hand. Nobody is paid more than ${MOVEMENT.capUsd}.
        </p>
      </Card>
    );
  }

  return (
    <Card>
      <CardTitle href="/how-to-earn#tickets" action="How it works">
        Reward pool
      </CardTitle>
      <p className="m-0 text-[28px] font-bold leading-none">
        {fmt(ACTIVE_POT.weeklyG)} <span className="text-[15px] font-semibold text-muted-foreground">G$</span>
      </p>
      <p className="m-0 mt-1 text-[13px] font-semibold text-muted-foreground">≈ ${ACTIVE_POT.weeklyUsd}</p>
      <p className="m-0 mt-3 text-[14px] font-semibold leading-snug text-muted-foreground">
        For referrals and what you do on the app.
        {address && data?.me && data.me.estimate > 0 ? (
          <>
            {" "}
            On track for about <b className="text-ink">{fmt(data.me.estimate)} G$</b> on Monday.
          </>
        ) : null}
      </p>
    </Card>
  );
}

type NearRow = { rank: number; wallet_address: string; username: string | null; points_total: number };

/** The week's top 10, always. */
function BoardCard({ address }: { address: string | null }) {
  const { data, isLoading } = useQuery<{ leaderboard: NearRow[]; myEntry: { rank: number } | null }>({
    queryKey: ["rail-board", address],
    queryFn: async () => {
      const q = new URLSearchParams({ window: "week" });
      if (address) q.set("address", address);
      const r = await fetch(`/api/leaderboard/global?${q}`);
      if (!r.ok) throw new Error("board");
      return r.json();
    },
    staleTime: 120_000,
  });
  const rows = data?.leaderboard.slice(0, 10) ?? [];
  const me = address?.toLowerCase();
  // Real profile photos (initials only for players who never added one).
  const pfps = usePfps(rows.map((r) => r.wallet_address));

  return (
    <Card>
      <CardTitle href="/leaderboard" action="See all">
        This week&apos;s board
      </CardTitle>
      {isLoading ? (
        <div className="flex flex-col gap-2">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((i) => (
            <span key={i} className="h-9 animate-pulse rounded-xl bg-well" />
          ))}
        </div>
      ) : rows.length === 0 ? (
        <p className="m-0 text-[14px] font-semibold text-muted-foreground">No one has scored this week yet. Be first.</p>
      ) : (
        <ol className="m-0 flex list-none flex-col gap-1 p-0">
          {rows.map((r) => {
            const mine = r.wallet_address.toLowerCase() === me;
            return (
              <li
                key={r.wallet_address}
                className={cn("flex items-center gap-2.5 rounded-xl px-2 py-1.5", mine && "bg-yellow-soft")}
              >
                <span className="w-7 shrink-0 text-right text-[13px] font-semibold tabular-nums text-muted-foreground">{r.rank}</span>
                <UserAvatar address={r.wallet_address} username={r.username} pfpUrl={pfps[r.wallet_address.toLowerCase()]} size={32} />
                <span className="min-w-0 flex-1 truncate text-[14px] font-bold">{mine ? "You" : (r.username ?? `${r.wallet_address.slice(0, 6)}…`)}</span>
                <span className="shrink-0 text-[13px] font-bold tabular-nums text-muted-foreground">{fmtShort(r.points_total)} pts</span>
              </li>
            );
          })}
        </ol>
      )}
      {address && !data?.myEntry && !isLoading ? (
        <p className="m-0 mt-2 text-[13px] font-semibold text-muted-foreground">Keep a day this week to get on the board.</p>
      ) : null}
    </Card>
  );
}

function GuestCard() {
  return (
    <Card>
      <span className="float-right -mt-1" aria-hidden>
        <Trophy size={40} />
      </span>
      <h2 className="m-0 text-[18px] font-bold leading-tight">Build a habit, earn G$</h2>
      <p className="m-0 mt-1.5 text-[14px] font-medium text-muted-foreground">Pick a habit, post one photo a day, and get paid for showing up.</p>
      <Link
        href="/sign-in"
        className="press-edge mt-3 flex h-11 items-center justify-center rounded-2xl bg-yellow text-[15px] font-bold text-ink no-underline shadow-edge-yellow"
      >
        Get started
      </Link>
    </Card>
  );
}

export function RightRail() {
  const pathname = usePathname() ?? "";
  const { address, authenticated } = useAuth();
  if (!showsRightRail(pathname)) return null;
  const signedIn = authenticated && !!address;
  const onBoard = pathname.startsWith("/leaderboard");
  const onMoney = pathname.startsWith("/rewards") || pathname.startsWith("/wallet") || pathname.startsWith("/daily-claim");

  return (
    <aside
      aria-label="Your progress"
      className="hidden h-full w-[340px] shrink-0 flex-col gap-4 overflow-y-auto border-l-2 border-line bg-white px-5 py-6 scrollbar-hide xl:flex"
    >
      {signedIn ? <StatRow address={address!} /> : <GuestCard />}
      {signedIn && !onMoney ? <ClaimCard /> : null}
      {signedIn ? <FlowStateCard /> : null}
      <PotCard address={signedIn ? address! : null} />
      {onBoard || pathname.startsWith("/movement") ? null : movementIsContest() ? (
        <MovementBoard compact />
      ) : (
        <BoardCard address={signedIn ? address! : null} />
      )}
      <nav aria-label="More" className="mt-auto grid grid-cols-2 gap-x-4 gap-y-1.5 px-1 text-[13px] font-bold text-muted-foreground">
        <Link href="/how-to-earn" className="text-muted-foreground no-underline hover:text-ink">
          How to earn
        </Link>
        <Link href="/how-it-works" className="text-muted-foreground no-underline hover:text-ink">
          How it works
        </Link>
        <Link href="/settings" className="text-muted-foreground no-underline hover:text-ink">
          Settings
        </Link>
        <Link href="/support" className="inline-flex items-center gap-0.5 text-muted-foreground no-underline hover:text-ink">
          Help <ChevronRight className="h-3.5 w-3.5" />
        </Link>
      </nav>
    </aside>
  );
}
