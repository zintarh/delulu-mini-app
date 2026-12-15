import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { fetchBoardScoresFromGraph } from "@/lib/community/campaign-subgraph";
import { FIRST_WEEK_BOARD_STAKE } from "@/lib/leaderboard/windows";
import { FIRST_WEEK_SLUG } from "@/lib/bingo/first-week";
import { MOVEMENT, lagosDayKey } from "@/lib/movement/config";
import { roundDaysSoFar, roundFlame, scoreAll, type ScoreParts } from "@/lib/movement/round-score";
import { nextSnapshot, rankMove, type RankSnapshot } from "@/lib/movement/rank-moves";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/**
 * G$ Movement round 2 board (from 14 Dec 2026), ranked by a score out of 100
 * (lib/movement/round-score.ts): top-ups this round 50%, points 25% (the season
 * score from kept days this round: stake ÷ 10 per kept day, top-ups raise the
 * stake, more days kept boost it), flame 25% (days in a row this round only,
 * photo or freeze). No cheers.
 */
export type PointsRow = {
  wallet: string;
  rank: number;
  username: string | null;
  points: number;
  topUpG: number;
  daysKept: number;
  flame: number;
  score: ScoreParts;
  /** Places moved since the Lagos day began: + up (green), − down (red), 0 same, null new today. */
  move: number | null;
};

export type PointsBoard = { rows: PointsRow[]; total: number; me: PointsRow | null; daysSoFar: number; weights: typeof MOVEMENT.weights };

let cache: { at: number; key: number; ranked: PointsRow[]; daysSoFar: number } | null = null;
const CACHE_MS = 60_000;

/** Lagos days each wallet kept this round: accepted photos and frozen days. */
async function roundDays(admin: Admin, startIso: string, endIso: string): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  const add = (w: string, iso: string) => {
    const k = String(w).toLowerCase();
    if (!out.has(k)) out.set(k, new Set());
    out.get(k)!.add(lagosDayKey(Date.parse(iso)));
  };
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("proof_image_fingerprints")
      .select("wallet, created_at")
      .eq("status", "accepted")
      .gte("created_at", startIso)
      .lt("created_at", endIso)
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`[movement] photos: ${error.message}`);
    for (const r of data ?? []) add(String(r.wallet), String(r.created_at));
    if (!data || data.length < 1000) break;
  }
  const { data: frozen } = await admin
    .from("bingo_squares")
    .select("filled_at, bingo_attempts!inner(wallet)")
    .like("proof_url", "freeze:%")
    .gte("filled_at", startIso)
    .lt("filled_at", endIso)
    .limit(2000);
  for (const r of frozen ?? []) {
    const w = (r as unknown as { bingo_attempts: { wallet: string } }).bingo_attempts?.wallet;
    if (w && r.filled_at) add(w, String(r.filled_at));
  }
  return out;
}

const SNAPSHOT_KEY = "movement_rank_snapshot";

/** Sets each row's move against the ranks the day began with, and keeps the snapshot current. Never fails the board. */
async function applyMoves(admin: Admin, rows: PointsRow[], nowMs: number): Promise<void> {
  try {
    const ranks: Record<string, number> = {};
    for (const r of rows) ranks[r.wallet] = r.rank;
    const { data } = await admin.from("app_settings").select("value").eq("key", SNAPSHOT_KEY).maybeSingle();
    const prev = (data?.value as RankSnapshot | undefined) ?? null;
    const { snap, changed } = nextSnapshot(prev, MOVEMENT.startMs, lagosDayKey(nowMs), ranks);
    for (const r of rows) r.move = rankMove(snap.base, r.wallet, r.rank);
    if (changed) {
      await admin
        .from("app_settings")
        .upsert({ key: SNAPSHOT_KEY, value: snap, updated_at: new Date(nowMs).toISOString(), updated_by: "movement-board" }, { onConflict: "key" });
    }
  } catch (e) {
    console.error("[movement] rank moves", e instanceof Error ? e.message : e);
  }
}

async function ranked(admin: Admin): Promise<{ rows: PointsRow[]; daysSoFar: number }> {
  if (cache && cache.key === MOVEMENT.startMs && Date.now() - cache.at < CACHE_MS) return { rows: cache.ranked, daysSoFar: cache.daysSoFar };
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

  const [scores, kept] = await Promise.all([fetchBoardScoresFromGraph(Math.floor(MOVEMENT.startMs / 1000), override, topUps), roundDays(admin, startIso, endIso)]);
  const byWallet = new Map<string, { points: number; daysKept: number; username: string | null }>();
  for (const s of scores) byWallet.set(s.wallet_address.toLowerCase(), { points: Math.round(s.points_total), daysKept: s.days_kept ?? 0, username: s.username });
  for (const w of [...toppedUp.keys(), ...kept.keys()]) if (!byWallet.has(w)) byWallet.set(w, { points: 0, daysKept: 0, username: null });

  const wallets = [...byWallet.keys()];
  const names = new Map<string, string | null>();
  for (let i = 0; i < wallets.length; i += 200) {
    const { data } = await admin.from("profiles").select("address, username").in("address", wallets.slice(i, i + 200));
    for (const p of data ?? []) names.set(String(p.address).toLowerCase(), p.username ? String(p.username) : null);
  }

  const now = Date.now();
  const daysSoFar = roundDaysSoFar(now);
  const base = wallets
    .map((w) => ({
      wallet: w,
      rank: 0,
      username: names.get(w) ?? byWallet.get(w)!.username,
      points: byWallet.get(w)!.points,
      topUpG: toppedUp.get(w) ?? 0,
      daysKept: byWallet.get(w)!.daysKept,
      flame: roundFlame(kept.get(w) ?? new Set(), now),
    }))
    .map((r) => ({ ...r, move: null as number | null }))
    .filter((r) => r.points > 0 || r.topUpG > 0 || r.flame > 0);
  const out: PointsRow[] = scoreAll(base, daysSoFar).sort(
    (a, b) => b.score.total - a.score.total || b.points - a.points || b.topUpG - a.topUpG || a.wallet.localeCompare(b.wallet),
  );
  out.forEach((r, i) => (r.rank = i + 1));
  await applyMoves(admin, out, now);
  cache = { at: now, key: MOVEMENT.startMs, ranked: out, daysSoFar };
  return { rows: out, daysSoFar };
}

export async function pointsBoard(admin: Admin, wallet: string | null, limit = 50): Promise<PointsBoard> {
  const { rows, daysSoFar } = await ranked(admin);
  const me = wallet ? rows.find((r) => r.wallet === wallet.toLowerCase()) ?? null : null;
  return { rows: rows.slice(0, limit), total: rows.length, me, daysSoFar, weights: MOVEMENT.weights };
}
