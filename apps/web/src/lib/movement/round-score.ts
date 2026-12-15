import { MOVEMENT, lagosDayKey } from "@/lib/movement/config";

/**
 * G$ Movement round 2 score, out of 100:
 *   top-ups 50% — your G$ topped up this round ÷ the most anyone topped up
 *   points  25% — your points this round ÷ the most points anyone has
 *   flame   25% — your days in a row this round ÷ the days the round has run
 * So the player who tops up most, earns most points, and hasn't missed a day scores 100.
 */
export type ScoreInput = { topUpG: number; points: number; flame: number };
export type ScoreParts = { topUps: number; points: number; flame: number; total: number };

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

/** Each player's parts and total, against the round's best top-up and points and the days run so far. */
export function scoreAll<T extends ScoreInput>(rows: T[], daysSoFar: number): (T & { score: ScoreParts })[] {
  const w = MOVEMENT.weights;
  const maxTop = Math.max(0, ...rows.map((r) => r.topUpG));
  const maxPts = Math.max(0, ...rows.map((r) => r.points));
  return rows.map((r) => {
    const topUps = maxTop > 0 ? (w.topUps * r.topUpG) / maxTop : 0;
    const points = maxPts > 0 ? (w.points * r.points) / maxPts : 0;
    const flame = daysSoFar > 0 ? (w.flame * Math.min(r.flame, daysSoFar)) / daysSoFar : 0;
    return { ...r, score: { topUps: round1(topUps), points: round1(points), flame: round1(flame), total: round1(topUps + points + flame) } };
  });
}
