import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { MOVEMENT, lagosDayKey } from "@/lib/movement/config";
import { countMoves, roundDaysSoFar, roundFlame, roundTotals, scoreAll, type ScoreParts } from "@/lib/movement/round-score";
import { nextSnapshot, rankMove, type RankSnapshot } from "@/lib/movement/rank-moves";
import type { ClassifiedAction } from "@/lib/movement/score";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/** The G$ Movement board, ranked by the score out of 100 in lib/movement/round-score.ts. */
export type RoundRow = {
  wallet: string;
  rank: number;
  username: string | null;
  /** Top-ups and cheers this round. */
  moves: number;
  /** The ones the score counts: at most MOVEMENT.movesPerDay a day. */
  cappedMoves: number;
  /** Top-ups plus cheers, minus what the same people cheered back. */
  movedG: number;
  /** Different people cheered. */
  people: number;
  flame: number;
  score: ScoreParts;
  /** Places moved since the Lagos day began: + up (green), − down (red), 0 same, null new today. */
  move: number | null;
};

export type RoundBoard = { rows: RoundRow[]; total: number; me: RoundRow | null; daysSoFar: number };

let cache: { at: number; key: number; ranked: RoundRow[]; daysSoFar: number } | null = null;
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
async function applyMoves(admin: Admin, rows: RoundRow[], nowMs: number): Promise<void> {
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

async function ranked(admin: Admin, actions: readonly ClassifiedAction[]): Promise<{ rows: RoundRow[]; daysSoFar: number }> {
  if (cache && cache.key === MOVEMENT.startMs && Date.now() - cache.at < CACHE_MS) return { rows: cache.ranked, daysSoFar: cache.daysSoFar };
  const totals = roundTotals(actions);
  const kept = await roundDays(admin, new Date(MOVEMENT.startMs).toISOString(), new Date(MOVEMENT.endMs).toISOString());

  const wallets = [...new Set([...totals.keys(), ...kept.keys()])];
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
      username: names.get(w) ?? null,
      ...countMoves(totals.get(w)),
      movedG: totals.get(w)?.movedG ?? 0,
      people: totals.get(w)?.people ?? 0,
      flame: roundFlame(kept.get(w) ?? new Set(), now),
      move: null as number | null,
    }))
    .filter((r) => r.moves > 0 || r.flame > 0);
  const out: RoundRow[] = scoreAll(base, daysSoFar).sort(
    (a, b) => b.score.total - a.score.total || b.movedG - a.movedG || b.moves - a.moves || a.wallet.localeCompare(b.wallet),
  );
  out.forEach((r, i) => (r.rank = i + 1));
  await applyMoves(admin, out, now);
  cache = { at: now, key: MOVEMENT.startMs, ranked: out, daysSoFar };
  return { rows: out, daysSoFar };
}

/** `actions` = this round's classified top-ups and cheers (lib/movement/report.ts loads them). */
export async function roundBoard(admin: Admin, actions: readonly ClassifiedAction[], wallet: string | null, limit = 50): Promise<RoundBoard> {
  const { rows, daysSoFar } = await ranked(admin, actions);
  const me = wallet ? rows.find((r) => r.wallet === wallet.toLowerCase()) ?? null : null;
  return { rows: rows.slice(0, limit), total: rows.length, me, daysSoFar };
}
