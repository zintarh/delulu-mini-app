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
  spendableBalance,
} from "@/lib/buy-gd";

test("USDm goes straight to G$; CELO, USDT and USDC hop through cUSD", () => {
  const cusd = buyGdToken("cusd");
  assert.equal(isDirectBuyGd(cusd), true);
  assert.equal(buyGdPath(cusd).length, 88);
  for (const id of ["celo", "usdt", "usdc"] as const) {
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

test("Uniswap on Celo quotes USDm, CELO and USDT into G$", async () => {
  const cusd = await quoteBuyGd(buyGdToken("cusd"), parseUnits("1", 18));
  assert.equal(cusd.direct, true);
  assert.ok(cusd.amountOut > 0n);
  const celoQ = await quoteBuyGd(buyGdToken("celo"), parseUnits("1", 18));
  assert.ok(celoQ.amountOut > parseUnits("300", 18));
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
