import { keccak256, toHex } from "viem";

/**
 * Streak freeze (11 Dec 2026): keep a day you can't post. Paid on-chain into the
 * Delulu pot (RewardVault.purchase), as a share of the card's stake (top-ups
 * included): 2% for the 1st freeze, 5% for the 2nd, 10% for the 3rd, never less
 * than 500 G$. Up to 3 freezes on a 7-day card, 1 on a 3-day card. Never day 1,
 * and a frozen day earns no cashback.
 */
export const FREEZE_PERCENTS = [2, 5, 10] as const;
export const FREEZE_MIN_G = 500;
export const maxFreezes = (durationDays: number) => (durationDays >= 7 ? 3 : 1);

/** Price of the nth freeze (1-based) on a card with this stake (G$, top-ups included). */
export function freezePrice(stakeG: number, nth: number): number {
  const pct = FREEZE_PERCENTS[Math.min(Math.max(nth, 1), FREEZE_PERCENTS.length) - 1];
  return Math.max(FREEZE_MIN_G, Math.ceil((Math.max(0, stakeG) * pct) / 100));
}

/** Before this rule, freezes were 500 G$ + 250 a day after day 2 (10–11 Dec), and a flat 500 before. */
export const FREEZE_PERCENT_RULE_AT = Date.parse("2026-12-11T09:30:00Z");
export const legacyFreezePrice = (day: number) => 500 + 250 * Math.max(0, day - 2);
export const FREEZE_PRICE_RISE_AT = Date.parse("2026-12-10T10:35:00Z");

/** The payment's `ref`: ties it to one card's one day, so a payment can't be reused. */
export const freezeRef = (onChainId: number, slot: number) => keccak256(toHex(`streak-freeze:${onChainId}:${slot}`));
