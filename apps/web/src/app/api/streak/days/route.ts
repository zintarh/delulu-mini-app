import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";

export const dynamic = "force-dynamic";

/**
 * Lagos days (YYYY-MM-DD) on which this wallet had an accepted proof — any
 * goal, Bingo card or not. The streak reads this, not the goals feed (which
 * hides goals that belong to a Bingo card, so their proofs never counted).
 */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address")?.trim().toLowerCase() ?? "";
  if (!/^0x[0-9a-f]{40}$/.test(address)) return NextResponse.json({ error: "address required" }, { status: 400 });
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const since = new Date(Date.now() - 120 * 86_400_000).toISOString();
  const { data, error } = await admin
    .from("proof_image_fingerprints")
    .select("created_at")
    .ilike("wallet", address)
    .eq("status", "accepted")
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(2000);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const days = [...new Set((data ?? []).map((r) => new Date(Date.parse(String(r.created_at)) + 3_600_000).toISOString().slice(0, 10)))];
  return NextResponse.json({ days }, { headers: { "Cache-Control": "private, max-age=30" } });
}
