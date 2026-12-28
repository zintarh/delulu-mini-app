import { MOVEMENT, lagosDayKey } from "@/lib/movement/config";
import type { ClassifiedAction } from "@/lib/movement/score";

/**
 * G$ Movement round 3 score, out of 100:
 *   moves   50% — top-ups and cheers a day, up to MOVEMENT.movesPerDay, averaged over the days the round has run
 *             (so 2,500 G$ in five moves beats 2,500 G$ in one)
 *   moved   30% — G$ from top-ups and cheers, in levels (MOVEMENT.movedLevels)
 *   cheers  10% — how many different people they cheered, up to MOVEMENT.cheerPeople
 *   flame   10% — days in a row with a photo or freeze ÷ the days the round has run
 * Nothing is scored against the biggest wallet, so one player can't shrink everyone else's score.
 */
/** `cappedMoves` = every day's moves added up, counting at most MOVEMENT.movesPerDay a day. */
export type ScoreInput = { cappedMoves: number; movedG: number; people: number; flame: number };
export type ScoreParts = { moves: number; moved: number; cheers: number; flame: number; total: number };

/** `days`: Lagos day → the transactions that moved G$ that day (one transaction is one move). */
export type RoundTotals = { days: Map<string, Set<string>>; movedG: number; people: number };

/**
 * What each wallet moved this round. G$ two people cheer back and forth only
 * counts for the difference: A sends 1,000 and B sends 900 back → A 100, B 0.
 * The move and the person cheered still count for both.
 */
export function roundTotals(actions: readonly ClassifiedAction[]): Map<string, RoundTotals> {
  const out = new Map<string, RoundTotals>();
  const sent = new Map<string, Map<string, number>>();
  for (const a of actions) {
    if (!a.counted) continue;
    const w = a.wallet.toLowerCase();
    const row = out.get(w) ?? { days: new Map<string, Set<string>>(), movedG: 0, people: 0 };
    out.set(w, row);
    const day = lagosDayKey(a.atMs);
    row.days.set(day, (row.days.get(day) ?? new Set<string>()).add(a.tx.toLowerCase()));
    if (a.kind === "boost" || !a.counterparty) {
      row.movedG += a.amount;
      continue;
    }
    const to = a.counterparty.toLowerCase();
    const mine = sent.get(w) ?? new Map<string, number>();
    mine.set(to, (mine.get(to) ?? 0) + a.amount);
    sent.set(w, mine);
  }
  for (const [w, mine] of sent) {
    const row = out.get(w)!;
    row.people = mine.size;
    for (const [to, g] of mine) row.movedG += Math.max(0, g - (sent.get(to)?.get(w) ?? 0));
  }
  return out;
}

/** Moves this round: all of them, and the ones the score counts. */
export function countMoves(t: RoundTotals | undefined): { moves: number; cappedMoves: number } {
  let moves = 0;
  let cappedMoves = 0;
  for (const txs of t?.days.values() ?? []) {
    moves += txs.size;
    cappedMoves += Math.min(txs.size, MOVEMENT.movesPerDay);
  }
  return { moves, cappedMoves };
}

/** Moves made on the Lagos day containing `nowMs`. */
export function movesOn(t: RoundTotals | undefined, nowMs = Date.now()): number {
  return t?.days.get(lagosDayKey(nowMs))?.size ?? 0;
}

/** Levels reached with this much G$ moved (0 to all of them). */
export function movedLevel(g: number): number {
  return MOVEMENT.movedLevels.filter((n) => g >= n).length;
}

const DAY = 86_400_000;

function prevDay(key: string): string {
  return new Date(Date.parse(`${key}T12:00:00Z`) - DAY).toISOString().slice(0, 10);
}

/** Lagos days the round has run so far, today included (1 on the first day, max = round length). */
export function roundDaysSoFar(nowMs = Date.now(), startMs = MOVEMENT.startMs, endMs = MOVEMENT.endMs): number {
  if (nowMs < startMs) return 0;
  const last = Math.min(nowMs, endMs - 1);
  return Math.floor((Date.parse(`${lagosDayKey(last)}T00:00:00+01:00`) - Date.parse(`${lagosDayKey(startMs)}T00:00:00+01:00`)) / DAY) + 1;
}

/**
 * Days in a row kept this round (photo or freeze), counted from the round's start only.
 * Today still open: a streak that reaches yesterday still counts. After the round: ends on its last day.
 */
export function roundFlame(days: ReadonlySet<string>, nowMs = Date.now(), startMs = MOVEMENT.startMs, endMs = MOVEMENT.endMs): number {
  if (days.size === 0 || nowMs < startMs) return 0;
  const start = lagosDayKey(startMs);
  const today = lagosDayKey(Math.min(nowMs, endMs - 1));
  let cursor = today;
  if (!days.has(today)) {
    if (nowMs >= endMs) return 0;
    cursor = prevDay(today);
  }
  let n = 0;
  while (cursor >= start && days.has(cursor)) {
    n++;
    cursor = prevDay(cursor);
  }
  return n;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Each player's parts and total. */
export function scoreAll<T extends ScoreInput>(rows: T[], daysSoFar: number): (T & { score: ScoreParts })[] {
  const w = MOVEMENT.weights;
  const share = (n: number, of: number) => (of > 0 ? Math.min(n, of) / of : 0);
  return rows.map((r) => {
    const moves = w.moves * share(r.cappedMoves, daysSoFar * MOVEMENT.movesPerDay);
    const moved = w.moved * share(movedLevel(r.movedG), MOVEMENT.movedLevels.length);
    const cheers = w.cheers * share(r.people, MOVEMENT.cheerPeople);
    const flame = w.flame * share(r.flame, daysSoFar);
    return { ...r, score: { moves: round1(moves), moved: round1(moved), cheers: round1(cheers), flame: round1(flame), total: round1(moves + moved + cheers + flame) } };
  });
}
