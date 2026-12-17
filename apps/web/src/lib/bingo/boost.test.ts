import { test } from "node:test";
import assert from "node:assert/strict";
import { BOOST, BOOST_OLD, CASHBACK_CAP_G, MIN_TOP_UP_G, boostSummary } from "@/lib/bingo/boost";

// Cards started before the 17 Dec 2026 cut keep the old 10–17% (most tests below check those).
const OLD = "2026-12-01T00:00:00Z";
const NEW = "2026-12-18T00:00:00Z";

test("a top-up is at least 100 G$", () => {
  assert.equal(MIN_TOP_UP_G, 100);
});

test("no boosts: 10% of the stake", () => {
  const s = boostSummary({ startStake: 3000, boosts: [], keptSlots: [0, 1, 2], days: 3, startedAt: OLD });
  assert.equal(s.pct, BOOST_OLD.basePct);
  assert.equal(s.cashback, 300);
  assert.equal(s.pot, 3000);
});

test("+1% per boosted day that was kept, on the whole pot", () => {
  const s = boostSummary({ startStake: 3000, boosts: [{ slot: 0, amount: 1000 }, { slot: 1, amount: 1000 }], keptSlots: [0, 1, 2], days: 3, startedAt: OLD });
  assert.equal(s.boostedKeptDays, 2);
  assert.equal(s.pct, 12);
  assert.equal(s.pot, 5000);
  assert.equal(s.cashback, 600);
});

test("a boosted day that wasn't kept adds nothing to the %", () => {
  const s = boostSummary({ startStake: 3000, boosts: [{ slot: 2, amount: 1000 }], keptSlots: [0, 1], days: 3, startedAt: OLD });
  assert.equal(s.pct, 10);
});

test("the whole top-up earns cashback, at any stake", () => {
  const s = boostSummary({ startStake: 100, boosts: [{ slot: 0, amount: 5_000 }], keptSlots: [0], days: 7, startedAt: OLD });
  assert.equal(s.pot, 5_100);
  assert.equal(s.countedPot, 5_100);
  assert.equal(s.cashback, Math.floor((5_100 * 11) / 100));
});

test("every day boosted and kept: the 17% club on a 7-day card, capped at max", () => {
  const boosts = Array.from({ length: 7 }, (_, slot) => ({ slot, amount: 500 }));
  const s = boostSummary({ startStake: 7000, boosts, keptSlots: [0, 1, 2, 3, 4, 5, 6], days: 7, startedAt: OLD });
  assert.equal(s.pct, 17);
  assert.equal(s.perfect, true);
  // Two boosts the same day count as one boosted day.
  const twice = boostSummary({ startStake: 7000, boosts: [{ slot: 0, amount: 100 }, { slot: 0, amount: 100 }], keptSlots: [0], days: 7, startedAt: OLD });
  assert.equal(twice.boostedKeptDays, 1);
});

test("new cards: 5% base, +0.5% per boosted day kept, at most 8%", () => {
  const none = boostSummary({ startStake: 3000, boosts: [], keptSlots: [0, 1, 2], days: 3, startedAt: NEW });
  assert.equal(none.pct, BOOST.basePct);
  assert.equal(none.cashback, 150);
  const boosts = Array.from({ length: 7 }, (_, slot) => ({ slot, amount: 500 }));
  const full = boostSummary({ startStake: 7000, boosts, keptSlots: [0, 1, 2, 3, 4, 5, 6], days: 7, startedAt: NEW });
  assert.equal(full.pct, 8);
  assert.equal(full.cashback, Math.floor((10_500 * 8) / 100));
});

test("new cards: cashback never over the per-card cap", () => {
  const s = boostSummary({ startStake: 50_000, boosts: [], keptSlots: [0], days: 7, startedAt: NEW });
  assert.equal(s.cashback, CASHBACK_CAP_G);
  const old = boostSummary({ startStake: 50_000, boosts: [], keptSlots: [0], days: 7, startedAt: OLD });
  assert.equal(old.cashback, 5_000);
});

test("unknown start date uses the new rules", () => {
  assert.equal(boostSummary({ startStake: 1000, boosts: [], keptSlots: [], days: 7 }).pct, BOOST.basePct);
});
