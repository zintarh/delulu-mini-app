export const dynamic = "force-dynamic";
export const maxDuration = 120;

import { NextRequest } from "next/server";
import { errorResponse, jsonResponse } from "@/lib/api";
import { isCronAuthorized } from "@/lib/cron-auth";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { reconcilePayouts } from "@/lib/rewards/ledger";
import { expireMoveLocks } from "@/lib/rewards/move-gate";
import { sweepMissedRewards } from "@/lib/rewards/engine";
import { retryLegacyFailedProofRewards } from "@/lib/proof-reward/grant";
import { reconcileSupports } from "@/lib/support/service";
import { reconcileFaucetClaims } from "@/lib/faucet/service";
import { collectCommunityPoolRevenue } from "@/lib/celo/pot-sweep";
import { checkWalletAlerts } from "@/lib/alerts/wallet-alerts";

/**
 * Rewards Engine upkeep. Hit every 15 minutes by GitHub Actions
 * (.github/workflows/rewards-payouts.yml) and every 10 minutes by Vercel cron
 * (GitHub runs its schedule only a few times a day).
 *
 *  0. pot:       players' missed stakes → the Delulu treasury (revenue; never paid out as rewards)
 *  1. sweep:     reserves weekly/completion rewards a crashed request missed
 *  2. reconcile: settles submitted txs from their receipts, resends failed
 *                or stuck rewards within the vault pool's balance
 *  3. legacy:    drains old 10 G$ per-proof rewards that had failed
 *  4. gas:       settles sponsored-gas drips a request didn't finish
 *  5. alerts:    emails ALERT_EMAIL when a wallet or the vault pool runs low
 *
 * Each step is independent and idempotent — one failing doesn't hide the others.
 */
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) return errorResponse("Unauthorized", 401);
  const admin = getSupabaseAdmin();
  if (!admin) return errorResponse("Missing Supabase credentials.", 500);

  const step = async <T,>(name: string, fn: () => Promise<T>): Promise<T | { error: string }> => {
    try {
      return await fn();
    } catch (e: any) {
      console.error(`[cron/rewards-payouts] ${name} failed`, e);
      return { error: e?.message ?? `${name} failed` };
    }
  };

  const pot = await step("pot", () => collectCommunityPoolRevenue());
  // Cashback still held from an earlier day (no move that day) stays in the pot.
  const moveLocks = await step("moveLocks", () => expireMoveLocks(admin));
  const sweep = await step("sweep", () => sweepMissedRewards(admin, { deadlineMs: 20_000 }));
  const reconcile = await step("reconcile", () => reconcilePayouts(admin, { deadlineMs: 60_000 }));
  const legacy = await step("legacy", () => retryLegacyFailedProofRewards(admin, 5));
  const gas = await step("gas", () => reconcileFaucetClaims(admin, { limit: 100 }));
  // Delulu Support: settle submitted transfers, recover lost hashes, expire leftovers.
  const support = await step("support", () => reconcileSupports(admin, { deadlineMs: 25_000 }));

  // Last, so it sees what's still stuck after this run's retries.
  const alerts = await step("alerts", () => checkWalletAlerts(admin));

  return jsonResponse({ ok: true, pot, moveLocks, sweep, reconcile, legacy, gas, support, alerts });
}
