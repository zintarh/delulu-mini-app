"use client";

import { HeldCashbackBanner } from "@/components/home/held-cashback-banner";
import { WeekTwoCard } from "@/components/home/week-two-card";
import { HomeFeed } from "@/components/home/home-feed";
import { useEffect, useState } from "react";
import { HomeGuestSkeleton, HomeSignedInSkeleton } from "@/components/delulu-skeleton";
import { useAuth } from "@/hooks/use-auth";
import { hasStoredAuthSession } from "@/lib/auth-session-hint";
import { ForfeitDayCard } from "@/components/forfeit/forfeit-day-card";
import { LuluHero } from "@/components/home/lulu-hero";
import { HomeReadyGate } from "@/components/home/home-ready";
import { HomeBingo } from "@/components/home/home-bingo";
import { HomeBingoMini } from "@/components/home/home-bingo-mini";
import { FIRST_WEEK_SLUG } from "@/lib/bingo/first-week";
import { HomeFirstWeek } from "@/components/home/home-first-week";
import { FirstWeekWelcome } from "@/components/home/first-week-welcome";
import { HomeWalletStrip } from "@/components/home/home-wallet-strip";
import { MovementBanner } from "@/components/movement/banner";
import { movementPhase } from "@/lib/movement/config";
import { FlowStateCard } from "@/components/home/flow-state-card";
import { useLuluHomeNews } from "@/components/home/home-lulu-news";
import { useBingoList } from "@/hooks/use-bingo";
import { HomeGreeting } from "@/components/home/home-progress";
import { cn } from "@/lib/utils";

interface HomeDashboardProps {
  className?: string;
  onCreateClick?: () => void;
}

/**
 * Home, kept short (25 Nov 2026): Lulu says the one thing to do (next step,
 * referral news) instead of a stack of cards; today's card in small; your G$
 * (balance, price, free claim, get more); your goals; Bingos in one
 * swipeable row. How it works sits next to the greeting. Missions live in Explore.
 */
export function HomeDashboard({ className }: HomeDashboardProps) {
  const { authenticated, address, isReady } = useAuth();
  const sessionHint = hasStoredAuthSession();
  const [restoreTimedOut, setRestoreTimedOut] = useState(false);
  // null until the forfeit lists load.
  const [noForfeits, setNoForfeits] = useState<boolean | null>(null);
  const news = useLuluHomeNews();
  const { bingos, reload: reloadBingos } = useBingoList();

  useEffect(() => {
    if (!sessionHint || authenticated) {
      setRestoreTimedOut(false);
      return;
    }
    const id = window.setTimeout(() => setRestoreTimedOut(true), 3_000);
    return () => window.clearTimeout(id);
  }, [sessionHint, authenticated]);

  const awaitingAuth = !restoreTimedOut && (!isReady || (!authenticated && sessionHint));

  // One skeleton for the whole wait. Swapping in a second skeleton when sign-in
  // finished made Home, and the feed, load twice.
  const pageDataReady = !awaitingAuth && (address ? noForfeits !== null : true) && bingos !== null;
  const playing = (bingos ?? [])
    .filter((b) => b.me && b.me.status === "active" && !b.me.missedDay && b.me.phase !== "ended" && b.slug !== FIRST_WEEK_SLUG)
    .sort((a, b) => Number(!!a.me?.todayUsed) - Number(!!b.me?.todayUsed));

  useEffect(() => {
    if (typeof window === "undefined" || window.location.hash !== "#top-up") return;
    document.getElementById("top-up")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [playing.length, pageDataReady]);

  return (
    <HomeReadyGate
      waitFor={address ? ["lulu", "money", "feed"] : ["feed"]}
      extraReady={pageDataReady}
      maxWaitMs={awaitingAuth ? 15_000 : 4000}
      skeleton={sessionHint || address ? <HomeSignedInSkeleton className={className} /> : <HomeGuestSkeleton className={className} />}
    >
      <div className={cn("mx-auto flex w-full flex-col gap-5 px-5 pb-10 pt-3", className)}>
        <HomeGreeting address={address} />
        {playing.length === 0 && movementPhase() === "before" ? <MovementBanner /> : null}
        <HomeFirstWeek guest={!address} />
        {address ? <FirstWeekWelcome /> : null}

        {address ? <LuluHero address={address} extra={news} /> : null}
        <div id="top-up" className="flex scroll-mt-24 flex-col gap-5">
          {address
            ? playing.map((b) =>
                b.me ? (
                  <HomeBingoMini
                    key={b.id}
                    bingo={b}
                    card={b.me}
                    slug={b.slug}
                    title={b.title}
                    today={b.me.today}
                    proofDue={!b.me.todayUsed && b.me.phase === "live" && b.me.today != null && !b.me.missedDay}
                    onBoosted={reloadBingos}
                  />
                ) : null,
              )
            : null}
        </div>
        {address ? (
          <>
            <HeldCashbackBanner address={address as `0x${string}`} />
            <WeekTwoCard address={address} />
            {/* Balance and the daily claim live in the right column on wide screens. */}
            <HomeWalletStrip className="xl:hidden" />
            <div id="forfeit-day-card" className="flex flex-col gap-5">
              <FlowStateCard className="xl:hidden" />
              <ForfeitDayCard address={address} onEmptyChange={setNoForfeits} hideEmptyState />
            </div>
          </>
        ) : null}
        {/* One feed for guest and signed-in, so a late wallet doesn't fetch it again. */}
        <HomeFeed />
        <HomeBingo newcomer={!address} exclude={address ? playing.map((b) => b.slug) : null} />
      </div>
    </HomeReadyGate>
  );
}
