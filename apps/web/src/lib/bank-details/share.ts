import { timingSafeEqual } from "node:crypto";
import type { getSupabaseAdmin } from "@/lib/push/supabase";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/**
 * The secret behind /bank-details/share/<token>. Kept in app_settings
 * (key bank_details_share, value { token }), never in code, so the repo can't
 * leak it. Change or delete the row to turn the old link off.
 */
export const SHARE_KEY = "bank_details_share";

export async function isShareToken(admin: Admin, token: string): Promise<boolean> {
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return false;
  const { data } = await admin.from("app_settings").select("value").eq("key", SHARE_KEY).maybeSingle();
  const stored = (data?.value as { token?: unknown } | null)?.token;
  if (typeof stored !== "string" || stored.length !== token.length) return false;
  return timingSafeEqual(Buffer.from(stored), Buffer.from(token));
}
