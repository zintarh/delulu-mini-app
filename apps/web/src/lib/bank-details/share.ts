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

/** Paid marks for the private list: app_settings bank_details_paid = { paid: { [entryId]: iso } }. */
export const PAID_KEY = "bank_details_paid";

export async function readPaid(admin: Admin): Promise<Record<string, string>> {
  const { data } = await admin.from("app_settings").select("value").eq("key", PAID_KEY).maybeSingle();
  const paid = (data?.value as { paid?: unknown } | null)?.paid;
  return paid && typeof paid === "object" ? (paid as Record<string, string>) : {};
}

/** Mark one entry paid (or not). Read-modify-write: fine for one person ticking a list. */
export async function setPaid(admin: Admin, id: string, paid: boolean): Promise<Record<string, string>> {
  const current = await readPaid(admin);
  if (paid) current[id] = new Date().toISOString();
  else delete current[id];
  const { error } = await admin
    .from("app_settings")
    .upsert({ key: PAID_KEY, value: { paid: current }, updated_at: new Date().toISOString(), updated_by: "bank-share-link" }, { onConflict: "key" });
  if (error) throw new Error(error.message);
  return current;
}
