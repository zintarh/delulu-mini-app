import { test } from "node:test";
import assert from "node:assert/strict";
import { freezePrice, maxFreezes } from "./freeze";

test("freeze costs 2%, 5%, 10% of the stake, at least 500 G$", () => {
  assert.deepEqual([1, 2, 3].map((n) => freezePrice(100_000, n)), [2_000, 5_000, 10_000]);
  assert.deepEqual([1, 2, 3].map((n) => freezePrice(20_000, n)), [500, 1_000, 2_000]);
  assert.deepEqual([1, 2, 3].map((n) => freezePrice(5_000, n)), [500, 500, 500]);
  assert.equal(freezePrice(30_500, 1), 610);
});

test("up to 3 freezes on a 7-day card, 1 on a 3-day card", () => {
  assert.equal(maxFreezes(7), 3);
  assert.equal(maxFreezes(3), 1);
});
