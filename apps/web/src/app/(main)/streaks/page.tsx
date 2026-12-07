"use client";

import { useEffect, Suspense } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Flame as FlameIcon, Target, type LucideIcon } from "lucide-react";
import { MainPage } from "@/components/main-app-header";
import { PageBackHeader } from "@/components/page-back-header";
import { Bolt, Flame, GameCard, HabitTile, HudPill, Lulu, MonoLabel, type HabitTint } from "@/components/ds";
import { WeekFlamesView } from "@/components/home/home-progress";
import { useAuth } from "@/hooks/use-auth";
import { useUserStreak } from "@/hooks/useUserStreak";
import { forfeitProofPointsForStake } from "@/lib/dashboard/campaign-constants";
import { isSeason2PointsLive } from "@/lib/season/rules";
import { useAllUsersLeaderboard } from "@/hooks/graph/useAllUsersLeaderboard";

// Contract constants (mirrors Delulu-v3.sol); proof points are tiered by
// stake, as the subgraph credits them (forfeitProofPointsForStake).
const G = BigInt("1000000000000000000");
const POINTS = {
  proofWord: forfeitProofPointsForStake(null),
  proofBase: forfeitProofPointsForStake(BigInt(isSeason2PointsLive() ? 5_000 : 1_000) * G),
  proofHigh: forfeitProofPointsForStake(BigInt(isSeason2PointsLive() ? 20_000 : 50_000) * G),
  streak: 250,
} as const;

const POINT_ACTIONS: { icon: LucideIcon; label: string; value: number; description: string; tint: HabitTint }[] = [
  { icon: Target, label: "Proof · your word", value: POINTS.proofWord, description: "Each kept day, nothing staked", tint: "yellow" },
  { icon: Target, label: isSeason2PointsLive() ? "Proof · 5,000 G$" : "Proof · 1,000+ G$", value: POINTS.proofBase, description: "Each kept day with money on it", tint: "yellow" },
  { icon: Target, label: isSeason2PointsLive() ? "Proof · 20,000 G$" : "Proof · 50,000+ G$", value: POINTS.proofHigh, description: "Each kept day, big stake", tint: "yellow" },
  { icon: FlameIcon, label: "Keeping a streak", value: POINTS.streak, description: "Back-to-back kept days", tint: "orange" },
];

function getStreakMessage(streak: number, keptThisWeek: number): string {
  if (streak === 0) return keptThisWeek > 0 ? "Missed a day. Post today to start again." : "Post today to light your first flame.";
  if (streak === 1) return "Day one done. Come back tomorrow.";
  if (streak < 7) return "Keep the fire going.";
  if (streak < 14) return "A full week. Nice work.";
  return "Legendary. Keep your word.";
}

export default function StreaksPage() {
  const router = useRouter();
  const { address, authenticated, isReady } = useAuth();

  useEffect(() => {
    if (isReady && !authenticated) router.replace("/sign-in");
  }, [isReady, authenticated, router]);

  return (
    <MainPage>
      <PageBackHeader title="Streak" />
      {isReady && authenticated ? (
        <Suspense fallback={<StreakContentSkeleton />}>
          <StreakContent address={address ?? null} />
        </Suspense>
      ) : (
        <StreakContentSkeleton />
      )}
    </MainPage>
  );
}

function StreakContent({ address }: { address: string | null }) {
  const addr = address ?? undefined;
  const { currentStreak, weekDays, todayIndex, isLoading } = useUserStreak(addr);
  // All-time points drive levels — Season 1 totals are kept, never reset.
  const { myRankEntry } = useAllUsersLeaderboard(0, addr, 1);
  const totalPoints = myRankEntry?.points ?? null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-5 pb-10 pt-3 xl:max-w-3xl">
      {isLoading ? (
        <div className="h-[260px] animate-pulse rounded-[20px] bg-line" />
      ) : (
        <GameCard tone={currentStreak > 0 ? "yellow" : "default"} className="flex animate-rise flex-col items-center px-4 pb-5 pt-6 text-center">
          {currentStreak > 0 ? (
            <Flame size={56} className="animate-bob" />
          ) : (
            <Lulu size={56} mood="worried" />
          )}
          <span className="mt-2 font-display text-[64px] font-black leading-none tabular-nums">{currentStreak}</span>
          <MonoLabel className="mt-1">day streak</MonoLabel>
          {totalPoints !== null ? (
            <HudPill className="mt-3 text-sm">
              <Bolt size={16} />
              {totalPoints.toLocaleString()} pts
            </HudPill>
          ) : null}
          <p className="mt-3 text-sm font-semibold text-muted-foreground">{getStreakMessage(currentStreak, weekDays.filter(Boolean).length)}</p>
        </GameCard>
      )}

      <section className="space-y-2.5">
        <MonoLabel>This week</MonoLabel>
        <WeekFlamesView weekDays={weekDays} todayIndex={todayIndex} />
        <p className="text-center text-xs text-muted-foreground">New week every Monday. Miss a day and your streak starts again.</p>
      </section>

      <section className="space-y-2.5">
        <MonoLabel>How points work</MonoLabel>
        {POINT_ACTIONS.map(({ icon, label, value, description, tint }) => (
          <GameCard key={label} className="flex items-center gap-3 p-3">
            <HabitTile icon={icon} tint={tint} size={42} />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-extrabold">{label}</p>
              <p className="truncate text-xs text-muted-foreground">{description}</p>
            </div>
            <span className="shrink-0 font-display text-lg font-extrabold tabular-nums">
              +{value.toLocaleString()}
            </span>
          </GameCard>
        ))}
        <p className="pt-1 text-xs leading-relaxed text-muted-foreground">
          Points move you up the{" "}
          <Link href="/leaderboard" className="font-semibold text-ink underline-offset-2 hover:underline">
            leaderboard
          </Link>
          .
        </p>
      </section>
    </div>
  );
}

function StreakContentSkeleton() {
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-5 pb-10 pt-3 xl:max-w-3xl">
      <div className="h-[260px] animate-pulse rounded-[20px] bg-line" />
      <div className="space-y-2.5">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-[66px] w-full animate-pulse rounded-[20px] bg-line" />
        ))}
      </div>
    </div>
  );
}
