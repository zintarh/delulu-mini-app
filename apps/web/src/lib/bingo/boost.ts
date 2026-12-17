/**
 * Daily Boost — client-safe rules, shared by the server (cashback, recording)
 * and the app (meter, Claim & boost).
 *
 * Before a day's photo, the player can add G$ to their card's stake (on-chain:
 * ForfeitMarket.boostCommitment). Boosts follow the stake's rules — back on
 * finishing, lost on a miss. Finishing pays cashback on the whole pot:
 * BASE_PCT, plus STEP_PCT for every day they boosted AND kept, up to MAX_PCT.
 *
 * Fairness rules:
 *  - Only boosts before that day's photo count (the contract refuses once the
 *    day is resolved; the server only records what the contract accepted).
 *  - The whole top-up joins the stake, at any starting level. Cashback is on
 *    that bigger stake. The player chooses the amount from their balance.
 *  - A boosted day adds to the % only if that day's photo was kept.
 *
 * `live` is the switch: off until the contract upgrade with boostCommitment is
 * on mainnet (docs/drafts/daily-boost). With it off nothing changes anywhere.
 */
import { parseAbi } from "viem";

/** ForfeitMarket's Daily Boost surface (the v4 upgrade, docs/drafts/daily-boost). */
export const BOOST_ABI = parseAbi([
  "function boostCommitment(uint256 commitmentId, uint256 amount)",
  "function boostedAmount(uint256 commitmentId, uint32 periodIndex) view returns (uint256)",
  "event CommitmentBoosted(uint256 indexed commitmentId, uint32 indexed periodIndex, address indexed creator, uint256 amount, uint256 newStakeAmount)",
]);

/**
 * Finishing cashback (cut 17 Dec 2026): 5% of the pot, +0.5% per boosted day
 * kept, at most 8%, and never more than CASHBACK_CAP_G per card. Cards started
 * before BOOST_RULES_FROM keep the old 10–17%, uncapped, as promised when they joined.
 */
export const BOOST = {
  live: process.env.NEXT_PUBLIC_DAILY_BOOST === "1",
  basePct: 5,
  stepPct: 0.5,
  maxPct: 8,
} as const;
export const BOOST_OLD = { basePct: 10, stepPct: 1, maxPct: 17 } as const;
export const BOOST_RULES_FROM = "2026-12-17T09:30:00Z";
export const CASHBACK_CAP_G = 1_000;

/** Whether a card started at `startedAt` is on the old (10–17%, uncapped) cashback. Unknown start → new rules. */
export function onOldCashback(startedAt: string | null | undefined): boolean {
  if (!startedAt) return false;
  const t = Date.parse(startedAt);
  return Number.isFinite(t) && t < Date.parse(BOOST_RULES_FROM);
}

/** Smallest top-up the app will send. The contract still accepts 1 wei; this is the product floor. */
export const MIN_TOP_UP_G = 100;

/** The most of one day's boost that earns cashback: today's free claim or half the card's starting stake, whichever is bigger. */
export function dailyBoostCap(startStake: number, todaysClaim: number | null | undefined): number {
  return Math.max(Math.floor(startStake / 2), Math.floor(todaysClaim ?? 0));
}

export type BoostDay = { slot: number; amount: number };

export type BoostSummary = {
  /** Starting stake + every day's boost (what comes back on finishing). */
  pot: number;
  /** Starting stake + each day's boost up to the cap (what cashback is paid on). */
  countedPot: number;
  /** Days boosted whose photo was kept. */
  boostedKeptDays: number;
  /** Cashback % on the counted pot. */
  pct: number;
  cashback: number;
  /** Every day of the card boosted and kept so far — the top % once the card is done. */
  perfect: boolean;
};

/** Pure: what a card's boosts are worth so far. `keptSlots` = days whose photo was kept. */
export function boostSummary(input: {
  startStake: number;
  boosts: BoostDay[];
  keptSlots: Iterable<number>;
  days: number;
  /** When the card started: cards from before BOOST_RULES_FROM keep the old rules. */
  startedAt?: string | null;
}): BoostSummary {
  const kept = new Set(input.keptSlots);
  const bySlot = new Map<number, number>();
  for (const b of input.boosts) bySlot.set(b.slot, (bySlot.get(b.slot) ?? 0) + b.amount);
  let pot = input.startStake;
  let countedPot = input.startStake;
  let boostedKeptDays = 0;
  for (const [slot, amount] of bySlot) {
    pot += amount;
    countedPot += amount;
    if (kept.has(slot) && amount > 0) boostedKeptDays++;
  }
  const old = onOldCashback(input.startedAt);
  const rules = old ? BOOST_OLD : BOOST;
  const pct = Math.min(rules.maxPct, rules.basePct + rules.stepPct * boostedKeptDays);
  const raw = Math.floor((countedPot * pct) / 100);
  return {
    pot,
    countedPot,
    boostedKeptDays,
    pct,
    cashback: old ? raw : Math.min(CASHBACK_CAP_G, raw),
    perfect: input.days > 0 && boostedKeptDays >= input.days,
  };
}
