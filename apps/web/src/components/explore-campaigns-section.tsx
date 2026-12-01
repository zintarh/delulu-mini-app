"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Lulu } from "@/components/ds";
import {
  CampaignBannerCard,
  CampaignBannerCardSkeleton,
  campaignDaysLeft,
  isCampaignOpen,
  type CampaignExploreCardData,
} from "@/components/community/campaign-explore-card";
import { useExploreCampaigns } from "@/hooks/use-explore-campaigns";
import { useBingoList } from "@/hooks/use-bingo";
import { useAuth } from "@/hooks/use-auth";
import { BingoBannerCard } from "@/components/bingo/bingo-tile";
import { PinBoard, pinAspect } from "@/components/ui/pin-board";
import { FIRST_WEEK_SLUG } from "@/lib/bingo/first-week";
import type { BingoView } from "@/lib/bingo/view";
import { CAMPAIGN_CATEGORIES, OTHER_CATEGORY, campaignCategoryFor } from "@/lib/community/campaign-category";
import { cn } from "@/lib/utils";

/** Finished campaigns shown at the bottom — the most recent few, not the whole archive. */
const FINISHED_LIMIT = 6;

type Section = { key: string; label: string; campaigns: CampaignExploreCardData[]; bingos?: BingoView[] };

/**
 * Holds the card's height before the card exists. The real card (a bingo board
 * is nine drawings) mounts once it is near the screen, then stays. Painting
 * every card at once is what froze the scroll.
 */
function PinSlot({ pin, eager, children }: { pin: string; eager?: boolean; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [on, setOn] = useState(!!eager);
  useEffect(() => {
    if (on) return;
    const el = ref.current;
    if (!el) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setOn(true);
      },
      { rootMargin: "400px 0px" },
    );
    watcher.observe(el);
    return () => watcher.disconnect();
  }, [on]);
  if (on) return children;
  return <div ref={ref} className={cn(pin, "w-full rounded-[22px] bg-well")} />;
}

/** One category: a big heading, then a Pinterest-style board — its Bingos first, then its missions. */
function CategoryRow({ section }: { section: Section }) {
  const bingos = section.bingos ?? [];
  return (
    <section>
      <h2 className="m-0 mb-3 text-[26px] font-extrabold leading-tight tracking-[-0.02em] text-ink">{section.label}</h2>
      <PinBoard wide>
        {bingos.map((b, i) => (
          <PinSlot key={b.id} pin={pinAspect(i + 1)} eager={i < 2}>
            <BingoBannerCard bingo={b} pin={pinAspect(i + 1)} />
          </PinSlot>
        ))}
        {section.campaigns.map((c, i) => (
          <PinSlot key={c.id} pin={pinAspect(bingos.length + i)} eager={bingos.length + i < 2}>
            <CampaignBannerCard campaign={c} pin={pinAspect(bingos.length + i)} />
          </PinSlot>
        ))}
      </PinBoard>
    </section>
  );
}


const bingoRank = (b: BingoView) =>
  playingBingo(b) ? 0 : b.joinable ? 1 : b.cycle?.phase === "upcoming" ? 2 : 3;

/** A card this player joined that is still going. Ended and missed attempts stay out. */
const playingBingo = (b: BingoView) => !!b.me && b.me.status === "active" && !b.me.missedDay && b.me.phase !== "ended";

/**
 * Explore: campaigns grouped by category (Workout, Reading, …) as big photo
 * cards, then recently finished ones. Categories come from each campaign's
 * title/description (lib/community/campaign-category.ts); empty ones are hidden.
 */
export function ExploreCampaignsSection({ address }: { address?: string }) {
  const { isReady } = useAuth();
  // Wait until we know who is signed in. Starting as a guest and again as them
  // loaded the board twice and rebuilt it under the scroll.
  const { data, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage, error, refetch, isRefetching } =
    useExploreCampaigns(address, "recent", {}, isReady, 50);

  const campaigns = useMemo(() => data?.pages.flatMap((page) => page.campaigns) ?? [], [data]);
  const { bingos: bingoList } = useBingoList();
  const bingos = useMemo(
    () =>
      [...(bingoList ?? [])]
        .filter((b) => b.joinable || b.me || b.enrollment === "rolling" || b.cycle?.phase === "live" || b.cycle?.phase === "upcoming")
        .sort((a, b) => bingoRank(a) - bingoRank(b)),
    [bingoList],
  );

  const sections = useMemo<Section[]>(() => {
    const open = campaigns.filter(isCampaignOpen);
    const yoursCampaigns = open.filter((c) => c.isJoined);
    const yoursBingos = bingos.filter(playingBingo);
    const byKey = new Map<string, CampaignExploreCardData[]>();
    for (const c of open) {
      if (c.isJoined) continue;
      const { key } = campaignCategoryFor(c.title, c.description);
      byKey.set(key, [...(byKey.get(key) ?? []), c]);
    }
    // Bingos are missions too: each goes in its category. Ones you're playing lead the page instead.
    const firstWeek = bingos.filter((b) => b.slug === FIRST_WEEK_SLUG && !playingBingo(b));
    const bingosByKey = new Map<string, BingoView[]>();
    for (const b of bingos) {
      if (b.slug === FIRST_WEEK_SLUG || playingBingo(b)) continue;
      const { key } = campaignCategoryFor(b.title, b.description);
      bingosByKey.set(key, [...(bingosByKey.get(key) ?? []), b]);
    }
    // Within a category: yours first, then the ones ending soonest.
    const order = (list: CampaignExploreCardData[]) =>
      [...list].sort(
        (a, b) =>
          Number(b.isJoined) - Number(a.isJoined) ||
          (campaignDaysLeft(a) ?? 1e9) - (campaignDaysLeft(b) ?? 1e9),
      );
    const result: Section[] = [...CAMPAIGN_CATEGORIES, OTHER_CATEGORY]
      .filter((cat) => byKey.has(cat.key) || bingosByKey.has(cat.key))
      .map((cat) => ({ key: cat.key, label: cat.label, campaigns: order(byKey.get(cat.key) ?? []), bingos: bingosByKey.get(cat.key) ?? [] }));
    // Fullest categories first ("Finished" is added after, so it stays last).
    result.sort((x, y) => (y.campaigns.length + (y.bingos?.length ?? 0)) - (x.campaigns.length + (x.bingos?.length ?? 0)));
    // First Week (new and invited players only) leads the categories: it's where they should start.
    if (firstWeek.length) result.unshift({ key: "start", label: "Start here", campaigns: [], bingos: firstWeek });
    // Cards you're still playing sit above everything, so you don't hunt for them.
    if (yoursBingos.length > 0 || yoursCampaigns.length > 0) {
      result.unshift({ key: "yours", label: "Your cards", campaigns: yoursCampaigns, bingos: yoursBingos });
    }

    const finished = campaigns.filter((c) => !isCampaignOpen(c)).slice(0, FINISHED_LIMIT);
    if (finished.length > 0) result.push({ key: "finished", label: "Finished", campaigns: finished });
    return result;
  }, [campaigns, bingos]);

  // Wait for Bingos as well: they sort into the sections, so landing late would reshuffle them on screen.
  if (!isReady || isLoading || bingoList === null) {
    return (
      <div className="space-y-8">
        {[0, 1].map((i) => (
          <div key={i}>
            <div className="mb-3 h-7 w-40 animate-pulse rounded-lg bg-ink/10" />
            <PinBoard wide>
              {[0, 1, 2, 3].map((k) => (
                <CampaignBannerCardSkeleton key={k} pin={pinAspect(k)} />
              ))}
            </PinBoard>
          </div>
        ))}
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex flex-col items-center gap-2 py-12 text-center">
        <p className="text-sm text-muted-foreground">Couldn&apos;t load missions. Try again.</p>
        <button type="button" onClick={() => void refetch()} disabled={isRefetching} className="text-sm font-bold text-ink underline">
          {isRefetching ? "Retrying…" : "Retry"}
        </button>
      </div>
    );
  }

  if (sections.length === 0 && bingos.length === 0) {
    return (
      <div className="flex flex-col items-center py-14 text-center">
        <Lulu size={64} mood="dream" />
        <p className="mt-3 text-sm font-semibold text-muted-foreground">No missions right now</p>
      </div>
    );
  }

  return (
    <div className="space-y-9">
      {sections.map((section) => (
        <CategoryRow key={section.key} section={section} />
      ))}
      {hasNextPage ? (
        <button
          type="button"
          onClick={() => void fetchNextPage()}
          disabled={isFetchingNextPage}
          className="h-12 w-full rounded-2xl border border-line bg-white text-[15px] font-bold text-ink disabled:opacity-60"
        >
          {isFetchingNextPage ? "Loading…" : "More missions"}
        </button>
      ) : null}
    </div>
  );
}
