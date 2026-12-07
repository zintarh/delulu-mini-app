import { createPublicClient, encodePacked, parseAbi, type Address, type Hex } from "viem";
import { celo } from "viem/chains";
import { CUSD_ADDRESSES, GOODDOLLAR_ADDRESSES, USDT_ADDRESSES } from "@/lib/constant";
import { celoTransport } from "@/lib/celo/transport";

/**
 * Buy G$ inside Delulu: Uniswap V3 on Celo, signed with the in-app wallet.
 * The Uniswap website is not used — email wallets cannot connect to it.
 */

export const CELO_TOKEN = "0x471EcE3750Da237f93B8E339c536989b8978a438" as Address;
export const USDC_TOKEN = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C" as Address;

export const UNISWAP_V3 = {
  swapRouter: "0x5615CDAb10dc425a742d643d949a7F474C01abc4" as Address,
  quoter: "0x82825d0554fA07f7FC52Ab63c961F330fdEFa8E8" as Address,
} as const;

/** Leave this much CELO for gas when they tap Max. */
export const BUY_GD_GAS_RESERVE = 0.01;

/** 1% under the quote, so a small price move still fills. */
export const BUY_GD_SLIPPAGE_BPS = 100;

const GD = GOODDOLLAR_ADDRESSES.mainnet as Address;
const CUSD = CUSD_ADDRESSES.mainnet as Address;
const USDT = USDT_ADDRESSES.mainnet as Address;

/** Direct G$ pools that actually have liquidity (1% fee). */
const GD_FEE = 10_000;
/** Tight stable pool for USDT/USDC → cUSD. */
const STABLE_FEE = 100;

export type BuyGdTokenId = "celo" | "cusd" | "usdt" | "usdc";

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
  { id: "cusd", symbol: "USDm", address: CUSD, decimals: 18 },
  { id: "usdt", symbol: "USDT", address: USDT, decimals: 6 },
  { id: "usdc", symbol: "USDC", address: USDC_TOKEN, decimals: 6 },
];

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

/** Uniswap V3 packed path. Direct pairs are token → G$; stables hop through cUSD. */
export function buyGdPath(token: BuyGdToken): Hex {
  if (token.id === "celo" || token.id === "cusd") {
    return encodePacked(["address", "uint24", "address"], [token.address, GD_FEE, GD]);
  }
  return encodePacked(["address", "uint24", "address", "uint24", "address"], [token.address, STABLE_FEE, CUSD, GD_FEE, GD]);
}

export function isDirectBuyGd(token: BuyGdToken): boolean {
  return token.id === "celo" || token.id === "cusd";
}

export function minAmountOut(quoted: bigint, slippageBps = BUY_GD_SLIPPAGE_BPS): bigint {
  if (quoted <= 0n) return 0n;
  return (quoted * BigInt(10_000 - slippageBps)) / 10_000n;
}

export function spendableBalance(token: BuyGdToken, balance: number): number {
  if (!token.reserveForGas) return Math.max(0, balance);
  return Math.max(0, balance - BUY_GD_GAS_RESERVE);
}

export type BuyGdQuote = {
  amountOut: bigint;
  path: Hex;
  fee: number;
  direct: boolean;
};

export async function quoteBuyGd(token: BuyGdToken, amountIn: bigint): Promise<BuyGdQuote> {
  if (amountIn <= 0n) throw new Error("Enter an amount.");
  if (isDirectBuyGd(token)) {
    const { result } = await reader.simulateContract({
      address: UNISWAP_V3.quoter,
      abi: QUOTER_ABI,
      functionName: "quoteExactInputSingle",
      args: [
        {
          tokenIn: token.address,
          tokenOut: GD,
          amountIn,
          fee: GD_FEE,
          sqrtPriceLimitX96: 0n,
        },
      ],
    });
    return { amountOut: result[0], path: buyGdPath(token), fee: GD_FEE, direct: true };
  }
  const path = buyGdPath(token);
  const { result } = await reader.simulateContract({
    address: UNISWAP_V3.quoter,
    abi: QUOTER_ABI,
    functionName: "quoteExactInput",
    args: [path, amountIn],
  });
  return { amountOut: result[0], path, fee: GD_FEE, direct: false };
}

export function swapBuyGdArgs(input: {
  token: BuyGdToken;
  amountIn: bigint;
  minOut: bigint;
  recipient: Address;
  path: Hex;
  direct: boolean;
}) {
  if (input.direct) {
    return {
      functionName: "exactInputSingle" as const,
      args: [
        {
          tokenIn: input.token.address,
          tokenOut: GD,
          fee: GD_FEE,
          recipient: input.recipient,
          amountIn: input.amountIn,
          amountOutMinimum: input.minOut,
          sqrtPriceLimitX96: 0n,
        },
      ] as const,
    };
  }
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

/** Kept for old links; Buy G$ in the app no longer opens this. */
export const BUY_GD_URL = `https://app.uniswap.org/swap?chain=celo&outputCurrency=${GOODDOLLAR_ADDRESSES.mainnet}`;
