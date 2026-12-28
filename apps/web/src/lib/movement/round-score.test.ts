import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVEMENT } from "./config";
import { countMoves, movedLevel, movesOn, roundDaysSoFar, roundFlame, roundTotals, scoreAll } from "./round-score";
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

test("round 3 runs 28 Dec – 6 Jan, Lagos time, and the weights add up to 100", () => {
  assert.equal(roundDaysSoFar(Date.parse("2026-12-28T00:00:00+01:00")), 1);
  assert.equal(roundDaysSoFar(jan(1)), 5);
  assert.equal(roundDaysSoFar(jan(6)), 10);
  assert.equal(roundDaysSoFar(jan(20)), 10);
  assert.equal(Object.values(MOVEMENT.weights).reduce((a, b) => a + b, 0), 100);
});

test("up to 5 moves a day count for the score; 99 G$ is not a move", () => {
  const day1 = Array.from({ length: 7 }, () => topUp("0xA", 500, 1));
  const t = totals(...day1, topUp("0xA", 500, 2), cheer("0xA", "0xB", 500, 2), topUp("0xA", 99, 2)).get("0xa")!;
  assert.deepEqual(countMoves(t), { moves: 9, cappedMoves: 7 });
  assert.equal(movesOn(t, jan(2)), 2);
  assert.equal(movesOn(t, jan(3)), 0);
  assert.equal(t.movedG, 4_500); // all nine still add to G$ moved
  assert.deepEqual(countMoves(undefined), { moves: 0, cappedMoves: 0 });
});

test("several top-ups inside one transaction are one move", () => {
  const a = topUp("0xA", 500, 1);
  assert.equal(countMoves(totals(a, { ...a, logIndex: 1 }).get("0xa")).moves, 1);
});

test("cheering back and forth: only the difference is G$ moved", () => {
  const t = totals(cheer("0xA", "0xB", 1_000, 1), cheer("0xB", "0xA", 900, 1));
  assert.equal(t.get("0xa")!.movedG, 100);
  assert.equal(t.get("0xb")!.movedG, 0);
  // Both still get the move and the person.
  assert.equal(countMoves(t.get("0xb")).moves, 1);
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

test("score: 5 moves a day 50, G$ moved 30, cheers 10, flame 10", () => {
  const [best, split, whale, photos] = scoreAll(
    [
      { cappedMoves: 50, movedG: 250_000, people: 12, flame: 10 },
      { cappedMoves: 50, movedG: 25_000, people: 0, flame: 0 },
      { cappedMoves: 1, movedG: 250_000, people: 0, flame: 0 },
      { cappedMoves: 0, movedG: 0, people: 0, flame: 5 },
    ],
    10,
  );
  assert.deepEqual(best.score, { moves: 50, moved: 30, cheers: 10, flame: 10, total: 100 });
  assert.equal(split.score.total, 65);
  assert.equal(whale.score.total, 31);
  assert.equal(photos.score.total, 5);
});

test("each move on day one is worth 10", () => {
  const got = scoreAll([1, 2, 3, 4, 5].map((n) => ({ cappedMoves: n, movedG: 0, people: 0, flame: 0 })), 1).map((r) => r.score.moves);
  assert.deepEqual(got, [10, 20, 30, 40, 50]);
});

test("before the round there is nothing to divide by", () => {
  assert.equal(scoreAll([{ cappedMoves: 0, movedG: 0, people: 0, flame: 0 }], 0)[0].score.total, 0);
});
