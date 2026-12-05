import { test } from "node:test";
import assert from "node:assert/strict";
import { overCeiling, payoutCeiling } from "@/lib/rewards/ledger";
import { ACTIVE_POT } from "@/lib/pool/tickets";

test("the weekly pot never pays one player more than ~$5 (50,000 G$)", () => {
  assert.equal(ACTIVE_POT.maxShareG, 50_000);
  assert.equal(payoutCeiling("active-pot:2026-11-16:0xabc"), 50_000);
});

test("the old 750k / 250k pot rows are blocked; normal ones pass", () => {
  assert.equal(overCeiling("active-pot:2026-11-16:0xcd35", 750_000), true);
  assert.equal(overCeiling("active-pot:2026-11-16:0x5e8b", 250_000), true);
  assert.equal(overCeiling("active-pot:2026-11-30:0x1", 50_000), false);
  assert.equal(overCeiling("active-pot:2026-11-30:0x1", 15_000), false);
  assert.equal(overCeiling("active-pot:2026-11-30:0x1", Number.NaN), true);
});

test("other rewards have no ceiling here", () => {
  assert.equal(payoutCeiling("daily:2026-12-01:0x1"), null);
  assert.equal(overCeiling("daily:2026-12-01:0x1", 1_000_000), false);
});
