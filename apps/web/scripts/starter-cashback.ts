/**
 * Starter cards pay 50 G$ a photo (5 Dec 2026), down from the global 100.
 * Publishes a new version of each start-* Bingo with rewardPerSquare set;
 * cards already running keep the version (and the 100 G$) they started on.
 * Dry run by default; --apply to write.
 *   npx tsx scripts/starter-cashback.ts [--apply] [--amount 50]
 */
import { config } from "dotenv";
import { createClient } from "@supabase/supabase-js";
config({ path: process.cwd() + "/.env.local" });

const flag = (n: string) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : undefined; };
const PER_PHOTO = Number(flag("--amount") ?? 50);
const APPLY = process.argv.includes("--apply");
const SLUGS = ["start-workout", "start-reading", "start-hydrate", "start-prayer"];

(async () => {
  if (!(PER_PHOTO > 0 && PER_PHOTO <= 100)) throw new Error(`--amount must be 1–100, got ${PER_PHOTO}`);
  const a = createClient(process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
  for (const slug of SLUGS) {
    const { data: camp } = await a.from("bingo_campaigns").select("id, current_version_id, status").eq("slug", slug).maybeSingle();
    if (!camp?.current_version_id) { console.log(slug, "— not found, skipped"); continue; }
    const { data: cur } = await a.from("bingo_versions").select("*").eq("id", camp.current_version_id).single();
    const { data: all } = await a.from("bingo_versions").select("version").eq("campaign_id", camp.id);
    const nextVersion = Math.max(...(all ?? []).map((v) => Number(v.version))) + 1;
    const tiers = (cur!.tiers as Record<string, unknown>[]).map((t) => ({ ...t, rewardPerSquare: PER_PHOTO }));
    const { count } = await a.from("bingo_attempts").select("id", { count: "exact", head: true }).eq("campaign_id", camp.id).eq("status", "active");
    console.log(`${slug} (${camp.status}) v${cur!.version} → v${nextVersion}:`, JSON.stringify(cur!.tiers), "→", JSON.stringify(tiers), `· ${count} running keep old terms`);
    if (!APPLY) continue;
    const { id: _id, created_at: _c, version: _v, ...rest } = cur as Record<string, unknown>;
    const { data: ver, error } = await a.from("bingo_versions").insert({ ...rest, version: nextVersion, tiers, created_by: "starter-cashback" }).select("id").single();
    if (error) throw error;
    const { error: e2 } = await a.from("bingo_campaigns").update({ current_version_id: ver!.id }).eq("id", camp.id);
    if (e2) throw e2;
    console.log("  published", ver!.id);
  }
  if (!APPLY) console.log("Dry run — pass --apply to write.");
})();
