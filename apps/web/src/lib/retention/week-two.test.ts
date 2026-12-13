import { test } from "node:test";
import assert from "node:assert/strict";
import { WEEK_TWO, inProgram, stepsEarned, weekIndex, weekStartMs, weekTwoState } from "./week-two";

const at = (iso: string) => Date.parse(iso);

test("weeks start Tuesday 00:00 Lagos", () => {
  assert.equal(weekStartMs(weekIndex(at("2026-12-14T22:59:00Z"))), at("2026-12-08T00:00:00+01:00")); // Mon 23:59 Lagos
  assert.equal(weekStartMs(weekIndex(at("2026-12-14T23:00:00Z"))), at("2026-12-15T00:00:00+01:00")); // Tue 00:00 Lagos
});

test("only players new from the week of 8 Dec take part", () => {
  assert.equal(inProgram(at("2026-12-07T22:59:00Z")), false);
  assert.equal(inProgram(at("2026-12-08T00:00:00+01:00")), true);
  assert.equal(weekTwoState(at("2026-11-25T10:00:00Z"), 5, at("2026-12-16T10:00:00Z")).phase, "none");
});

test("steps: 2,000 on the first photo day, 3,000 more on the third, 5,000 in all", () => {
  assert.deepEqual(stepsEarned(0).map((s) => s.g), []);
  assert.deepEqual(stepsEarned(1).map((s) => s.g), [2_000]);
  assert.deepEqual(stepsEarned(2).map((s) => s.g), [2_000]);
  assert.deepEqual(stepsEarned(7).map((s) => s.g), [2_000, 3_000]);
  assert.equal(WEEK_TWO.steps.reduce((n, s) => n + s.g, 0), WEEK_TWO.totalG);
});

test("joined Sunday 13 Dec: week two is Tue 15 – Mon 21 Dec", () => {
  const first = at("2026-12-13T12:00:00Z");
  const before = weekTwoState(first, 0, at("2026-12-14T12:00:00Z"));
  assert.equal(before.phase, "week_one");
  assert.equal(before.weekTwoStartMs, at("2026-12-15T00:00:00+01:00"));
  const during = weekTwoState(first, 1, at("2026-12-16T12:00:00Z"));
  assert.equal(during.phase, "week_two");
  assert.equal(during.earnedG, 2_000);
  assert.equal(during.nextStep?.days, 3);
  assert.equal(weekTwoState(first, 3, at("2026-12-22T12:00:00Z")).phase, "over");
});

test("photos in week one never count toward week two", () => {
  assert.equal(weekTwoState(at("2026-12-13T12:00:00Z"), 4, at("2026-12-14T12:00:00Z")).earnedG, 0);
});
