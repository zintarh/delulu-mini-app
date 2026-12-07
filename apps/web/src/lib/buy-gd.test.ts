import { test } from "node:test";
import assert from "node:assert/strict";
import { parseUnits, slice } from "viem";
import {
  BUY_GD_TOKENS,
  buyGdPath,
  buyGdToken,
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

test("min out keeps 1% of the quote as slippage", () => {
  assert.equal(minAmountOut(10_000n), 9_900n);
  assert.equal(minAmountOut(0n), 0n);
});

test("Max on CELO keeps a sliver for gas; other tokens use the full balance", () => {
  assert.equal(spendableBalance(buyGdToken("celo"), 1), 0.99);
  assert.equal(spendableBalance(buyGdToken("celo"), 0.005), 0);
  assert.equal(spendableBalance(buyGdToken("cusd"), 12.5), 12.5);
});

test("Uniswap on Celo quotes USDm and USDT into G$", async () => {
  const cusd = await quoteBuyGd(buyGdToken("cusd"), parseUnits("1", 18));
  assert.equal(cusd.direct, true);
  assert.ok(cusd.amountOut > 0n);
  const usdt = await quoteBuyGd(buyGdToken("usdt"), parseUnits("1", 6));
  assert.equal(usdt.direct, false);
  assert.ok(usdt.amountOut > 0n);
});
