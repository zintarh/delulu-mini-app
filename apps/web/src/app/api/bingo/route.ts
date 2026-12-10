import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { buildBingoView, liveBingoCampaigns } from "@/lib/bingo/read";
import { viewerWallet } from "@/lib/bingo/viewer";
import { getAuthenticatedWallet } from "@/lib/auth/wallet-session";
import type { BingoCampaignRow } from "@/lib/bingo/types";

export const dynamic = "force-dynamic";

/** Live Bingos with their current (or next) cycle and the viewer's card. */
export async function GET(request: NextRequest) {
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const viewer = viewerWallet(request);
  const session = getAuthenticatedWallet(request);

  const { data, error } = await liveBingoCampaigns(admin);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  const rows = (data ?? []) as BingoCampaignRow[];
  // Cards this player already played: once they're not playing one (no card on it now, or one that
  // ended over a day ago), it leaves their lists so new cards come first. The card's own page still opens.
  const played = new Set<string>();
  if (viewer && rows.length) {
    const { data: mine } = await admin.from("bingo_attempts").select("campaign_id").eq("wallet", viewer.toLowerCase()).in("campaign_id", rows.map((c) => c.id));
    for (const r of mine ?? []) played.add(String(r.campaign_id));
  }
  const views = (await Promise.all(rows.map((c) => buildBingoView(admin, c, viewer, session)))).filter(
    // Only what's running or announced (starts within a day) — next week's Bingo waits its turn.
    (v) => v && v.visible && !(played.has(v.id) && !v.me),
  );
  return NextResponse.json({ bingos: views });
}
