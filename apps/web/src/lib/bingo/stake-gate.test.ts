import { test } from "node:test";
import assert from "node:assert/strict";
import { bingoStakeLocked, joinCtaLabel, lockedStakeReason, lowestJoinableStake } from "@/lib/bingo/stake-gate";

const liveNew = { live: true as const, tier: "newcomer" as const, minStake: 1_000 };
const liveRegular = { live: true as const, tier: "regular" as const, minStake: 1_000 };
const starter = { slug: "start-workout", durationDays: 7 as const, tiers: [{ stake: 100 }] };
const mixed = {
  slug: "workout",
  durationDays: 7 as const,
  tiers: [{ stake: 100 }, { stake: 300 }, { stake: 1_000 }],
};

test("newcomers can join 100 G$ starter cards; regulars cannot", () => {
  assert.equal(bingoStakeLocked(starter, 100, liveNew), false);
  assert.equal(bingoStakeLocked(starter, 100, liveRegular), true);
  assert.equal(lowestJoinableStake(starter, liveNew), 100);
  assert.equal(lowestJoinableStake(starter, liveRegular), null);
});

test("regulars skip 100 and 300 G$ and join from 1,000 G$", () => {
  assert.equal(lowestJoinableStake(mixed, liveRegular), 1_000);
  assert.equal(bingoStakeLocked(mixed, 300, liveRegular), true);
  assert.equal(bingoStakeLocked(mixed, 1_000, liveRegular), false);
});

test("the lock copy says the 100 G$ card is for the first week", () => {
  const why = lockedStakeReason(starter, 100, liveRegular);
  assert.ok(why && /first week/i.test(why));
  assert.ok(why && /1,000/.test(why));
  assert.equal(lockedStakeReason(starter, 100, liveNew), null);
});

test("CTA never says Start 100 G$ to a regular on a starter card", () => {
  assert.match(joinCtaLabel({ ...starter, enrollment: "rolling" }, liveNew), /100/);
  assert.equal(joinCtaLabel({ ...starter, enrollment: "rolling" }, liveRegular), "This card is for new players");
  assert.match(joinCtaLabel({ ...mixed, enrollment: "rolling" }, liveRegular), /1,000/);
});
