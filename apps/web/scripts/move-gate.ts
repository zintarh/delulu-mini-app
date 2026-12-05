/**
 * Turn the cashback move gate on or off (lib/rewards/move-gate.ts).
 *   npx tsx scripts/move-gate.ts            # show
 *   npx tsx scripts/move-gate.ts on|off
 * Takes effect within ~15 s on every server.
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
config({ path: process.cwd() + "/.env.local" });
(async () => {
  const a = createClient(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  const arg = process.argv[2];
  if (arg === "on" || arg === "off") {
    const { error } = await a.from("app_settings").upsert({ key: "cashback_move_gate", value: { enabled: arg === "on" }, updated_at: new Date().toISOString(), updated_by: "scripts/move-gate" }, { onConflict: "key" });
    if (error) throw error;
  }
  const { data } = await a.from("app_settings").select("value, updated_at").eq("key", "cashback_move_gate").maybeSingle();
  console.log("cashback move gate:", (data?.value as { enabled?: boolean } | null)?.enabled === false ? "OFF" : "ON", data ? `(set ${data.updated_at})` : "(default)");
})();
