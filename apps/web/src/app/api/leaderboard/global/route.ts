import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { fetchBoardScoresFromGraph, fetchGlobalAppPointsFromGraph, fetchSeasonPointsFromGraph } from "@/lib/community/campaign-subgraph";
import { SEASON_2_POINTS_START_MS, isSeason2PointsLive } from "@/lib/season/rules";
import { FIRST_WEEK_BOARD_STAKE, boardWindow, type BoardWindow } from "@/lib/leaderboard/windows";
import { FIRST_WEEK_SLUG } from "@/lib/bingo/first-week";
import { enrichLeaderboardWithUsernames } from "@/lib/community/enrich-leaderboard-usernames";
import { fetchLiveStreaks } from "@/lib/rewards/live-streaks";

export const dynamic = "force-dynamic";

const PAGE_SIZE = 10;

/**
 * GET /api/leaderboard/global
 * ?window=week|fortnight|month: Season points (stake-based) this week / this 2-week round / this month —
 * the boards the app shows. ?season=2: since Season 2 began. ?season=1: all-time.
 */
export async function GET(request: NextRequest) {
  const page = Math.max(0, Number(request.nextUrl.searchParams.get("page") ?? "0") || 0);
  const address = request.nextUrl.searchParams.get("address")?.trim().toLowerCase() || null;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });

  const seasonParam = request.nextUrl.searchParams.get("season");
  const windowParam = request.nextUrl.searchParams.get("window");
  const win: BoardWindow | null = windowParam === "week" || windowParam === "fortnight" || windowParam === "month" ? windowParam : null;
  const range = win ? boardWindow(win) : null;
  const season = seasonParam === "1" ? 1 : seasonParam === "2" || isSeason2PointsLive() ? 2 : 1;
  // New players: First Week cards score like a 10k stake, so a kept week can rank.
  const firstWeekOverride = new Map<string, number>();
  if (range) {
    const { data: fw } = await admin.from("bingo_campaigns").select("id").eq("slug", FIRST_WEEK_SLUG).maybeSingle();
    if (fw) {
      const { data: cards } = await admin.from("bingo_attempts").select("forfeit_commitment_id").eq("campaign_id", fw.id).not("forfeit_commitment_id", "is", null);
      for (const c of cards ?? []) firstWeekOverride.set(String(c.forfeit_commitment_id), FIRST_WEEK_BOARD_STAKE);
    }
  }
  // Top-ups raise the stake behind every kept day from their day on (higher stake, higher you climb).
  const topUps = new Map<string, { slot: number; amount: number }[]>();
  if (range) {
    const { data: boosts, error: boostError } = await admin.from("bingo_boosts").select("commitment_id, slot_index, amount").limit(50_000);
    if (boostError) console.error("[leaderboard] top-ups unavailable", boostError.message);
    for (const b of boosts ?? []) {
      const id = String(b.commitment_id);
      const list = topUps.get(id) ?? [];
      list.push({ slot: Number(b.slot_index), amount: Number(b.amount) });
      topUps.set(id, list);
    }
  }
  const rows = range
    ? await fetchBoardScoresFromGraph(Math.floor(range.startMs / 1000), firstWeekOverride, topUps)
    : season === 2
      ? await fetchSeasonPointsFromGraph(Math.floor(SEASON_2_POINTS_START_MS / 1000))
      : await fetchGlobalAppPointsFromGraph();
  const enriched = await enrichLeaderboardWithUsernames(admin, rows);

  const totalCount = enriched.length;
  const from = page * PAGE_SIZE;
  const pageRows = enriched.slice(from, from + PAGE_SIZE).map((row, idx) => ({
    rank: from + idx + 1,
    wallet_address: row.wallet_address,
    points_total: row.points_total,
    username: row.username,
    delulu_points: row.delulu_points,
    campaign_points: row.campaign_points,
    days_kept: row.days_kept ?? null,
    top_stake: row.top_stake ?? null,
  }));
  const streaks = await fetchLiveStreaks(admin, pageRows.map((r) => r.wallet_address));
  const pageWithStreaks = pageRows.map((r) => ({ ...r, streak: streaks[r.wallet_address.toLowerCase()] ?? 0 }));

  let myEntry: {
    rank: number;
    points_total: number;
    username: string | null;
  } | null = null;
  if (address) {
    const idx = enriched.findIndex((row) => row.wallet_address.toLowerCase() === address);
    if (idx !== -1) {
      myEntry = {
        rank: idx + 1,
        points_total: enriched[idx].points_total,
        username: enriched[idx].username,
      };
    }
  }

  // ?near=N: the players right around this wallet (N above and below), for the side column.
  const nearN = Math.min(5, Math.max(0, Number(request.nextUrl.searchParams.get("near") ?? "0") || 0));
  let near: { rank: number; wallet_address: string; username: string | null; points_total: number }[] | null = null;
  if (address && nearN > 0) {
    const idx = enriched.findIndex((row) => row.wallet_address.toLowerCase() === address);
    if (idx !== -1) {
      const lo = Math.max(0, idx - nearN);
      near = enriched.slice(lo, idx + nearN + 1).map((row, i) => ({
        rank: lo + i + 1,
        wallet_address: row.wallet_address,
        username: row.username,
        points_total: row.points_total,
      }));
    }
  }

  return NextResponse.json({
    near,
    season,
    seasonStartsAt: SEASON_2_POINTS_START_MS,
    window: win,
    startsAt: range?.startMs ?? null,
    endsAt: range?.endMs ?? null,
    leaderboard: pageWithStreaks,
    hasMore: from + PAGE_SIZE < totalCount,
    totalCount,
    myEntry,
  });
}
