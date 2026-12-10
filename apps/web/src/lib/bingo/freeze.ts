import { keccak256, toHex } from "viem";

/**
 * What a streak freeze costs, paid into the reward pot on-chain (RewardVault.purchase).
 * It rises the further into the card you are (10 Dec 2026): 500 G$ on day 2, +250 G$ each
 * day after — a later day has more to lose, so saving it is worth more.
 * Day is 1-based (day 1 can't be frozen).
 */
export const STREAK_FREEZE_BASE_G = 500;
export const STREAK_FREEZE_STEP_G = 250;
export const freezePrice = (day: number) => STREAK_FREEZE_BASE_G + STREAK_FREEZE_STEP_G * Math.max(0, day - 2);

/** The payment's `ref`: ties it to one card's one day, so a payment can't be reused. */
export const freezeRef = (onChainId: number, slot: number) => keccak256(toHex(`streak-freeze:${onChainId}:${slot}`));
