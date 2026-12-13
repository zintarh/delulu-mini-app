import { NextRequest } from "next/server";
import { errorResponse, jsonResponse } from "@/lib/api";
import { isCronAuthorized } from "@/lib/cron-auth";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { announceWeekTwo, runWeekTwo } from "@/lib/retention/week-two-server";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Hourly: tell last week's new players their bonus week started (Tuesday), credit steps earned. */
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) return errorResponse("Unauthorized", 401);
  const admin = getSupabaseAdmin();
  if (!admin) return errorResponse("DB unavailable", 500);
  const announced = await announceWeekTwo(admin);
  const run = await runWeekTwo(admin);
  return jsonResponse({ ok: true, announced, ...run });
}
