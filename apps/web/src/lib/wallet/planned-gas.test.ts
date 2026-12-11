import { test } from "node:test";
import assert from "node:assert/strict";
import { plannedGas } from "./send-contract";

test("gas cap keeps a cash out from asking for 0.7 CELO", () => {
  const gwei = 1_000_000_000n;
  // Estimate 2.9M at 202.5 gwei, capped at 1.6M → 1.6M × 243 gwei ≈ 0.39 CELO (was ≈ 0.85).
  const p = plannedGas(2_900_000n, 2025n * gwei / 10n, 1_600_000n);
  assert.equal(p.gas, 1_600_000n);
  assert.equal(p.gasPrice, 243n * gwei);
  // Under the cap: estimate + 20%.
  assert.equal(plannedGas(1_000_000n, gwei, 1_600_000n).gas, 1_200_000n);
  // No estimate: the cap. No cap, no estimate: wallet decides.
  assert.equal(plannedGas(null, gwei, 1_600_000n).gas, 1_600_000n);
  assert.equal(plannedGas(null, null).gas, null);
});
