import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVEMENT } from "./config";
import { movedLevel, roundDaysSoFar, roundFlame, roundTotals, scoreAll } from "./round-score";
import { classifyActions, type MovementAction } from "./score";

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

const jan = (d: number) => Date.parse(`2027-01-${String(d).padStart(2, "0")}T12:00:00+01:00`);
let n = 0;
const topUp = (wallet: string, amount: number, day: number): MovementAction => ({ kind: "boost", wallet, counterparty: null, cardId: "card", amount, atMs: jan(day), tx: `0x${n++}`, logIndex: 0 });
const cheer = (wallet: string, to: string, amount: number, day: number): MovementAction => ({ ...topUp(wallet, amount, day), kind: "cheer", counterparty: to, cardId: null });
const totals = (...a: MovementAction[]) => roundTotals(classifyActions(a));

test("round 3 runs 28 Dec – 11 Jan, Lagos time, and the weights add up to 100", () => {
  assert.equal(roundDaysSoFar(Date.parse("2026-12-28T00:00:00+01:00")), 1);
  assert.equal(roundDaysSoFar(jan(1)), 5);
  assert.equal(roundDaysSoFar(jan(11)), 15);
  assert.equal(roundDaysSoFar(jan(20)), 15);
  assert.equal(Object.values(MOVEMENT.weights).reduce((a, b) => a + b, 0), 100);
});

test("a day counts once however many moves, and 99 G$ doesn't make one", () => {
  const t = totals(topUp("0xA", 100, 1), cheer("0xA", "0xB", 100, 1), topUp("0xA", 100, 2), topUp("0xA", 99, 3)).get("0xa")!;
  assert.equal(t.days.size, 2);
  assert.equal(t.movedG, 300);
});

test("cheering back and forth: only the difference is G$ moved", () => {
  const t = totals(cheer("0xA", "0xB", 1_000, 1), cheer("0xB", "0xA", 900, 1));
  assert.equal(t.get("0xa")!.movedG, 100);
  assert.equal(t.get("0xb")!.movedG, 0);
  // Both still get the day and the person.
  assert.equal(t.get("0xb")!.days.size, 1);
  assert.equal(t.get("0xb")!.people, 1);
});

test("cheering the same person again adds G$ but not another person", () => {
  const t = totals(cheer("0xA", "0xB", 500, 1), cheer("0xA", "0xB", 500, 1), cheer("0xA", "0xC", 500, 1), cheer("0xA", "0xA", 9_000, 1)).get("0xa")!;
  assert.equal(t.movedG, 1_500);
  assert.equal(t.people, 2);
});

test("levels at 1k, 5k, 20k, 50k, 100k, 250k", () => {
  assert.deepEqual([0, 999, 1_000, 5_000, 20_000, 50_000, 100_000, 249_999, 250_000, 9e9].map(movedLevel), [0, 0, 1, 2, 3, 4, 5, 5, 6, 6]);
});

test("score: days 40, G$ moved 30, cheers 15, flame 15", () => {
  const [best, daily, whale, photos] = scoreAll(
    [
      { daysMoved: 10, movedG: 250_000, people: 12, flame: 10 },
      { daysMoved: 10, movedG: 1_000, people: 0, flame: 10 },
      { daysMoved: 1, movedG: 250_000, people: 0, flame: 0 },
      { daysMoved: 0, movedG: 0, people: 0, flame: 5 },
    ],
    10,
  );
  assert.deepEqual(best.score, { days: 40, moved: 30, cheers: 15, flame: 15, total: 100 });
  assert.deepEqual(daily.score, { days: 40, moved: 5, cheers: 0, flame: 15, total: 60 });
  assert.deepEqual(whale.score, { days: 4, moved: 30, cheers: 0, flame: 0, total: 34 });
  assert.equal(photos.score.total, 7.5);
});

test("before the round there is nothing to divide by", () => {
  assert.equal(scoreAll([{ daysMoved: 0, movedG: 0, people: 0, flame: 0 }], 0)[0].score.total, 0);
});
