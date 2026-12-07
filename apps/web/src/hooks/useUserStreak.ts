"use client";

import { useMemo } from "react";
import { gql } from "@apollo/client";
import { useQuery } from "@apollo/client/react";
import { useCreatorForfeits } from "@/hooks/use-creator-forfeits";

const USER_VERIFIED_MILESTONES_QUERY = gql`
  query UserVerifiedMilestones($address: String!, $nowSec: BigInt!) {
    milestones(
      first: 200
      where: {
        creator: $address
        isVerified: true
        isDeleted: false
        delulu_: { isCancelled: false, resolutionDeadline_gt: $nowSec }
      }
      orderBy: verifiedAt
      orderDirection: desc
    ) {
      id
      verifiedAt
    }
  }
`;

export interface UserStreakResult {
  /**
   * This week's streak (5 Dec 2026): kept days in a row, counted from Monday
   * (Lagos). A missed day starts the count again; every Monday everyone starts
   * at 0. Max 7.
   */
  currentStreak: number;
  /** This week, Monday → Sunday (Lagos). Days still ahead are false. */
  weekDays: boolean[];
  /** 0 = Monday … 6 = Sunday: today's slot in weekDays. */
  todayIndex: number;
  /** Longest unbroken run ending today/yesterday, across weeks. Only for long-run badges. */
  longRun: number;
  /** Unique days with a verified milestone in the current calendar month (Lagos) */
  activeDaysThisMonth: number;
  totalVerified: number;
  /** Whole days since the most recent kept day (0 = today), null if never. Lagos days. */
  daysSinceKept: number | null;
  isLoading: boolean;
}

const LAGOS_MS = 3_600_000;
const DAY_MS = 86_400_000;

/** Start of the Lagos day containing `ts`, as a UTC-epoch day key. */
function lagosDay(ts: number): number {
  return Math.floor((ts + LAGOS_MS) / DAY_MS) * DAY_MS;
}

/** Pure streak math, exported for tests. `days` are lagosDay keys. */
export function weeklyStreak(days: Set<number>, now: number = Date.now()) {
  const today = lagosDay(now);
  // 1970-01-01 was a Thursday: (dayNumber + 3) % 7 → 0 = Monday.
  const todayIndex = ((today / DAY_MS + 3) % 7 + 7) % 7;
  const monday = today - todayIndex * DAY_MS;
  const weekDays = Array.from({ length: 7 }, (_, i) => i <= todayIndex && days.has(monday + i * DAY_MS));
  const run = (floor: number) => {
    let start = days.has(today) ? today : today - DAY_MS;
    let n = 0;
    while (start >= floor && days.has(start)) {
      n++;
      start -= DAY_MS;
    }
    return n;
  };
  return { todayIndex, weekDays, currentStreak: run(monday), longRun: run(-Infinity) };
}


export function useUserStreak(address: string | undefined): UserStreakResult {
  // Rounded to the hour: a per-second value made every render a new query (cache miss →
  // refetch → loading), so anything showing the streak flashed back to its skeleton.
  // It only filters out delulus already resolved, so hour precision is plenty.
  const nowSec = String(Math.floor(Date.now() / 3_600_000) * 3_600);

  const { data, loading } = useQuery<{ milestones: { id: string; verifiedAt: string | null }[] }>(
    USER_VERIFIED_MILESTONES_QUERY,
    {
      variables: { address: address?.toLowerCase() ?? "", nowSec },
      skip: !address,
      fetchPolicy: "cache-first",
      nextFetchPolicy: "cache-first",
    },
  );

  const { data: forfeits } = useCreatorForfeits(address);

  return useMemo(() => {
    const milestones = data?.milestones ?? [];

    // Collect unique Lagos days that had at least one verification
    const activeDays = new Set<number>();
    for (const m of milestones) {
      if (!m.verifiedAt) continue;
      const ts = Number(m.verifiedAt) * 1000;
      if (Number.isFinite(ts) && ts > 0) activeDays.add(lagosDay(ts));
    }
    // Contract days kept (proof in, not rejected) count toward the streak too.
    for (const f of forfeits ?? []) {
      for (const p of f.periods ?? []) {
        if (!p.proofUrl || !p.resolvedAt) continue;
        if (p.verifierAction === "rejected" || p.verifierAction === "timed_out") continue;
        const ts = new Date(p.resolvedAt).getTime();
        if (Number.isFinite(ts) && ts > 0) activeDays.add(lagosDay(ts));
      }
    }

    const todayUtc = lagosDay(Date.now());
    const { currentStreak, weekDays, todayIndex, longRun } = weeklyStreak(activeDays);

    const lagosNow = new Date(Date.now() + LAGOS_MS);
    const monthStartUtc = Date.UTC(lagosNow.getUTCFullYear(), lagosNow.getUTCMonth(), 1);
    let activeDaysThisMonth = 0;
    for (const dayMs of activeDays) {
      if (dayMs >= monthStartUtc && dayMs <= todayUtc) activeDaysThisMonth++;
    }

    let lastKeptDay = -Infinity;
    for (const dayMs of activeDays) if (dayMs <= todayUtc && dayMs > lastKeptDay) lastKeptDay = dayMs;
    const daysSinceKept = Number.isFinite(lastKeptDay) ? Math.round((todayUtc - lastKeptDay) / DAY_MS) : null;

    return {
      currentStreak,
      weekDays,
      todayIndex,
      longRun,
      daysSinceKept,
      activeDaysThisMonth,
      totalVerified: milestones.length,
      isLoading: loading && !data,
    };
  }, [data?.milestones, loading, data, forfeits]);
}
