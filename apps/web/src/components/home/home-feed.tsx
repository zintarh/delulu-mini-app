"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { UserAvatar } from "@/components/ui/user-avatar";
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

/**
 * "Today on Delulu" (Strava-style): the latest kept days from other players,
 * photo first. Six on desktop (two rows of three), four on phones.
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
  const items = (data?.items ?? []).slice(0, 6);
  if (!isLoading && items.length === 0) return null;

  return (
    <section className={cn("flex flex-col gap-3", className)} aria-label="Today on Delulu">
      <div className="flex items-baseline justify-between">
        <h2 className="m-0 text-[20px] font-extrabold tracking-[-0.01em]">Today on Delulu</h2>
        <Link href="/leaderboard" className="text-[14px] font-extrabold text-muted-foreground no-underline hover:text-ink">
          Leaderboard
        </Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-4">
        {isLoading
          ? Array.from({ length: 6 }, (_, i) => (
              <div key={i} className={cn("aspect-[4/5] animate-pulse rounded-[20px] bg-well", i >= 4 && "hidden lg:block")} />
            ))
          : items.map((it, i) => (
              <Link
                key={it.wallet}
                href={`/bingo/${it.bingoSlug}`}
                className={cn(
                  "group flex flex-col overflow-hidden rounded-[20px] border-2 border-line bg-white text-ink no-underline transition-colors hover:border-ink/30",
                  i >= 4 && "hidden lg:flex",
                )}
              >
                <span className="relative block aspect-[4/5] overflow-hidden bg-well">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={it.photoUrl}
                    alt={it.mission ? `${it.username}: ${it.mission}` : `${it.username}'s photo`}
                    loading="lazy"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                  />
                  <span className="absolute left-2 top-2 rounded-full bg-white/95 px-2 py-0.5 text-[11px] font-extrabold">Day {it.day}</span>
                </span>
                <span className="flex items-center gap-2 px-3 py-2.5">
                  <UserAvatar address={it.wallet} username={it.username} pfpUrl={it.pfpUrl} size={28} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-extrabold">@{it.username}</span>
                    <span className="block truncate text-[12px] font-semibold text-muted-foreground">
                      {it.bingoTitle} · {ago(it.at)}
                    </span>
                  </span>
                </span>
              </Link>
            ))}
      </div>
    </section>
  );
}
