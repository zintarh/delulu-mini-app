import { NextRequest } from "next/server";
import { errorResponse, jsonResponse } from "@/lib/api";
import { isCronAuthorized } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";

/**
 * Monday check — sends nothing. From 5 Dec 2026 the weekly pool is paid by hand
 * (see scripts/pay-pot-early.ts, which records rows as active-pot:<week>:<wallet>
 * so a week is never paid twice). Kept so the schedule doesn't 404.
 */
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) return errorResponse("Unauthorized", 401);
  return jsonResponse({ ok: true, skipped: "The weekly pool is paid by hand." });
}
