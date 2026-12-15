import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { fetchBoardScoresFromGraph } from "@/lib/community/campaign-subgraph";
import { FIRST_WEEK_BOARD_STAKE } from "@/lib/leaderboard/windows";
import { FIRST_WEEK_SLUG } from "@/lib/bingo/first-week";
import { fetchLiveStreaks } from "@/lib/rewards/live-streaks";
import { MOVEMENT } from "@/lib/movement/config";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/**
 * G$ Movement round 2 board (from 14 Dec 2026): ranked by points from every
 * kept day since the round began — the season score (stake ÷ 10 per kept day,
 * top-ups raise the stake from their day on, more days kept boost it) — with
 * the G$ topped up this round and the photo-streak flame beside it. No cheers.
 */
export type PointsRow = {
  wallet: string;
  rank: number;
  username: string | null;
  points: number;
  topUpG: number;
  daysKept: number;
  flame: number;
};

export type PointsBoard = { rows: PointsRow[]; total: number; me: PointsRow | null };

let cache: { at: number; key: number; ranked: Omit<PointsRow, "flame">[] } | null = null;
const CACHE_MS = 60_000;

async function ranked(admin: Admin): Promise<Omit<PointsRow, "flame">[]> {
  if (cache && cache.key === MOVEMENT.startMs && Date.now() - cache.at < CACHE_MS) return cache.ranked;
  const startIso = new Date(MOVEMENT.startMs).toISOString();
  const endIso = new Date(MOVEMENT.endMs).toISOString();

  // Same inputs as the season board (api/leaderboard/global): First Week scores like 10k, top-ups raise the stake.
  const override = new Map<string, number>();
  const { data: fw } = await admin.from("bingo_campaigns").select("id").eq("slug", FIRST_WEEK_SLUG).maybeSingle();
  if (fw) {
    const { data: cards } = await admin.from("bingo_attempts").select("forfeit_commitment_id").eq("campaign_id", fw.id).not("forfeit_commitment_id", "is", null);
    for (const c of cards ?? []) override.set(String(c.forfeit_commitment_id), FIRST_WEEK_BOARD_STAKE);
  }
  const topUps = new Map<string, { slot: number; amount: number }[]>();
  const { data: boosts } = await admin.from("bingo_boosts").select("commitment_id, slot_index, amount").limit(50_000);
  for (const b of boosts ?? []) {
    const id = String(b.commitment_id);
    const list = topUps.get(id) ?? [];
    list.push({ slot: Number(b.slot_index), amount: Number(b.amount) });
    topUps.set(id, list);
  }

  // G$ topped up this round, per wallet.
  const toppedUp = new Map<string, number>();
  for (let from = 0; ; from += 1000) {
    const { data } = await admin.from("bingo_boosts").select("wallet, amount").gte("created_at", startIso).lt("created_at", endIso).range(from, from + 999);
    for (const r of data ?? []) {
      const w = String(r.wallet).toLowerCase();
      toppedUp.set(w, (toppedUp.get(w) ?? 0) + Number(r.amount));
    }
    if (!data || data.length < 1000) break;
  }

  const scores = await fetchBoardScoresFromGraph(Math.floor(MOVEMENT.startMs / 1000), override, topUps);
  const byWallet = new Map<string, { points: number; daysKept: number; username: string | null }>();
  for (const s of scores) byWallet.set(s.wallet_address.toLowerCase(), { points: Math.round(s.points_total), daysKept: s.days_kept ?? 0, username: s.username });
  for (const w of toppedUp.keys()) if (!byWallet.has(w)) byWallet.set(w, { points: 0, daysKept: 0, username: null });

  const wallets = [...byWallet.keys()];
  const names = new Map<string, string | null>();
  for (let i = 0; i < wallets.length; i += 200) {
    const { data } = await admin.from("profiles").select("address, username").in("address", wallets.slice(i, i + 200));
    for (const p of data ?? []) names.set(String(p.address).toLowerCase(), p.username ? String(p.username) : null);
  }

  const out = wallets
    .map((w) => ({ wallet: w, rank: 0, username: names.get(w) ?? byWallet.get(w)!.username, points: byWallet.get(w)!.points, topUpG: toppedUp.get(w) ?? 0, daysKept: byWallet.get(w)!.daysKept }))
    .filter((r) => r.points > 0 || r.topUpG > 0)
    .sort((a, b) => b.points - a.points || b.topUpG - a.topUpG || a.wallet.localeCompare(b.wallet));
  out.forEach((r, i) => (r.rank = i + 1));
  cache = { at: Date.now(), key: MOVEMENT.startMs, ranked: out };
  return out;
}

export async function pointsBoard(admin: Admin, wallet: string | null, limit = 50): Promise<PointsBoard> {
  const all = await ranked(admin);
  const me = wallet ? all.find((r) => r.wallet === wallet.toLowerCase()) ?? null : null;
  const top = all.slice(0, limit);
  const flames = await fetchLiveStreaks(admin, [...top.map((r) => r.wallet), ...(me ? [me.wallet] : [])]);
  const withFlame = (r: Omit<PointsRow, "flame">): PointsRow => ({ ...r, flame: flames[r.wallet] ?? 0 });
  return { rows: top.map(withFlame), total: all.length, me: me ? withFlame(me) : null };
}
