/**
 * Week Two bonus (13 Dec 2026): retention as GoodDollar counts it — players
 * whose first move on Delulu was in week N and who come back in week N+1.
 * Weeks are the season's epochs: Tuesday 00:00 Lagos to Monday night.
 *
 * A new player earns up to 5,000 G$ in their second week:
 *   - 2,000 G$ for their first accepted photo that week
 *   - 3,000 G$ more on their third photo day that week
 * Credited through the RewardVault, so they claim it in Rewards (a signed call
 * in week two as well). GoodDollar-verified only, once per person (identity root).
 * Old players never qualify: only cohorts from WEEK_TWO.firstCohortMs on.
 */
import { LAGOS_OFFSET_MS } from "@/lib/movement/config";

const DAY = 86_400_000;
const WEEK = 7 * DAY;

export const WEEK_TWO = {
  /** Tuesday 3 Nov 2026 00:00 Lagos: epoch 0. Every week starts on a Tuesday. */
  epoch0Ms: Date.parse("2026-11-03T00:00:00+01:00"),
  /** First cohort that qualifies: players new in the week of Tue 8 Dec 2026. */
  firstCohortMs: Date.parse("2026-12-08T00:00:00+01:00"),
  steps: [
    { step: 1, days: 1, g: 2_000 },
    { step: 2, days: 3, g: 3_000 },
  ],
  totalG: 5_000,
  /** Still credit a step earned in week two this long after it ends (cron lag, verification). */
  graceMs: 2 * DAY,
} as const;

export type WeekTwoStep = (typeof WEEK_TWO.steps)[number];

export function weekIndex(ms: number): number {
  return Math.floor((ms - WEEK_TWO.epoch0Ms) / WEEK);
}

export function weekStartMs(index: number): number {
  return WEEK_TWO.epoch0Ms + index * WEEK;
}

export function lagosDay(ms: number): string {
  return new Date(ms + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

/** Does a player whose first move was at `firstMs` take part at all? */
export function inProgram(firstMs: number): boolean {
  return firstMs >= WEEK_TWO.firstCohortMs;
}

/** Steps earned for this many photo days in week two. */
export function stepsEarned(photoDays: number): WeekTwoStep[] {
  return WEEK_TWO.steps.filter((s) => photoDays >= s.days);
}

export type WeekTwoPhase = "none" | "week_one" | "week_two" | "over";

export type WeekTwoState = {
  phase: WeekTwoPhase;
  /** Start of week two (Tuesday 00:00 Lagos), ms. */
  weekTwoStartMs: number | null;
  weekTwoEndMs: number | null;
  photoDays: number;
  earnedG: number;
  nextStep: WeekTwoStep | null;
};

/** Pure: where a player stands, from their first move and their week-two photo days. */
export function weekTwoState(firstMs: number | null, photoDaysInWeekTwo: number, nowMs = Date.now()): WeekTwoState {
  if (firstMs == null || !inProgram(firstMs)) {
    return { phase: "none", weekTwoStartMs: null, weekTwoEndMs: null, photoDays: 0, earnedG: 0, nextStep: null };
  }
  const start = weekStartMs(weekIndex(firstMs) + 1);
  const end = start + WEEK;
  const phase: WeekTwoPhase = nowMs < start ? "week_one" : nowMs < end ? "week_two" : "over";
  const days = phase === "week_one" ? 0 : photoDaysInWeekTwo;
  const earned = stepsEarned(days);
  return {
    phase,
    weekTwoStartMs: start,
    weekTwoEndMs: end,
    photoDays: days,
    earnedG: earned.reduce((n, s) => n + s.g, 0),
    nextStep: WEEK_TWO.steps.find((s) => days < s.days) ?? null,
  };
}

export function weekTwoDedupeKey(identity: string, step: number): string {
  return `week-two:${identity.toLowerCase()}:${step}`;
}
