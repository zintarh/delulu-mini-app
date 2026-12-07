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
  spendableBalance,
} from "@/lib/buy-gd";

test("direct CELO and USDm paths go straight to G$; USDT and USDC hop through cUSD", () => {
  for (const id of ["celo", "cusd"] as const) {
    const token = buyGdToken(id);
    assert.equal(isDirectBuyGd(token), true);
    const path = buyGdPath(token);
    assert.equal(path.length, 88);
    assert.equal(slice(path, 0, 20).toLowerCase(), token.address.toLowerCase());
  }
  for (const id of ["usdt", "usdc"] as const) {
    const token = buyGdToken(id);
    assert.equal(isDirectBuyGd(token), false);
    const path = buyGdPath(token);
    assert.equal(path.length, 134);
    assert.equal(slice(path, 0, 20).toLowerCase(), token.address.toLowerCase());
  }
  assert.equal(BUY_GD_TOKENS.length, 4);
});

test("min out keeps 5% of the quote as slippage", () => {
  assert.equal(minAmountOut(10_000n), 9_500n);
  assert.equal(minAmountOut(0n), 0n);
});

test("Max on CELO keeps a sliver for gas; other tokens use the full balance", () => {
  assert.equal(spendableBalance(buyGdToken("celo"), 1), 0.99);
  assert.equal(spendableBalance(buyGdToken("celo"), 0.005), 0);
  assert.equal(spendableBalance(buyGdToken("cusd"), 12.5), 12.5);
});

test("Buy G$ errors are a sentence, never Error. or a revert code", () => {
  const fallback = "Couldn't buy G$. Pick a token you actually hold, and try a smaller amount.";
  assert.equal(explainBuyGdError("Error."), fallback);
  assert.equal(explainBuyGdError("Error"), fallback);
  assert.equal(explainBuyGdError("STF"), "Not enough of that token in this wallet. Pick a token you hold, or enter a smaller amount.");
  assert.equal(explainBuyGdError("Too little received"), "The G$ price moved while you were buying. Try a smaller amount.");
  assert.equal(
    explainBuyGdError('The contract function "exactInputSingle" reverted.'),
    fallback,
  );
  assert.equal(explainBuyGdError("Cancelled."), "You cancelled the buy. Nothing was taken.");
  assert.equal(explainBuyGdError("User rejected the request."), "You cancelled the buy. Nothing was taken.");
  assert.equal(
    explainBuyGdError("Not enough CELO for gas. Add a little gas and try again."),
    "Not enough CELO for gas. Keep a little CELO in this wallet, then try again.",
  );
  assert.equal(
    explainBuyGdError("This wallet still needs to approve that token. Tap Buy again and confirm the approval."),
    "This wallet needs to approve that token once. Tap Buy again and confirm the approval.",
  );
});

test("Uniswap on Celo quotes USDm and USDT into G$", async () => {
  const cusd = await quoteBuyGd(buyGdToken("cusd"), parseUnits("1", 18));
  assert.equal(cusd.direct, true);
  assert.ok(cusd.amountOut > 0n);
  const usdt = await quoteBuyGd(buyGdToken("usdt"), parseUnits("1", 6));
  assert.equal(usdt.direct, false);
  assert.ok(usdt.amountOut > 0n);
});
