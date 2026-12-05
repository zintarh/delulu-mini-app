/** Weekly Active Pot settings and tickets — client-safe (lib/pool/active-pot.ts is server-only). */
export const ACTIVE_POT = {
  weeklyG: 1_000_000,
  /** How the weekly pool is said in dollars on the card people share. */
  weeklyUsd: 100,
  /** "New" = joined within this many days of the week's end (same 7 days as NEWCOMER_WINDOW_DAYS). */
  newcomerDays: 7,
  /** New players' tickets just for being active all 7 days, whatever their stake. */
  newcomerTickets: 5,
  stakeCap: 100_000,
  /** What one ticket pays (G$). A week pays tickets × this, so a quiet week leaves the rest saved in the vault. */
  ticketValueG: 1_000,
  /** Nobody takes more than this in one week: ~$5 at ~$0.0001 a G$ (5% of the pot). Also a hard ceiling in lib/rewards/ledger.ts. */
  maxShareG: 50_000,
  /** A week never pays out more than this share of the pot; the rest is always saved. */
  maxPayoutShare: 0.6,
  /** Fewest days kept in a week that still earn something. */
  minDays: 3,
  /** First week the pot pays (Monday, Lagos). Weeks before it were never announced. */
  firstWeek: "2026-11-30",
} as const;

/**
 * Streak bonus: weeks in a row kept 7/7 on a staked card (this week included).
 * 1 week ×1 · 2 weeks ×1.25 · 3 weeks ×1.5 · 4+ weeks ×2.
 */
export const STREAK_MULTIPLIERS: readonly number[] = [1, 1, 1.25, 1.5, 2];

/**
 * Consistency: share of the tickets a week pays by days kept (Mon–Sun).
 * 7 days pays in full; 3–6 days still earn a little, as motivation.
 */
export const DAYS_FACTOR: Readonly<Record<number, number>> = { 3: 0.15, 4: 0.25, 5: 0.35, 6: 0.5, 7: 1 };
export function daysFactor(daysKept: number): number {
  return DAYS_FACTOR[Math.min(7, Math.floor(daysKept))] ?? 0;
}
export function streakMultiplier(weeksInARow: number): number {
  const w = Math.max(1, Math.floor(weeksInARow || 1));
  return STREAK_MULTIPLIERS[Math.min(w, STREAK_MULTIPLIERS.length - 1)];
}

/**
 * Returning players: [minimum stake, tickets] — the biggest row the stake reaches.
 * Below 1,000 a returning player isn't in the pot: after their first 7 days,
 * the pot rewards staking higher (25 Nov 2026).
 */
export const TICKETS: readonly (readonly [number, number])[] = [
  [1_000, 5],
  [2_500, 10],
  [5_000, 15],
  [20_000, 25],
  [100_000, 40],
];

function stakeTickets(stake: number): number {
  let t = 0;
  for (const [min, n] of TICKETS) if (stake >= min) t = n;
  return t;
}

/**
 * Tickets for a week kept 7/7 on a staked card. New players (first 7 days):
 * at least ACTIVE_POT.newcomerTickets for being active, more if their stake
 * earns more. Returning players: by stake, 0 below 1,000.
 */
export function ticketsFor(stake: number, newcomer: boolean): number {
  if (!(stake > 0)) return 0;
  return newcomer ? Math.max(ACTIVE_POT.newcomerTickets, stakeTickets(stake)) : stakeTickets(stake);
}
