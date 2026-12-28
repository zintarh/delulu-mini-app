import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVEMENT } from "./config";
import { rankTip, type TipStanding } from "./rank-tip";

const all = (me: TipStanding | null, days = 0) => Array.from({ length: 12 }, (_, i) => rankTip(me, days || i + 1));

test("someone not on the board gets a different tip on different days, never a made-up number", () => {
  const seen = new Set(all(null));
  assert.ok(seen.size >= 3);
  for (const t of seen) assert.doesNotMatch(t, /next level|every single one/);
});

test("the next level is only mentioned when it's close, with the exact amount left", () => {
  const near = all({ daysMoved: 0, movedG: 4_200, people: 0 }).find((t) => /next level/.test(t));
  assert.match(near!, /only 800 G\$ away/);
  // 100k → 250k is too far for "one top up could do it"; past the last level there is no next one.
  assert.ok(!all({ daysMoved: 0, movedG: 100_000, people: 0 }).some((t) => /next level/.test(t)));
  assert.ok(!all({ daysMoved: 0, movedG: 300_000, people: 0 }).some((t) => /next level/.test(t)));
});

test("moved G$ every day: told to keep going, not to start", () => {
  const t = rankTip({ daysMoved: 4, movedG: 300_000, people: MOVEMENT.cheerPeople }, 4);
  assert.match(t, /4 days in/);
});
