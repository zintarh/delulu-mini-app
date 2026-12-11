import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUnits, slice } from "viem";
import {
  BUY_GD_TOKENS,
  buyGdPath,
  buyGdToken,
  explainBuyGdError,
  isDirectBuyGd,
  minAmountOut,
  quoteBuyGd,
  quoteCeloToUsdt,
  quoteUsdtToCelo,
  quoteGdToUsdt,
  celoGasReserveWei,
  isPullFailure,
  swapTargets,
  quoteSwap,
  spendableBalance,
  spendableWei,
} from "@/lib/buy-gd";

test("Swap goes any way between CELO, USDT and G$", () => {
  assert.equal(BUY_GD_TOKENS.map((t) => t.id).join(","), "celo,usdt,gd");
  assert.deepEqual(swapTargets("celo"), ["gd", "usdt"]);
  assert.deepEqual(swapTargets("usdt"), ["gd", "celo"]);
  assert.deepEqual(swapTargets("gd"), ["usdt", "celo"]);
});

const USDT_HEX = "48065fbbe25f71c9282ddf5e1cd6d6a887483d5e";

test("CELO → G$ goes through USDT in one swap, never the thin direct pool", async () => {
  const q = await quoteSwap("celo", "gd", parseUnits("1", 18));
  assert.ok(q.amountOut > 0n);
  assert.equal(q.path.length, 2 + 2 * (20 * 4 + 3 * 3));
  assert.ok(q.path.toLowerCase().includes(USDT_HEX));
  assert.equal(slice(q.path, 0, 20).toLowerCase(), buyGdToken("celo").address.toLowerCase());
});

test("G$ → CELO goes through USDT in one swap", async () => {
  const q = await quoteSwap("gd", "celo", parseUnits("10000", 18));
  assert.ok(q.amountOut > 0n);
  assert.ok(q.path.toLowerCase().includes(USDT_HEX));
  assert.equal(slice(q.path, (q.path.length - 2) / 2 - 20).toLowerCase(), buyGdToken("celo").address.toLowerCase());
});

test("Buy G$ fallback paths hop through cUSD to G$", () => {
  for (const id of ["celo", "usdt"] as const) {
    const token = buyGdToken(id);
    assert.equal(isDirectBuyGd(token), false);
    const path = buyGdPath(token);
    assert.equal(path.length, 134);
    assert.equal(slice(path, 0, 20).toLowerCase(), token.address.toLowerCase());
  }
});

test("min out keeps 5% of the quote as slippage", () => {
  assert.equal(minAmountOut(10_000n), 9_500n);
  assert.equal(minAmountOut(0n), 0n);
});

test("Max on CELO keeps a sliver for gas; other tokens use the full balance", () => {
  assert.equal(spendableBalance(buyGdToken("celo"), 1), 0.9);
  assert.equal(spendableBalance(buyGdToken("celo"), 0.05), 0);
  assert.equal(spendableBalance(buyGdToken("usdt"), 12.5), 12.5);
  assert.equal(spendableWei(buyGdToken("celo"), parseUnits("1", 18)), parseUnits("0.9", 18));
  // At 200 gwei the live reserve (500k gas) is exactly the 0.1 floor; at 400 gwei it doubles.
  assert.equal(celoGasReserveWei(200_000_000_000n), parseUnits("0.1", 18));
  assert.equal(celoGasReserveWei(400_000_000_000n), parseUnits("0.2", 18));
  assert.equal(celoGasReserveWei(null), parseUnits("0.1", 18));
  assert.equal(spendableWei(buyGdToken("usdt"), 976_254n), 976_254n);
});

test("Buy G$ errors are a sentence, never Error. or a revert code", () => {
  const fallback = "Couldn't swap. Pick a token you actually hold, and try a smaller amount.";
  assert.equal(explainBuyGdError("Error."), fallback);
  assert.equal(explainBuyGdError("Error"), fallback);
  // STF is Uniswap failing to pull the token — usually an approval Celo hasn't seen yet, not a short balance.
  assert.equal(explainBuyGdError("STF"), "Celo hadn't caught up with your approval yet. Nothing was taken — tap Swap again.");
  assert.equal(isPullFailure('execution reverted: STF'), true);
  assert.equal(isPullFailure("ERC20: transfer amount exceeds balance"), false);
  assert.equal(
    explainBuyGdError("ERC20: transfer amount exceeds balance"),
    "Not enough of that token in this wallet. Pick a token you hold, or enter a smaller amount.",
  );
  assert.equal(explainBuyGdError("Too little received"), "The price moved while you were swapping. Try a smaller amount.");
  assert.equal(
    explainBuyGdError('The contract function "exactInputSingle" reverted.'),
    fallback,
  );
  assert.equal(explainBuyGdError("Cancelled."), "You cancelled the swap. Nothing was taken.");
  assert.equal(explainBuyGdError("User rejected the request."), "You cancelled the swap. Nothing was taken.");
  assert.equal(
    explainBuyGdError("Not enough CELO for gas. Add a little gas and try again."),
    "Not enough CELO for gas. Keep a little CELO in this wallet, then try again.",
  );
  assert.equal(
    explainBuyGdError("This wallet still needs to approve that token. Tap Buy again and confirm the approval."),
    "This wallet needs to approve that token once. Tap Swap again and confirm the approval.",
  );
});

test("Uniswap on Celo quotes USDT into G$", async () => {
  const usdt = await quoteBuyGd(buyGdToken("usdt"), parseUnits("1", 6));
  assert.equal(usdt.direct, false);
  assert.ok(usdt.amountOut > 0n);
});

test("1 CELO quotes into USDT so they can buy G$ on the better path", async () => {
  const q = await quoteCeloToUsdt(parseUnits("1", 18));
  assert.equal(q.direct, true);
  assert.ok(q.amountOut > 0n);
  assert.equal(q.path.length, 88);
  assert.equal(slice(q.path, 0, 20).toLowerCase(), buyGdToken("celo").address.toLowerCase());
});

test("1 USDT quotes into CELO for people who need CELO", async () => {
  const q = await quoteUsdtToCelo(parseUnits("1", 6));
  assert.ok(q.amountOut > 0n);
  assert.equal(slice(q.path, 0, 20).toLowerCase(), buyGdToken("usdt").address.toLowerCase());
  assert.equal(slice(q.path, (q.path.length - 2) / 2 - 20).toLowerCase(), buyGdToken("celo").address.toLowerCase());
});

test("1,000 G$ quotes into USDT", async () => {
  const q = await quoteGdToUsdt(parseUnits("1000", 18));
  assert.ok(q.amountOut > 0n);
  assert.equal(slice(q.path, 0, 20).toLowerCase(), buyGdToken("gd").address.toLowerCase());
  assert.equal(slice(q.path, (q.path.length - 2) / 2 - 20).toLowerCase(), buyGdToken("usdt").address.toLowerCase());
});
