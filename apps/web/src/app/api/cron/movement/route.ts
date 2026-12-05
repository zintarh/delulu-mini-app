import { NextRequest } from "next/server";
import { errorResponse, jsonResponse } from "@/lib/api";
import { isCronAuthorized } from "@/lib/cron-auth";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { syncMovement } from "@/lib/movement/sync";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Keep the G$ Movement Week boards caught up with Celo. */
export async function GET(req: NextRequest) {
  if (!isCronAuthorized(req)) return errorResponse("Unauthorized", 401);
  const admin = getSupabaseAdmin();
  if (!admin) return errorResponse("Missing Supabase credentials.", 500);
  try {
    const sync = await syncMovement(admin, { maxChunks: 30 });
    return jsonResponse({ ok: true, ...sync });
  } catch (e) {
    return errorResponse(e instanceof Error ? e.message : "Movement sync failed", 500);
  }
}
