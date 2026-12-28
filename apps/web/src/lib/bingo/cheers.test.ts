import { test } from "node:test";
import assert from "node:assert/strict";
import { cheerRecordWeek, scoreCards } from "@/lib/bingo/cheers";
import { MOVEMENT } from "@/lib/movement/config";

test("many people beat one big wallet", () => {
  const crowd = Array.from({ length: 10 }, (_, i) => ({ attemptId: "crowd", fromWallet: `v${i}`, amount: 100 }));
  const whale = [{ attemptId: "whale", fromWallet: "rich", amount: 5_000 }];
  const [first, second] = scoreCards([...crowd, ...whale]);
  assert.equal(first.attemptId, "crowd");
  assert.equal(first.score, 10);
  assert.equal(first.voters, 10);
  assert.equal(second.attemptId, "whale");
  assert.equal(second.score, 7.1);
  // Same voter cheering twice adds G$ under one square root, not two.
  const twice = scoreCards([{ attemptId: "c", fromWallet: "a", amount: 100 }, { attemptId: "c", fromWallet: "a", amount: 300 }]);
  assert.equal(twice[0].score, 2);
  assert.equal(twice[0].cheers, 2);
});

test("only new players can cheer or top up from 100 G$; everyone else from 500", async () => {
  const { moveMinFor, cheerAmountsFor, sendMinFor, canCheerAgain } = await import("@/lib/bingo/cheers");
  const off = MOVEMENT.endMs;
  assert.equal(moveMinFor("newcomer"), 100);
  assert.equal(moveMinFor("regular"), 500);
  assert.deepEqual([...cheerAmountsFor("newcomer", off)], [100, 500, 1_000]);
  assert.ok(cheerAmountsFor("regular", off).every((a) => a >= 500));
  assert.equal(sendMinFor("regular", off), 500);
  assert.equal(canCheerAgain(off), false);
  // During G$ Movement everyone sends from 100 G$, as often as they like. Cashback still needs the usual 500.
  assert.equal(sendMinFor("regular", MOVEMENT.startMs), 100);
  assert.equal(canCheerAgain(MOVEMENT.startMs), true);
  assert.equal(cheerAmountsFor("regular", MOVEMENT.startMs)[0], 100);
});

test("cheers still have a week to record during G$ Movement Week", () => {
  const week = cheerRecordWeek(MOVEMENT.startMs + 60_000);
  assert.ok(week);
  assert.ok(Date.parse(week.end) > MOVEMENT.startMs);
});
