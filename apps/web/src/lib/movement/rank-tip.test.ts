import { test } from "node:test";
import assert from "node:assert/strict";
import { MOVEMENT } from "./config";
import { rankTip, type TipStanding } from "./rank-tip";

const all = (me: TipStanding | null, days = 0) => Array.from({ length: 12 }, (_, i) => rankTip(me, days || i + 1));

test("someone not on the board gets a different tip on different days, never a made-up number", () => {
  const seen = new Set(all(null));
  assert.ok(seen.size >= 3);
  for (const t of seen) assert.doesNotMatch(t, /next level|done today/);
});

test("the next level is only mentioned when it's close, with the exact amount left", () => {
  const near = all({ movedG: 4_200, people: 0 }).find((t) => /next level/.test(t));
  assert.match(near!, /only 800 G\$ away/);
  // 100k → 250k is too far for "one top up could do it"; past the last level there is no next one.
  assert.ok(!all({ movedG: 100_000, people: 0 }).some((t) => /next level/.test(t)));
  assert.ok(!all({ movedG: 300_000, people: 0 }).some((t) => /next level/.test(t)));
});

test("once today's moves have started, it says how many are left", () => {
  const me = { movedG: 300_000, people: MOVEMENT.cheerPeople };
  assert.match(rankTip(me, 2, 1), /^1 move done today\. 4 more small ones/);
  assert.match(rankTip(me, 2, 4), /^4 moves done today\. 1 more small one and/);
  assert.match(rankTip(me, 2, 7), /^7 moves today, that part is maxed out/);
});
