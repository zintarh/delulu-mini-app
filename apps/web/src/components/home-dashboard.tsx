"use client";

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

  if (awaitingAuth) {
    return sessionHint ? <HomeSignedInSkeleton className={className} /> : <HomeGuestSkeleton />;
  }

  // Signed in: wait for Lulu + your G$ (they report in) and your goals. Everyone: the Bingo list,
  // so its row doesn't pop in and push Home down (the gate still caps the wait).
  const pageDataReady = (address ? noForfeits !== null : true) && bingos !== null;
  const playing = (bingos ?? [])
    .filter((b) => b.me && b.me.status === "active" && !b.me.missedDay && b.me.phase !== "ended" && b.slug !== FIRST_WEEK_SLUG)
    .sort((a, b) => Number(!!a.me?.todayUsed) - Number(!!b.me?.todayUsed));

  return (
    <HomeReadyGate
      waitFor={address ? ["lulu", "money"] : []}
      extraReady={pageDataReady}
      skeleton={address ? <HomeSignedInSkeleton className={className} /> : <HomeGuestSkeleton className={className} />}
    >
      <div className={cn("mx-auto flex w-full flex-col gap-5 px-5 pb-10 pt-3", className)}>
        <HomeGreeting address={address} />
        <HomeFirstWeek guest={!address} />
        {address ? <FirstWeekWelcome /> : null}

        {address ? (
          <>
            <LuluHero address={address} extra={news} />
            {playing.map((b) =>
              b.me ? (
                <HomeBingoMini
                  key={b.id}
                  bingo={b}
                  card={b.me}
                  slug={b.slug}
                  title={b.title}
                  today={b.me.today}
                  proofDue={!b.me.todayUsed}
                  onBoosted={reloadBingos}
                />
              ) : null,
            )}
            {/* Balance and the daily claim live in the right column on wide screens. */}
            <HomeWalletStrip className="xl:hidden" />
            <div id="forfeit-day-card" className="flex flex-col gap-5">
              <FlowStateCard className="xl:hidden" />
              <ForfeitDayCard address={address} onEmptyChange={setNoForfeits} hideEmptyState />
            </div>
            {/* Strava-style: what other players kept today, photo first. */}
            <HomeFeed />
            <HomeBingo exclude={playing.map((b) => b.slug)} />
          </>
        ) : (
          <>
            <HomeFeed />
            <HomeBingo newcomer />
          </>
        )}
      </div>
    </HomeReadyGate>
  );
}
