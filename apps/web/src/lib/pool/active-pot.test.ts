import { test } from "node:test";
import assert from "node:assert/strict";
import { ACTIVE_POT, daysFactor, potShares, streakMultiplier, ticketsFor } from "@/lib/pool/active-pot";

test("the pool players share is 1,000,000 G$ a week", () => {
  assert.equal(ACTIVE_POT.weeklyG, 1_000_000);
});

const week = ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"];
const p = (wallet: string, stake: number, newcomer: boolean, days = week) => ({ wallet, stake, newcomer, days });

test("7 days pays in full; 3–6 days still earn a little; under 3 nothing", () => {
  const s = potShares(
    { potG: 1_000_000, players: [p("a", 1000, false), p("b", 1000, false, week.slice(0, 6)), p("c", 1000, false, week.slice(0, 3)), p("d", 1000, false, week.slice(0, 2))] },
    7,
  );
  assert.equal(s.get("a"), 5_000); // 5 tickets × 1,000
  assert.equal(s.get("b"), 2_500); // 6 days = half
  assert.equal(s.get("c"), 750); // 3 days = 15%
  assert.equal(s.has("d"), false);
  assert.deepEqual([2, 3, 4, 5, 6, 7].map(daysFactor), [0, 0.15, 0.25, 0.35, 0.5, 1]);
});

test("the streak bonus only counts on a full week", () => {
  const s = potShares({ potG: 1_000_000, players: [p("full", 5_000, false), p("part", 5_000, false, week.slice(0, 5))] }, 7, new Map([["full", 4], ["part", 4]]));
  assert.equal(s.get("full"), 30_000);
  assert.equal(s.get("part"), 5_250); // 15 × 0.35 × 1,000, no streak bonus
});

test("tickets: new players earn for being active; returning players need 1,000+ and earn more higher up", () => {
  assert.equal(ticketsFor(0, true), 0); // must be on a staked card
  assert.equal(ticketsFor(100, true), 5); // new: active is enough
  assert.equal(ticketsFor(5_000, true), 15); // new players still gain from staking more
  assert.equal(ticketsFor(100, false), 0); // returning: below 1,000 isn't in the pot
  assert.equal(ticketsFor(1_000, false), 5);
  assert.equal(ticketsFor(2_500, false), 10);
  assert.equal(ticketsFor(1_000_000, false), 40);
});

test("a new player at 100 matches a returning player at 1,000", () => {
  const s = potShares({ potG: 1_000_000, players: [p("new", 100, true), p("old", 1_000, false)] }, 7);
  assert.equal(s.get("new"), 5_000);
  assert.equal(s.get("old"), 5_000);
  assert.equal(ACTIVE_POT.newcomerTickets, 5);
});

test("never pays more than 60% of the pot", () => {
  const players = Array.from({ length: 37 }, (_, i) => p(`w${i}`, 100 + i * 137, i % 3 === 0));
  const s = potShares({ potG: 1_000_000, players }, 7);
  assert.ok([...s.values()].reduce((n, v) => n + v, 0) <= 600_000);
});

test("streak bonus: weeks in a row multiply tickets, up to ×2", () => {
  assert.deepEqual([1, 2, 3, 4, 9].map(streakMultiplier), [1, 1.25, 1.5, 2, 2]);
  const s = potShares({ potG: 1_000_000, players: [p("a", 5_000, false), p("b", 5_000, false)] }, 7, new Map([["a", 4]]));
  assert.equal(s.get("a"), 30_000); // 15 tickets × 2 × 1,000
  assert.equal(s.get("b"), 15_000);
});

test("nobody takes more than 50,000 G$ (~$5) a week", () => {
  const s = potShares({ potG: 1_000_000, players: [p("whale", 1_000_000, false)] }, 7, new Map([["whale", 4]]));
  assert.equal(s.get("whale"), 50_000); // 40 × 2 × 1,000 = 80,000, capped at ~$5
  const big = potShares({ potG: 1_000_000, players: [p("x", 100_000, false)] }, 7, new Map([["x", 4]]));
  assert.ok((big.get("x") ?? 0) <= ACTIVE_POT.maxShareG);
});

test("a busy week scales down to the 60% budget, the rest saved", () => {
  const players = Array.from({ length: 2_000 }, (_, i) => p(`w${i}`, 5_000, false));
  const s = potShares({ potG: 1_000_000, players }, 7);
  const sum = [...s.values()].reduce((n, v) => n + v, 0);
  assert.ok(sum <= 600_000 && sum > 590_000);
});
