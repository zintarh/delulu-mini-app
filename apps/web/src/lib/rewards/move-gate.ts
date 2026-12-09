/**
 * Move gate (5 Dec 2026): proof cashback unlocks with a G$ move, one card at a time.
 *
 * Every player's daily proof cashback on a card is held until they make a
 * move that Lagos day (no newcomer exemption: everyone gets ~100 G$ a day
 * from their GoodDollar claim, enough for a move):
 *   - a top-up (Daily Boost) on THAT card unlocks that card;
 *   - a cheer unlocks only cashback that can't be topped up (9 Dec 2026): a
 *     Forfeit goal with no card, or a card on its last day (nothing left to
 *     top up). Cheers can go to a friend's card, so they no longer unlock
 *     cards: top-ups are the move we want.
 * A move counts from 100 G$ for new players, 500 G$ for everyone else (MOVE_MIN_G).
 * A move made earlier the same day counts when the proof lands.
 * Still locked at midnight Lagos → never sent; the G$ stays in the pot.
 *
 * Every move is signed by the player's own wallet into our contracts, which
 * is what GoodDollar's ecosystem sender share counts. Held rows carry
 * metadata.moveLock; ledger.processPayout never sends a row that has one.
 * Switch: app_settings key "cashback_move_gate" ({ enabled }), default on.
 */
import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { processPayout, type PayoutStatus } from "@/lib/rewards/ledger";
import { moveMinFor } from "@/lib/bingo/cheers";
import { loadStakeActivity } from "@/lib/season/activity";
import { stakeTierFor } from "@/lib/season/rules";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/** Smallest move that unlocks a card: 100 G$ for new players, 500 G$ for everyone else. */
async function minMoveFor(admin: Admin, wallet: string): Promise<number> {
  return moveMinFor(stakeTierFor(await loadStakeActivity(admin, wallet)));
}
const SETTING_KEY = "cashback_move_gate";
const DAY_MS = 86_400_000;

/** topUp: the card can still be topped up, so only a top-up unlocks it. Missing on rows held before 9 Dec (a cheer still unlocks those). */
export type MoveLock = { day: string; attemptId: string | null; topUp?: boolean; expired?: boolean };
/** What unlocks a held cashback: a top-up on its card, or (no card / nothing left to top up) a cheer. */
export type UnlockBy = "top_up" | "cheer";
const unlockByOf = (lock: MoveLock): UnlockBy => (lock.attemptId && lock.topUp ? "top_up" : "cheer");
export type MoveUnlock = { kind: "boost" | "cheer"; ref: string; at: string };

/** Lagos calendar day "YYYY-MM-DD". */
export const lagosDay = (ms = Date.now()) => new Date(ms + 3_600_000).toISOString().slice(0, 10);
const lagosDayStartIso = (day: string) => new Date(Date.parse(`${day}T00:00:00+01:00`)).toISOString();
const lagosDayEndIso = (day: string) => new Date(Date.parse(`${day}T00:00:00+01:00`) + DAY_MS).toISOString();

// ── Switch ──────────────────────────────────────────────────────────────────

let cached: { on: boolean; at: number } | null = null;
export async function isMoveGateOn(admin: Admin): Promise<boolean> {
  if (cached && Date.now() - cached.at < 15_000) return cached.on;
  let on = cached?.on ?? true;
  try {
    const { data, error } = await admin.from("app_settings").select("value").eq("key", SETTING_KEY).maybeSingle();
    if (!error) on = typeof (data?.value as { enabled?: unknown } | null)?.enabled === "boolean" ? Boolean((data!.value as { enabled: boolean }).enabled) : true;
  } catch {
    /* keep the last answer */
  }
  cached = { on, at: Date.now() };
  return on;
}

// ── Lookups ─────────────────────────────────────────────────────────────────

/** The Bingo attempt behind a daily-proof goal (forfeit goal → its card), if any. */
async function attemptForGoal(admin: Admin, goalKind: string, goalRef: string): Promise<string | null> {
  if (goalKind !== "forfeit") return null;
  const { data: goal } = await admin.from("forfeit_commitments").select("on_chain_commitment_id").eq("id", goalRef).maybeSingle();
  if (goal?.on_chain_commitment_id == null) return null;
  const { data } = await admin.from("bingo_attempts").select("id").eq("forfeit_commitment_id", goal.on_chain_commitment_id).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}

/**
 * Can this card still be topped up? Money cards with an on-chain commitment,
 * still running, with a day left after this proof (same rule as the top-up
 * button in lib/bingo/read.ts). Unsure → false, so a cheer can still unlock
 * it: held cashback must never be a dead end.
 */
async function canTopUp(admin: Admin, attemptId: string): Promise<boolean> {
  const { data } = await admin
    .from("bingo_attempts")
    .select("forfeit_commitment_id, stake_amount, required_filled, status, ends_at, bingo_campaigns!inner(duration_days)")
    .eq("id", attemptId)
    .maybeSingle();
  if (!data || data.forfeit_commitment_id == null || !(Number(data.stake_amount) > 0)) return false;
  if (data.status !== "active" || Date.parse(String(data.ends_at)) <= Date.now()) return false;
  const c = data.bingo_campaigns as unknown as { duration_days: number } | { duration_days: number }[];
  const days = Number((Array.isArray(c) ? c[0] : c)?.duration_days ?? 0);
  // +1 for this proof, which may not be counted yet.
  return Number(data.required_filled ?? 0) + 1 < days;
}

async function boostedToday(admin: Admin, wallet: string, attemptId: string, day: string, min: number): Promise<string | null> {
  const { data } = await admin
    .from("bingo_boosts")
    .select("tx_hash, amount")
    .eq("wallet", wallet)
    .eq("attempt_id", attemptId)
    .gte("created_at", lagosDayStartIso(day))
    .lt("created_at", lagosDayEndIso(day));
  const total = (data ?? []).reduce((n, b) => n + Number(b.amount), 0);
  return total >= min ? String(data![0].tx_hash) : null;
}

/** A cheer of `min`+ G$ this wallet made on `day` that hasn't unlocked a card yet. */
async function unusedCheer(admin: Admin, wallet: string, day: string, min: number): Promise<string | null> {
  const { data: cheers } = await admin
    .from("card_cheers")
    .select("tx_hash, amount, created_at")
    .eq("from_wallet", wallet)
    .eq("lagos_day", day)
    .gte("amount", min)
    .order("created_at", { ascending: true });
  if (!cheers?.length) return null;
  const { data: used } = await admin
    .from("reward_payouts")
    .select("metadata")
    .eq("wallet", wallet)
    .eq("category", "daily_proof")
    .eq("metadata->moveUnlock->>kind", "cheer")
    .in("metadata->moveUnlock->>ref", cheers.map((c) => String(c.tx_hash)));
  const usedRefs = new Set((used ?? []).map((r) => String((r.metadata as { moveUnlock?: MoveUnlock }).moveUnlock?.ref)));
  return cheers.map((c) => String(c.tx_hash)).find((tx) => !usedRefs.has(tx)) ?? null;
}

async function mergeMetadata(admin: Admin, id: string, patch: (m: Record<string, unknown>) => Record<string, unknown>) {
  const { data } = await admin.from("reward_payouts").select("metadata").eq("id", id).maybeSingle();
  const next = patch({ ...((data?.metadata as Record<string, unknown>) ?? {}) });
  const { error } = await admin.from("reward_payouts").update({ metadata: next }).eq("id", id);
  if (error) throw new Error(`[move-gate] metadata ${id}: ${error.message}`);
}

// ── At proof time ───────────────────────────────────────────────────────────

/**
 * Decide a just-reserved daily proof reward: send it (gate off, or a
 * move already made today) or hold it until a move. Returns what unlocks it
 * when held, null when it pays now.
 * A row already decided (locked, unlocked or sent) keeps its decision.
 */
export async function gateDailyReward(
  admin: Admin,
  payout: { id: string; status: PayoutStatus },
  proof: { wallet: string; goalKind: string; goalRef: string },
  day: string,
  opts: { fresh: boolean },
): Promise<UnlockBy | null> {
  if (payout.status !== "pending" && payout.status !== "failed") return null;
  const { data: row } = await admin.from("reward_payouts").select("metadata").eq("id", payout.id).maybeSingle();
  const meta = (row?.metadata ?? {}) as { moveLock?: MoveLock; moveUnlock?: MoveUnlock; moveGate?: string };
  if (meta.moveLock) return unlockByOf(meta.moveLock);
  if (meta.moveUnlock || meta.moveGate) return null;
  // Only a row created just now for today's proof can be newly held; anything older was already owed.
  if (!opts.fresh) return null;

  const wallet = proof.wallet.toLowerCase();
  if (!(await isMoveGateOn(admin))) {
    await mergeMetadata(admin, payout.id, (m) => ({ ...m, moveGate: "off" }));
    return null;
  }
  const attemptId = await attemptForGoal(admin, proof.goalKind, proof.goalRef);
  const topUp = attemptId ? await canTopUp(admin, attemptId) : false;
  const min = await minMoveFor(admin, wallet);
  const boost = attemptId ? await boostedToday(admin, wallet, attemptId, day, min) : null;
  // A card that can be topped up only unlocks with a top-up; a cheer counts only where there's nothing to top up.
  const cheer = boost || topUp ? null : await unusedCheer(admin, wallet, day, min);
  if (boost || cheer) {
    const unlock: MoveUnlock = { kind: boost ? "boost" : "cheer", ref: (boost ?? cheer)!, at: new Date().toISOString() };
    await mergeMetadata(admin, payout.id, (m) => ({ ...m, moveUnlock: unlock }));
    return null;
  }
  const lock: MoveLock = { day, attemptId, topUp };
  await mergeMetadata(admin, payout.id, (m) => ({ ...m, moveLock: lock }));
  return unlockByOf(lock);
}

// ── At move time ────────────────────────────────────────────────────────────

/**
 * A move just landed: unlock today's held cashback and send it.
 * boost → that card's row; cheer → the oldest held row that can't be topped
 * up (no card, a card with nothing left to top up, or held before 9 Dec).
 * Returns G$ unlocked.
 */
export async function unlockForMove(
  admin: Admin,
  wallet: string,
  move: { kind: "boost"; attemptId: string; ref: string; amount: number } | { kind: "cheer"; ref: string; amount: number },
): Promise<number> {
  const w = wallet.toLowerCase();
  if (!(move.amount >= (await minMoveFor(admin, w)))) return 0;
  const day = lagosDay();
  let q = admin
    .from("reward_payouts")
    .select("id, amount, status, metadata")
    .eq("wallet", w)
    .eq("category", "daily_proof")
    .eq("metadata->moveLock->>day", day)
    .is("metadata->moveLock->>expired", null)
    .in("status", ["pending", "failed"])
    .order("created_at", { ascending: true });
  if (move.kind === "boost") q = q.eq("metadata->moveLock->>attemptId", move.attemptId);
  else q = q.or("metadata->moveLock->>attemptId.is.null,metadata->moveLock->>topUp.is.null,metadata->moveLock->>topUp.eq.false");
  const { data: held } = await q.limit(5);
  if (move.kind === "cheer" && held?.length) {
    // This cheer may already have unlocked a card (a retried request).
    const { count } = await admin
      .from("reward_payouts")
      .select("id", { count: "exact", head: true })
      .eq("wallet", w)
      .eq("metadata->moveUnlock->>ref", move.ref);
    if (count) return 0;
  }
  for (const row of held ?? []) {
    const unlock: MoveUnlock = { kind: move.kind, ref: move.ref, at: new Date().toISOString() };
    const { moveLock: _drop, ...rest } = (row.metadata ?? {}) as Record<string, unknown> & { moveLock?: MoveLock };
    // Conditional on the lock still being there, so two moves can't take the same row.
    const { data: won } = await admin
      .from("reward_payouts")
      .update({ metadata: { ...rest, moveUnlock: unlock } })
      .eq("id", row.id)
      .not("metadata->moveLock", "is", null)
      .select("id");
    if (!won?.length) continue;
    await processPayout(admin, row.id as string, { waitMs: 15_000 }).catch((e) => console.error("[move-gate] send", row.id, e));
    return Number(row.amount);
  }
  return 0;
}

// ── Midnight ────────────────────────────────────────────────────────────────

/** Held rows from days before today (Lagos) are never sent: mark them so the UI and dashboard stop counting them. */
export async function expireMoveLocks(admin: Admin): Promise<{ expired: number; g: number }> {
  const today = lagosDay();
  const { data } = await admin
    .from("reward_payouts")
    .select("id, amount, metadata")
    .eq("category", "daily_proof")
    .not("metadata->moveLock", "is", null)
    .is("metadata->moveLock->>expired", null)
    .lt("metadata->moveLock->>day", today)
    .in("status", ["pending", "failed"])
    .limit(1000);
  let g = 0;
  for (const row of data ?? []) {
    const meta = (row.metadata ?? {}) as { moveLock: MoveLock };
    const { error } = await admin
      .from("reward_payouts")
      .update({ status: "failed", locked_at: null, last_error: MOVE_EXPIRED_NOTE, metadata: { ...meta, moveLock: { ...meta.moveLock, expired: true } } })
      .eq("id", row.id)
      .not("metadata->moveLock", "is", null);
    if (!error) g += Number(row.amount);
  }
  return { expired: data?.length ?? 0, g };
}
export const MOVE_EXPIRED_NOTE = "Not unlocked by a move that day — stayed in the pot. Never sent.";

/** Today's held cashback for a wallet, for the Home banner and the proof card. */
export async function heldCashback(
  admin: Admin,
  wallet: string,
): Promise<{ total: number; cards: { payoutId: string; attemptId: string | null; amount: number; unlockBy: UnlockBy }[] }> {
  const { data } = await admin
    .from("reward_payouts")
    .select("id, amount, metadata")
    .eq("wallet", wallet.toLowerCase())
    .eq("category", "daily_proof")
    .eq("metadata->moveLock->>day", lagosDay())
    .is("metadata->moveLock->>expired", null)
    .in("status", ["pending", "failed"])
    .order("created_at", { ascending: true });
  const cards = (data ?? []).map((r) => {
    const lock = (r.metadata as { moveLock: MoveLock }).moveLock;
    return { payoutId: String(r.id), attemptId: lock.attemptId ?? null, amount: Number(r.amount), unlockBy: unlockByOf(lock) };
  });
  return { total: cards.reduce((n, c) => n + c.amount, 0), cards };
}
