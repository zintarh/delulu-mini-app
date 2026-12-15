"use client";

import { MOVEMENT } from "@/lib/movement/config";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { UserAvatar } from "@/components/ui/user-avatar";
import { useReportHomeReady } from "@/components/home/home-ready";
import { cn } from "@/lib/utils";

type FeedItem = {
  wallet: string;
  username: string | null;
  pfpUrl: string | null;
  photoUrl: string;
  mission: string | null;
  day: number;
  bingoTitle: string;
  bingoSlug: string;
  at: string;
};

function ago(iso: string): string {
  const m = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h}h ago` : `${Math.round(h / 24)}d ago`;
}

/** The day's task, when it says more than the habit name. */
function taskLine(it: FeedItem): string | null {
  const habit = it.bingoTitle.trim().toLowerCase();
  const task = it.mission?.trim();
  if (!task || task.toLowerCase() === habit) return null;
  return task;
}

/**
 * "Today on Delulu": one sliding row of what players kept today.
 * The habit is the headline. The photo is the proof, not the whole card.
 */
export function HomeFeed({ className }: { className?: string }) {
  const { data, isLoading } = useQuery<{ items: FeedItem[] }>({
    queryKey: ["home-feed"],
    queryFn: async () => {
      const r = await fetch("/api/feed");
      if (!r.ok) throw new Error("feed");
      return r.json();
    },
    staleTime: 60_000,
  });
  const items = data?.items ?? [];
  // Home stays on its one skeleton until this row is ready, so the cards don't load a second time.
  useReportHomeReady("feed", !isLoading);
  if (!isLoading && items.length === 0) return null;

  const cards = isLoading
    ? Array.from({ length: 4 }, (_, i) => <FeedSkeleton key={i} />)
    : items.map((it) => <FeedCard key={it.wallet} item={it} />);

  return (
    <section className={cn("flex flex-col gap-3", className)} aria-label="Today on Delulu">
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-[20px] font-bold tracking-[-0.01em]">Today on Delulu</h2>
        <Link href="/leaderboard" className="text-[14px] font-semibold text-muted-foreground no-underline hover:text-ink">
          {MOVEMENT.name}
        </Link>
      </div>
      <div className="home-feed-viewport -mx-5 overflow-hidden">
        <div
          className={cn("flex w-max", items.length > 1 && "home-feed-slide")}
          style={items.length > 1 ? { animationDuration: `${Math.max(items.length, 4) * 6}s` } : undefined}
        >
          <div className="flex gap-3 pl-5 pr-1.5">{cards}</div>
          {items.length > 1 ? (
            <div className="home-feed-copy flex gap-3 pl-1.5 pr-5" aria-hidden>
              {items.map((it) => (
                <FeedCard key={`${it.wallet}-copy`} item={it} />
              ))}
            </div>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function FeedCard({ item }: { item: FeedItem }) {
  const task = taskLine(item);
  const name = item.username ?? "someone";
  return (
    <Link
      href={`/bingo/${item.bingoSlug}`}
      className="flex w-[300px] shrink-0 gap-3 rounded-2xl border border-line bg-white p-3 text-ink no-underline hover:border-ink/20"
    >
      <span className="relative h-[84px] w-[72px] shrink-0 overflow-hidden rounded-xl bg-well">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={item.photoUrl} alt="" className="h-full w-full object-cover" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-center gap-0.5">
        <span className="line-clamp-2 text-[16px] font-bold leading-snug">{item.bingoTitle}</span>
        {task ? <span className="line-clamp-2 text-[13px] font-medium leading-snug text-ink/80">{task}</span> : null}
        <span className="mt-1 flex items-center gap-1.5 truncate text-[12px] font-medium text-muted-foreground">
          <UserAvatar address={item.wallet} username={item.username} pfpUrl={item.pfpUrl} size={16} />
          <span className="truncate">
            <span className="text-[#157041]">@{name} kept day {item.day}</span>
            {" · "}
            {ago(item.at)}
          </span>
        </span>
      </span>
    </Link>
  );
}

function FeedSkeleton() {
  return (
    <div className="flex w-[300px] shrink-0 gap-3 rounded-2xl border border-line bg-white p-3">
      <div className="h-[84px] w-[72px] shrink-0 animate-pulse rounded-xl bg-well" />
      <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
        <div className="h-4 w-4/5 animate-pulse rounded bg-well" />
        <div className="h-3 w-3/5 animate-pulse rounded bg-well" />
        <div className="mt-1 flex items-center gap-1.5">
          <div className="h-4 w-4 shrink-0 animate-pulse rounded-full bg-well" />
          <div className="h-3 w-24 animate-pulse rounded bg-well" />
        </div>
      </div>
    </div>
  );
}
