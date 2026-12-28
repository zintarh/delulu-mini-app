import { MOVEMENT, lagosDayKey } from "@/lib/movement/config";
import type { ClassifiedAction } from "@/lib/movement/score";

/**
 * G$ Movement round 3 score, out of 100:
 *   days    40% — days with a top-up or cheer of 100 G$+ ÷ the days the round has run
 *   moved   30% — G$ from top-ups and cheers, in levels (MOVEMENT.movedLevels)
 *   cheers  15% — how many different people they cheered, up to MOVEMENT.cheerPeople
 *   flame   15% — days in a row with a photo or freeze ÷ the days the round has run
 * Nothing is scored against the biggest wallet, so one player can't shrink everyone else's score.
 */
export type ScoreInput = { daysMoved: number; movedG: number; people: number; flame: number };
export type ScoreParts = { days: number; moved: number; cheers: number; flame: number; total: number };

export type RoundTotals = { days: Set<string>; movedG: number; people: number };

/**
 * What each wallet moved this round. G$ two people cheer back and forth only
 * counts for the difference: A sends 1,000 and B sends 900 back → A 100, B 0.
 * The day and the person cheered still count for both.
 */
export function roundTotals(actions: readonly ClassifiedAction[]): Map<string, RoundTotals> {
  const out = new Map<string, RoundTotals>();
  const sent = new Map<string, Map<string, number>>();
  for (const a of actions) {
    if (!a.counted) continue;
    const w = a.wallet.toLowerCase();
    const row = out.get(w) ?? { days: new Set<string>(), movedG: 0, people: 0 };
    out.set(w, row);
    row.days.add(lagosDayKey(a.atMs));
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
    const days = w.days * share(r.daysMoved, daysSoFar);
    const moved = w.moved * share(movedLevel(r.movedG), MOVEMENT.movedLevels.length);
    const cheers = w.cheers * share(r.people, MOVEMENT.cheerPeople);
    const flame = w.flame * share(r.flame, daysSoFar);
    return { ...r, score: { days: round1(days), moved: round1(moved), cheers: round1(cheers), flame: round1(flame), total: round1(days + moved + cheers + flame) } };
  });
}
