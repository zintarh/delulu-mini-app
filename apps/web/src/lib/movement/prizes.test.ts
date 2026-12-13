import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVEMENT_PRIZES, MOVEMENT_PRIZE_TOTAL, MOVEMENT_PRIZE_WINNERS, movementPrize } from "./prizes";

test("41 winners, 499,150 G$, nobody over 44,650 G$ ($5)", () => {
  assert.equal(MOVEMENT_PRIZE_WINNERS, 41);
  assert.equal(MOVEMENT_PRIZE_TOTAL, 499_150);
  for (const [w, p] of Object.entries(MOVEMENT_PRIZES)) {
    assert.equal(w, w.toLowerCase());
    assert.ok(p.g >= 3_000 && p.g <= 44_650);
    assert.match(p.tx, /^0x[0-9a-f]{64}$/);
  }
});

test("lookup ignores case", () => {
  assert.equal(movementPrize("0xD7405ffD0f3fDa8958b937fb2e0faE2130881E5e")?.g, 43_350);
  assert.equal(movementPrize("0x9d8a7a866af0eee89b45abbb4f1bc9c3698b33e4"), null);
  assert.equal(movementPrize(null), null);
});
