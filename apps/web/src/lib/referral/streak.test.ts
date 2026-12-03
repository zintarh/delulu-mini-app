import { test } from "node:test";
import assert from "node:assert/strict";
import { hasConsecutiveDays } from "@/lib/referral/streak";
import { REFERRAL_ROUNDS, roundCapacity, roundFirstPayment, roundHasStreakBonus, streakBonusFor } from "@/lib/referral/campaign";

test("3 days in a row, by Lagos day", () => {
  assert.equal(hasConsecutiveDays(["2026-11-18T09:00:00Z", "2026-11-19T09:00:00Z", "2026-11-20T09:00:00Z"]), true);
  // Two photos the same day count once.
  assert.equal(hasConsecutiveDays(["2026-11-18T09:00:00Z", "2026-11-18T15:00:00Z", "2026-11-19T09:00:00Z"]), false);
  // A gap breaks the run.
  assert.equal(hasConsecutiveDays(["2026-11-18T09:00:00Z", "2026-11-19T09:00:00Z", "2026-11-21T09:00:00Z"]), false);
  // 23:30 UTC is already the next day in Lagos.
  assert.equal(hasConsecutiveDays(["2026-11-17T23:30:00Z", "2026-11-19T09:00:00Z", "2026-11-20T09:00:00Z"]), true);
  assert.equal(hasConsecutiveDays([]), false);
});

test("round 1 keeps 7,000 = 4,000 first + 3,000 bonus", () => {
  const r = REFERRAL_ROUNDS[0];
  assert.equal(r.reward, 7_000);
  assert.equal(roundFirstPayment(r), 4000);
  assert.equal(r.reward - roundFirstPayment(r), 3000);
  assert.equal(roundHasStreakBonus(r), true);
  assert.equal(roundCapacity(r), r.slots);
});

test("round 2: 2,630 per friend, about $0.30, all at once, no streak bonus", () => {
  for (const r of REFERRAL_ROUNDS.slice(1, 2)) {
    assert.equal(r.reward, 2_630);
    assert.equal(roundFirstPayment(r), 2_630);
    assert.equal(roundHasStreakBonus(r), false);
  }
});

test("from round 3 (1 Dec): 3,000 = 1,000 on qualify + 2,000 after 3 days in a row within 7 days", () => {
  assert.equal(REFERRAL_ROUNDS[2].start, "2026-12-01T00:00:00+01:00");
  for (const r of REFERRAL_ROUNDS.slice(2)) {
    assert.equal(r.reward, 3_000);
    assert.equal(roundFirstPayment(r), 1_000);
    assert.equal(r.reward - roundFirstPayment(r), 2_000);
    assert.equal(roundHasStreakBonus(r), true);
    assert.equal(r.streakWindowDays, 7);
  }
});

test("a 1–3 Dec credit already paid 2,630 gets only the rest of the 3,000; new ones get 2,000; round 1 keeps 3,000", () => {
  const r = REFERRAL_ROUNDS[2];
  assert.equal(streakBonusFor(r, 2_630), 370);
  assert.equal(streakBonusFor(r, 1_000), 2_000);
  assert.equal(streakBonusFor(r, null), 2_000);
  assert.equal(streakBonusFor(REFERRAL_ROUNDS[0], 5_000), 3_000);
});
