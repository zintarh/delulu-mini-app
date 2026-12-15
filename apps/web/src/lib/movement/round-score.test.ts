import { test } from "node:test";
import assert from "node:assert/strict";
import { roundDaysSoFar, roundFlame, scoreAll } from "./round-score";

const S = Date.parse("2026-12-14T00:00:00+01:00");
const E = Date.parse("2026-12-28T00:00:00+01:00");
const noon = (d: number) => Date.parse(`2026-12-${d}T12:00:00+01:00`);
const days = (...d: number[]) => new Set(d.map((x) => `2026-12-${x}`));

test("days so far: 1 on Monday, 2 on Tuesday, 14 at most", () => {
  assert.equal(roundDaysSoFar(noon(14), S, E), 1);
  assert.equal(roundDaysSoFar(noon(15), S, E), 2);
  assert.equal(roundDaysSoFar(Date.parse("2027-01-05T12:00:00Z"), S, E), 14);
  assert.equal(roundDaysSoFar(noon(13), S, E), 0);
});

test("flame counts from Monday only, not the whole streak", () => {
  // Photos on the 10th–16th: only 14, 15, 16 count.
  assert.equal(roundFlame(days(10, 11, 12, 13, 14, 15, 16), noon(16), S, E), 3);
  // Not posted today yet: yesterday's streak still counts.
  assert.equal(roundFlame(days(14, 15), noon(16), S, E), 2);
  // Missed a day: only from the gap.
  assert.equal(roundFlame(days(14, 16, 17), noon(17), S, E), 2);
  assert.equal(roundFlame(days(14), noon(16), S, E), 0);
});

test("score: top-ups 50, points 25, flame 25 — the best at everything scores 100", () => {
  const [a, b, c] = scoreAll(
    [
      { topUpG: 10_000, points: 4_000, flame: 3 },
      { topUpG: 5_000, points: 8_000, flame: 3 },
      { topUpG: 0, points: 2_000, flame: 0 },
    ],
    3,
  );
  assert.deepEqual(a.score, { topUps: 50, points: 12.5, flame: 25, total: 87.5 });
  assert.deepEqual(b.score, { topUps: 25, points: 25, flame: 25, total: 75 });
  assert.deepEqual(c.score, { topUps: 0, points: 6.3, flame: 0, total: 6.3 });
});

test("nobody topped up yet: top-ups give 0 to everyone, no divide by zero", () => {
  const [a] = scoreAll([{ topUpG: 0, points: 0, flame: 1 }], 1);
  assert.deepEqual(a.score, { topUps: 0, points: 0, flame: 25, total: 25 });
});
