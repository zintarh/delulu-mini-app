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
  swapTargets,
  spendableBalance,
  spendableWei,
} from "@/lib/buy-gd";

test("Swap pays with CELO, USDT or G$; USDT is the hub", () => {
  assert.equal(BUY_GD_TOKENS.map((t) => t.id).join(","), "celo,usdt,gd");
  assert.deepEqual(swapTargets("celo"), ["usdt"]);
  assert.deepEqual(swapTargets("usdt"), ["gd", "celo"]);
  assert.deepEqual(swapTargets("gd"), ["usdt"]);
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
  assert.equal(spendableBalance(buyGdToken("celo"), 1), 0.99);
  assert.equal(spendableBalance(buyGdToken("celo"), 0.005), 0);
  assert.equal(spendableBalance(buyGdToken("usdt"), 12.5), 12.5);
  assert.equal(spendableWei(buyGdToken("celo"), parseUnits("1", 18)), parseUnits("0.99", 18));
  assert.equal(spendableWei(buyGdToken("usdt"), 976_254n), 976_254n);
});

test("Buy G$ errors are a sentence, never Error. or a revert code", () => {
  const fallback = "Couldn't swap. Pick a token you actually hold, and try a smaller amount.";
  assert.equal(explainBuyGdError("Error."), fallback);
  assert.equal(explainBuyGdError("Error"), fallback);
  assert.equal(explainBuyGdError("STF"), "Not enough of that token in this wallet. Pick a token you hold, or enter a smaller amount.");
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
