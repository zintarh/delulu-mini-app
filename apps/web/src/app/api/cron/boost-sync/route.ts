export const dynamic = "force-dynamic";
export const maxDuration = 120;

import { NextRequest } from "next/server";
import { errorResponse, jsonResponse } from "@/lib/api";
import { isCronAuthorized } from "@/lib/cron-auth";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { reconcileBoosts } from "@/lib/bingo/boost-reconcile";

/**
 * Hourly: save any card top-up the contract accepted but the app missed
 * (app closed or offline right after the transaction). Looks back ~3 hours
 * of Celo blocks, so a missed hour is still covered by the next run.
 */
export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) return errorResponse("Unauthorized", 401);
  const admin = getSupabaseAdmin();
  if (!admin) return errorResponse("DB unavailable", 500);
  try {
    const { rows, ...summary } = await reconcileBoosts(admin, { lookbackBlocks: 10_800n });
    if (summary.saved) console.log("[cron/boost-sync] saved missed top-ups", rows.map((r) => `${r.wallet} card ${r.commitment_id} ${r.amount} G$ ${r.tx_hash}`));
    return jsonResponse(summary);
  } catch (e) {
    console.error("[cron/boost-sync]", e);
    return errorResponse(e instanceof Error ? e.message : "boost sync failed", 500);
  }
}
