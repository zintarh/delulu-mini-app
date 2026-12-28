/**
 * Cheers: send G$ to someone's Bingo card. The money goes to the card's
 * owner (minus a small pot cut). During G$ Movement every cheer of 100 G$+
 * counts for the sender, as many times as they like. Pure — shared by the API and the UI, unit-tested.
 */
import { currentReferralRound, nextReferralRound } from "@/lib/referral/campaign";
import { MOVEMENT, movementPhase } from "@/lib/movement/config";

export const CHEER_AMOUNTS = [100, 500, 1_000] as const;
/** Scoring unit (√ of G$ ÷ this). Not the minimum a player can send: see moveMinFor. */
export const MIN_CHEER_G = 100;

/**
 * Smallest cheer or top-up (5 Dec 2026): new players (first days, stake tier
 * "newcomer") can move 100 G$; everyone else 500 G$. This is also what unlocks
 * held cashback (lib/rewards/move-gate.ts).
 */
export const MOVE_MIN_G = { newcomer: 100, regular: 500 } as const;
export type MoveTier = keyof typeof MOVE_MIN_G;
export const moveMinFor = (tier: MoveTier) => MOVE_MIN_G[tier];
/** Smallest cheer or top-up the app lets them send: 100 G$ for everyone during G$ Movement. */
export const sendMinFor = (tier: MoveTier, nowMs = Date.now()) => (movementPhase(nowMs) === "live" ? Math.min(MOVEMENT.minG, moveMinFor(tier)) : moveMinFor(tier));
/** One cheer per card per day, except during G$ Movement: then as many as they like. */
export const canCheerAgain = (nowMs = Date.now()) => movementPhase(nowMs) === "live";
/** Cheer buttons by tier. */
export const cheerAmountsFor = (tier: MoveTier, nowMs = Date.now()): readonly number[] =>
  movementPhase(nowMs) === "live" ? [100, 500, 1_000, 2_500, 5_000, 10_000] : tier === "newcomer" ? [100, 500, 1_000] : [500, 1_000, 2_500];
/** A Bingo needs this many players that week for cheer ranking to show. */
export const CONTEST_MIN_PLAYERS = 5;
export const LEADERBOARD_SIZE = 10;

/** The contest week: the same Tuesday-to-Tuesday weeks as referral rounds. */
export function contestWeek(nowMs = Date.now()): { start: string; end: string } | null {
  const r = currentReferralRound(new Date(nowMs));
  return r ? { start: r.start, end: r.end } : null;
}

/**
 * Week key used when recording a cheer. Prefer the referral contest week.
 * During G$ Movement Week, cheers still record if that contest week is off.
 */
export function cheerRecordWeek(nowMs = Date.now()): { start: string; end: string } | null {
  const contest = contestWeek(nowMs);
  if (contest) return contest;
  if (movementPhase(nowMs) === "live") {
    return { start: new Date(MOVEMENT.startMs).toISOString(), end: new Date(MOVEMENT.endMs).toISOString() };
  }
  return null;
}
export const nextContestStart = (nowMs = Date.now()) => nextReferralRound(new Date(nowMs))?.start ?? null;

/** Lagos calendar day "YYYY-MM-DD". */
export const lagosDay = (ms: number) => new Date(ms + 3_600_000).toISOString().slice(0, 10);

export type CheerRow = { attemptId: string; fromWallet: string; amount: number };
export type CardScore = { attemptId: string; score: number; cheers: number; voters: number; totalG: number };

/**
 * Score = Σ over voters of √(that voter's G$ to this card ÷ 100). Ten people
 * cheering 100 G$ (10 points) beat one person cheering 5,000 G$ (≈7 points):
 * a card wins on how many people back it, not one big wallet.
 */
export function scoreCards(rows: readonly CheerRow[]): CardScore[] {
  const byCard = new Map<string, Map<string, { g: number; n: number }>>();
  for (const r of rows) {
    const voters = byCard.get(r.attemptId) ?? new Map();
    const v = voters.get(r.fromWallet) ?? { g: 0, n: 0 };
    v.g += r.amount;
    v.n += 1;
    voters.set(r.fromWallet, v);
    byCard.set(r.attemptId, voters);
  }
  return [...byCard.entries()]
    .map(([attemptId, voters]) => {
      let score = 0;
      let cheers = 0;
      let totalG = 0;
      for (const v of voters.values()) {
        score += Math.sqrt(v.g / MIN_CHEER_G);
        cheers += v.n;
        totalG += v.g;
      }
      return { attemptId, score: Math.round(score * 10) / 10, cheers, voters: voters.size, totalG };
    })
    .sort((a, b) => b.score - a.score || b.voters - a.voters);
}
