import { isFirstWeekSlug } from "@/lib/bingo/first-week";
import { isStarterSlug } from "@/lib/bingo/starter";
import { fmtG } from "@/lib/bingo/format";
import type { StakeRulesView } from "@/lib/season/rules";

export type BingoStakeGate = Pick<StakeRulesView, "live" | "tier" | "minStake">;

type BingoStakeTarget = { slug: string; durationDays: number };

/** Whether this wallet is blocked from this stake on this Bingo. */
export function bingoStakeLocked(bingo: BingoStakeTarget, stake: number, rules: BingoStakeGate): boolean {
  if (!rules.live) return false;
  if (isFirstWeekSlug(bingo.slug)) return false;
  if (isStarterSlug(bingo.slug) && rules.tier === "newcomer") return false;
  if (bingo.durationDays === 3) return false;
  return stake < rules.minStake;
}

/** Lowest stake on this Bingo this wallet can actually join, or null if none. */
export function lowestJoinableStake(
  bingo: BingoStakeTarget & { tiers: { stake: number }[] },
  rules: BingoStakeGate,
): number | null {
  const open = bingo.tiers.filter((t) => t.stake > 0 && !bingoStakeLocked(bingo, t.stake, rules));
  if (open.length === 0) return null;
  return Math.min(...open.map((t) => t.stake));
}

/**
 * Why this stake is closed. Null when they can join it.
 * Spell out first-week / new-player so they don't just see "min 1,000 G$".
 */
export function lockedStakeReason(bingo: BingoStakeTarget, stake: number, rules: BingoStakeGate): string | null {
  if (!bingoStakeLocked(bingo, stake, rules)) return null;
  if (isStarterSlug(bingo.slug) && rules.tier !== "newcomer") {
    return `This ${fmtG(stake)} G$ card is for new players in their first week. You've already done that week, so you can't join it. After your first week you need at least ${fmtG(rules.minStake)} G$ to start a Bingo.`;
  }
  return `${fmtG(stake)} G$ is only for your first week. After that, the minimum to start a Bingo is ${fmtG(rules.minStake)} G$.`;
}

/** Sticky / tile label: never advertise 100 G$ to someone who can't pay it. */
export function joinCtaLabel(
  bingo: BingoStakeTarget & { enrollment?: string; tiers: { stake: number }[] },
  rules: BingoStakeGate,
  opts?: { alreadyPlaying?: boolean },
): string {
  const joinAt = lowestJoinableStake(bingo, rules);
  const rolling = bingo.enrollment === "rolling";
  if (joinAt == null) return "This card is for new players";
  if (opts?.alreadyPlaying && rolling) return `Start a fresh card · ${fmtG(joinAt)} G$`;
  if (rolling) return `Start · ${fmtG(joinAt)} G$`;
  return `Join · from ${fmtG(joinAt)} G$`;
}
