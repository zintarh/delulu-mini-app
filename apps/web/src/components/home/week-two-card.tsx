"use client";

import Link from "next/link";
import { Gift } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { WEEK_TWO, type WeekTwoState } from "@/lib/retention/week-two";

const fmt = (n: number) => n.toLocaleString("en-US");
const dayName = (ms: number) => new Date(ms).toLocaleDateString("en-GB", { weekday: "long", timeZone: "Africa/Lagos" });

/**
 * New players: come back next week and earn 5,000 G$ (lib/retention/week-two.ts).
 * Week one: when it starts. Week two: how far they are. Hidden for everyone else.
 */
export function WeekTwoCard({ address }: { address: string }) {
  const { data } = useQuery<WeekTwoState | null>({
    queryKey: ["week-two", address.toLowerCase()],
    staleTime: 60_000,
    queryFn: async () => {
      const res = await fetch(`/api/retention/week-two?address=${encodeURIComponent(address)}`);
      return res.ok ? ((await res.json()) as WeekTwoState) : null;
    },
  });
  if (!data || (data.phase !== "week_one" && data.phase !== "week_two")) return null;
  const [first, second] = WEEK_TWO.steps;

  let title: string;
  let line: string;
  if (data.phase === "week_one") {
    title = `Come back next week, get ${fmt(WEEK_TWO.totalG)} G$`;
    line = `From ${dayName(data.weekTwoStartMs!)}: ${fmt(first.g)} G$ for your first photo, ${fmt(second.g)} G$ more when you post on ${second.days} days.`;
  } else if (data.photoDays === 0) {
    title = `Your ${fmt(WEEK_TWO.totalG)} G$ week is on`;
    line = `Post a photo today for ${fmt(first.g)} G$. Post on ${second.days} days this week for ${fmt(second.g)} G$ more.`;
  } else if (data.nextStep) {
    title = `${fmt(data.earnedG)} G$ earned · ${data.photoDays} of ${data.nextStep.days} days`;
    line = `Post on ${data.nextStep.days - data.photoDays} more day${data.nextStep.days - data.photoDays === 1 ? "" : "s"} this week for ${fmt(data.nextStep.g)} G$ more. Claim yours in Rewards.`;
  } else {
    title = `You earned the full ${fmt(WEEK_TWO.totalG)} G$ 🎉`;
    line = "Claim it in Rewards, and keep your streak going.";
  }
  const claim = data.phase === "week_two" && data.earnedG > 0;

  return (
    <div className="flex items-center gap-3 rounded-2xl border-2 border-green-line bg-green-soft px-3.5 py-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-green">
        <Gift className="h-4 w-4 text-white" aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="m-0 text-sm font-extrabold leading-snug">{title}</p>
        <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-muted-foreground">{line}</p>
      </div>
      {claim ? (
        <Link href="/rewards" className="press-edge shrink-0 rounded-xl border-2 border-ink bg-ink px-3 py-1.5 text-xs font-bold text-white no-underline">
          Claim
        </Link>
      ) : null}
    </div>
  );
}
