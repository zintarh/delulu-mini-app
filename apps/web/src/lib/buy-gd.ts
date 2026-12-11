import { createPublicClient, encodePacked, parseAbi, parseUnits, type Address, type Hex } from "viem";
import { celo } from "viem/chains";
import { CUSD_ADDRESSES, GOODDOLLAR_ADDRESSES, USDT_ADDRESSES } from "@/lib/constant";
import { celoTransport } from "@/lib/celo/transport";

/**
 * Swap inside Delulu: Uniswap V3 on Celo, signed with the in-app wallet.
 * Any of CELO, USDT, G$ into another. G$ ↔ CELO always goes through USDT in
 * the same transaction — the direct G$/CELO pool is thin and loses value.
 * The Uniswap website is not used — email wallets cannot connect to it.
 */

export const CELO_TOKEN = "0x471EcE3750Da237f93B8E339c536989b8978a438" as Address;

export const UNISWAP_V3 = {
  swapRouter: "0x5615CDAb10dc425a742d643d949a7F474C01abc4" as Address,
  quoter: "0x82825d0554fA07f7FC52Ab63c961F330fdEFa8E8" as Address,
} as const;

/**
 * Leave this much CELO for gas when they tap Max. An approve + swap is ~400k
 * gas; at Celo's 200 gwei that's ~0.08 CELO, so 0.01 left Max swaps failing.
 */
export const BUY_GD_GAS_RESERVE = 0.1;
export const BUY_GD_GAS_RESERVE_WEI = parseUnits("0.1", 18);
/** Gas budget for approve + swap, used with the live gas price. */
const SWAP_GAS_BUDGET = 500_000n;

/** 5% under the quote — G$ pools are thin; 1% reverted as "Too little received". */
export const BUY_GD_SLIPPAGE_BPS = 500;

const GD = GOODDOLLAR_ADDRESSES.mainnet as Address;
const CUSD = CUSD_ADDRESSES.mainnet as Address;
const USDT = USDT_ADDRESSES.mainnet as Address;

/** Direct G$ pools that actually have liquidity (1% fee). */
const GD_FEE = 10_000;
/** Tight stable pool for USDT → cUSD. */
const STABLE_FEE = 100;
/** Every V3 fee we will quote; pick the path that pays the most G$. */
const V3_FEES = [100, 500, 3_000, 10_000] as const;

export type BuyGdTokenId = "celo" | "usdt" | "gd";

export type BuyGdToken = {
  id: BuyGdTokenId;
  symbol: string;
  address: Address;
  decimals: number;
  /** Native CELO is also this ERC-20; keep a sliver for gas. */
  reserveForGas?: boolean;
};

export const BUY_GD_TOKENS: readonly BuyGdToken[] = [
  { id: "celo", symbol: "CELO", address: CELO_TOKEN, decimals: 18, reserveForGas: true },
  { id: "usdt", symbol: "USDT", address: USDT, decimals: 6 },
  { id: "gd", symbol: "G$", address: GD, decimals: 18 },
];

/** What each pay token can swap into. */
export function swapTargets(from: BuyGdTokenId): BuyGdTokenId[] {
  if (from === "celo") return ["gd", "usdt"];
  if (from === "gd") return ["usdt", "celo"];
  return ["gd", "celo"];
}

/** G$ ↔ CELO: routed through USDT in one swap (never the thin direct pool). */
export function swapGoesThroughUsdt(from: BuyGdTokenId, to: BuyGdTokenId): boolean {
  return (from === "celo" && to === "gd") || (from === "gd" && to === "celo");
}

export const SWAP_ROUTER_ABI = parseAbi([
  "function exactInputSingle((address tokenIn, address tokenOut, uint24 fee, address recipient, uint256 amountIn, uint256 amountOutMinimum, uint160 sqrtPriceLimitX96) params) payable returns (uint256 amountOut)",
  "function exactInput((bytes path, address recipient, uint256 amountIn, uint256 amountOutMinimum) params) payable returns (uint256 amountOut)",
]);

const QUOTER_ABI = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96) params) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
  "function quoteExactInput(bytes path, uint256 amountIn) returns (uint256 amountOut, uint160[] sqrtPriceX96AfterList, uint32[] initializedTicksCrossedList, uint256 gasEstimate)",
]);

const reader = createPublicClient({ chain: celo, transport: celoTransport() });

export function buyGdToken(id: BuyGdTokenId): BuyGdToken {
  return BUY_GD_TOKENS.find((t) => t.id === id)!;
}

export function buyGdTokenByAddress(address: string): BuyGdToken | undefined {
  const a = address.toLowerCase();
  return BUY_GD_TOKENS.find((t) => t.address.toLowerCase() === a);
}

function packV3Path(tokens: readonly Address[], fees: readonly number[]): Hex {
  const types: ("address" | "uint24")[] = [];
  const values: (Address | number)[] = [];
  for (let i = 0; i < tokens.length; i++) {
    types.push("address");
    values.push(tokens[i]);
    if (i < fees.length) {
      types.push("uint24");
      values.push(fees[i]);
    }
  }
  return encodePacked(types, values);
}

/** Fallback path when we are not quoting (tests / packing). Quote uses the best live route. */
export function buyGdPath(token: BuyGdToken): Hex {
  if (token.id === "celo") return packV3Path([CELO_TOKEN, CUSD, GD], [100, GD_FEE]);
  return packV3Path([token.address, CUSD, GD], [STABLE_FEE, GD_FEE]);
}

export function isDirectBuyGd(_token: BuyGdToken): boolean {
  return false;
}

function candidateRoutes(token: BuyGdToken): { path: Hex; direct: boolean; fee: number }[] {
  if (token.id === "celo") {
    const direct = V3_FEES.map((fee) => ({ path: packV3Path([CELO_TOKEN, GD], [fee]), direct: true, fee }));
    const hops = V3_FEES.flatMap((f1) =>
      V3_FEES.map((f2) => ({ path: packV3Path([CELO_TOKEN, CUSD, GD], [f1, f2]), direct: false, fee: f2 })),
    );
    return [...direct, ...hops];
  }
  return V3_FEES.flatMap((f1) =>
    V3_FEES.map((f2) => ({ path: packV3Path([token.address, CUSD, GD], [f1, f2]), direct: false, fee: f2 })),
  );
}

const ERC20_READ_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);

/** CELO to keep back for gas at today's gas price (never under the fixed reserve). */
export function celoGasReserveWei(gasPrice?: bigint | null): bigint {
  const live = (gasPrice ?? 0n) * SWAP_GAS_BUDGET;
  return live > BUY_GD_GAS_RESERVE_WEI ? live : BUY_GD_GAS_RESERVE_WEI;
}

export type PayState = { balance: bigint; allowance: bigint; gasPrice: bigint };

/** What the chain says right now — not the cached balance or allowance in the UI. */
export async function readPayState(token: BuyGdToken, owner: Address): Promise<PayState> {
  const [balance, allowance, gasPrice] = await Promise.all([
    token.id === "celo"
      ? reader.getBalance({ address: owner })
      : reader.readContract({ address: token.address, abi: ERC20_READ_ABI, functionName: "balanceOf", args: [owner] }),
    reader.readContract({
      address: token.address,
      abi: ERC20_READ_ABI,
      functionName: "allowance",
      args: [owner, UNISWAP_V3.swapRouter],
    }),
    reader.getGasPrice(),
  ]);
  return { balance, allowance, gasPrice };
}

/**
 * After an approval, nodes can lag a block or two; a swap estimated on one
 * that hasn't seen it fails with STF. Wait until the allowance shows.
 */
export async function waitForSwapAllowance(token: BuyGdToken, owner: Address, needed: bigint, tries = 12): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    const now = await reader
      .readContract({ address: token.address, abi: ERC20_READ_ABI, functionName: "allowance", args: [owner, UNISWAP_V3.swapRouter] })
      .catch(() => 0n);
    if (now >= needed) return true;
    await new Promise((res) => setTimeout(res, 1500));
  }
  return false;
}

/** Uniswap's "couldn't pull the token" codes — allowance lag as often as a short balance. */
export function isPullFailure(raw: string): boolean {
  return /\bstf\b|\bst2c\b|\btf\b|exceeds allowance|insufficient allowance/i.test(raw ?? "");
}

export function minAmountOut(quoted: bigint, slippageBps = BUY_GD_SLIPPAGE_BPS): bigint {
  if (quoted <= 0n) return 0n;
  return (quoted * BigInt(10_000 - slippageBps)) / 10_000n;
}

export function spendableBalance(token: BuyGdToken, balance: number): number {
  if (!token.reserveForGas) return Math.max(0, balance);
  return Math.max(0, balance - BUY_GD_GAS_RESERVE);
}

export function spendableWei(token: BuyGdToken, balance: bigint, reserveWei: bigint = BUY_GD_GAS_RESERVE_WEI): bigint {
  if (balance <= 0n) return 0n;
  if (!token.reserveForGas) return balance;
  return balance > reserveWei ? balance - reserveWei : 0n;
}

export type BuyGdQuote = {
  amountOut: bigint;
  path: Hex;
  fee: number;
  direct: boolean;
};

async function quotePath(path: Hex, amountIn: bigint): Promise<bigint> {
  const { result } = await reader.simulateContract({
    address: UNISWAP_V3.quoter,
    abi: QUOTER_ABI,
    functionName: "quoteExactInput",
    args: [path, amountIn],
  });
  return result[0];
}

async function quoteBestRoute(
  routes: { path: Hex; direct: boolean; fee: number }[],
  amountIn: bigint,
  emptyMessage: string,
): Promise<BuyGdQuote> {
  const quoted = await Promise.all(
    routes.map(async (route) => {
      try {
        const amountOut = await quotePath(route.path, amountIn);
        return { ...route, amountOut };
      } catch {
        return { ...route, amountOut: 0n };
      }
    }),
  );
  const best = quoted.reduce((a, b) => (b.amountOut > a.amountOut ? b : a));
  if (best.amountOut <= 0n) throw new Error(emptyMessage);
  return { amountOut: best.amountOut, path: best.path, fee: best.fee, direct: best.direct };
}

export async function quoteBuyGd(token: BuyGdToken, amountIn: bigint): Promise<BuyGdQuote> {
  if (amountIn <= 0n) throw new Error("Enter an amount.");
  return quoteBestRoute(
    candidateRoutes(token),
    amountIn,
    "Couldn't get a G$ price for that amount. Try a smaller amount, or a different token.",
  );
}

/** CELO → USDT first. The direct CELO/G$ pool is thin and pays a worse rate. */
export async function quoteCeloToUsdt(amountIn: bigint): Promise<BuyGdQuote> {
  if (amountIn <= 0n) throw new Error("Enter an amount.");
  const routes = V3_FEES.map((fee) => ({
    path: packV3Path([CELO_TOKEN, USDT], [fee]),
    direct: true,
    fee,
  }));
  return quoteBestRoute(
    routes,
    amountIn,
    "Couldn't get a USDT price for that amount. Try a smaller amount.",
  );
}

/**
 * USDT → CELO for people who hold USDT but need CELO. Best of the direct
 * USDT/CELO pools and the USDT → cUSD → CELO hop. CELO is native here, so it
 * lands in the same balance the wallet spends.
 */
export async function quoteUsdtToCelo(amountIn: bigint): Promise<BuyGdQuote> {
  if (amountIn <= 0n) throw new Error("Enter an amount.");
  const direct = V3_FEES.map((fee) => ({ path: packV3Path([USDT, CELO_TOKEN], [fee]), direct: true, fee }));
  const hops = V3_FEES.flatMap((f1) =>
    V3_FEES.map((f2) => ({ path: packV3Path([USDT, CUSD, CELO_TOKEN], [f1, f2]), direct: false, fee: f2 })),
  );
  return quoteBestRoute([...direct, ...hops], amountIn, "Couldn't get a CELO price for that amount. Try a smaller amount.");
}

/** G$ → USDT: best of the direct pools and the G$ → cUSD → USDT hop. */
export async function quoteGdToUsdt(amountIn: bigint): Promise<BuyGdQuote> {
  if (amountIn <= 0n) throw new Error("Enter an amount.");
  const direct = V3_FEES.map((fee) => ({ path: packV3Path([GD, USDT], [fee]), direct: true, fee }));
  const hops = V3_FEES.flatMap((f1) =>
    V3_FEES.map((f2) => ({ path: packV3Path([GD, CUSD, USDT], [f1, f2]), direct: false, fee: f1 })),
  );
  return quoteBestRoute([...direct, ...hops], amountIn, "Couldn't get a USDT price for that amount. Try a smaller amount.");
}

/** CELO → USDT → cUSD → G$ in one transaction. */
export async function quoteCeloToGd(amountIn: bigint): Promise<BuyGdQuote> {
  if (amountIn <= 0n) throw new Error("Enter an amount.");
  const routes = V3_FEES.flatMap((f1) =>
    V3_FEES.map((f2) => ({ path: packV3Path([CELO_TOKEN, USDT, CUSD, GD], [f1, f2, GD_FEE]), direct: false, fee: f1 })),
  );
  return quoteBestRoute(routes, amountIn, "Couldn't get a G$ price for that amount. Try a smaller amount.");
}

/** G$ → cUSD → USDT → CELO in one transaction. */
export async function quoteGdToCelo(amountIn: bigint): Promise<BuyGdQuote> {
  if (amountIn <= 0n) throw new Error("Enter an amount.");
  const routes = V3_FEES.flatMap((f1) =>
    V3_FEES.map((f2) => ({ path: packV3Path([GD, CUSD, USDT, CELO_TOKEN], [GD_FEE, f1, f2]), direct: false, fee: f2 })),
  );
  return quoteBestRoute(routes, amountIn, "Couldn't get a CELO price for that amount. Try a smaller amount.");
}

/** Quote any supported pair. */
export function quoteSwap(from: BuyGdTokenId, to: BuyGdTokenId, amountIn: bigint): Promise<BuyGdQuote> {
  if (from === "celo" && to === "gd") return quoteCeloToGd(amountIn);
  if (from === "gd" && to === "celo") return quoteGdToCelo(amountIn);
  if (from === "celo" && to === "usdt") return quoteCeloToUsdt(amountIn);
  if (from === "gd" && to === "usdt") return quoteGdToUsdt(amountIn);
  if (from === "usdt" && to === "celo") return quoteUsdtToCelo(amountIn);
  if (from === "usdt" && to === "gd") return quoteBuyGd(buyGdToken("usdt"), amountIn);
  return Promise.reject(new Error("That swap isn't available. Swap to USDT first."));
}

export function swapBuyGdArgs(input: {
  token: BuyGdToken;
  amountIn: bigint;
  minOut: bigint;
  recipient: Address;
  path: Hex;
  direct: boolean;
}) {
  return {
    functionName: "exactInput" as const,
    args: [
      {
        path: input.path,
        recipient: input.recipient,
        amountIn: input.amountIn,
        amountOutMinimum: input.minOut,
      },
    ] as const,
  };
}

/** Kept for old links; Swap in the app no longer opens this. */
export const BUY_GD_URL = `https://app.uniswap.org/swap?chain=celo&outputCurrency=${GOODDOLLAR_ADDRESSES.mainnet}`;

const BUY_GD_FALLBACK = "Couldn't swap. Pick a token you actually hold, and try a smaller amount.";

/**
 * Last line of defense for the Swap sheet. Raw Uniswap/viem text never
 * reaches the toast — every path is a sentence with what to do next.
 */
export function explainBuyGdError(raw: string): string {
  const text = (raw ?? "").trim();
  const m = text.toLowerCase();
  if (!text || /^error\.?$/i.test(text)) return BUY_GD_FALLBACK;

  if (
    /user (rejected|denied)|rejected the request|denied transaction/.test(m) ||
    /cancelled the (signature|buy|swap|request)|canceled/.test(m) ||
    m === "cancelled." ||
    m === "canceled." ||
    m === "you cancelled. nothing was taken."
  ) {
    return "You cancelled the swap. Nothing was taken.";
  }
  if (/not enough celo for gas|insufficient funds|intrinsic gas|gas required exceeds|fee payer balance|out of gas/.test(m)) {
    return "Not enough CELO for gas. Keep a little CELO in this wallet, then try again.";
  }
  if (/wallet isn't connected|no wallet connected|sign in to buy|reconnect your wallet/.test(m)) {
    return "You're not signed in. Sign in, then swap.";
  }
  if (/allowance|approve the token|needs to approve|approve that token/.test(m) && !/cancel/.test(m)) {
    return "This wallet needs to approve that token once. Tap Swap again and confirm the approval.";
  }
  if (/not enough of that token|exceeds balance|transfer amount exceeds balance|insufficient balance/.test(m)) {
    return "Not enough of that token in this wallet. Pick a token you hold, or enter a smaller amount.";
  }
  if (/\bstf\b|\bst2c\b|\btf\b|\biia\b|insufficient input|exceeds allowance|insufficient allowance/.test(m)) {
    // Usually the approval hadn't reached Celo yet — not a short balance.
    return "Celo hadn't caught up with your approval yet. Nothing was taken — tap Swap again.";
  }
  if (/too little received|too much requested|price moved|slippage/.test(m)) {
    return "The price moved while you were swapping. Try a smaller amount.";
  }
  if (/\bspl\b|couldn't complete the swap|swap couldn't complete/.test(m)) {
    return "That swap couldn't complete. Try a different token or a smaller amount.";
  }
  if (/rate limit|timeout|fetch failed|http request failed|json-rpc|network|celo is busy|couldn't reach celo|the network is busy/.test(m)) {
    return "Celo is busy right now. Wait a few seconds and try again.";
  }
  if (/didn't send the transaction|didn't go through|swap didn't go through|approval didn't go through/.test(m)) {
    return /[.!?]$/.test(text) ? text : `${text}.`;
  }
  if (looksBuyGdHuman(text)) return text;
  return BUY_GD_FALLBACK;
}

function looksBuyGdHuman(text: string): boolean {
  if (text.length < 12 || text.length > 180) return false;
  if (!/[a-z]/.test(text) || !/\s/.test(text)) return false;
  if (/request arguments|version:|contract function|execution reverted|docs:|url:|0x[0-9a-f]{8}/i.test(text)) {
    return false;
  }
  if (/^[A-Z][A-Za-z0-9]+(?:[A-Z][A-Za-z0-9]+)+\.?$/.test(text)) return false;
  return true;
}
