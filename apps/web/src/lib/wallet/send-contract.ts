"use client";

import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  encodeFunctionData,
  fallback,
  http,
  toHex,
  type Abi,
  type EIP1193Provider,
} from "viem";
import { celo } from "viem/chains";
import { isInsufficientGasError } from "@/lib/contract-error";

/**
 * Reads and broadcasts go through a public node. The wallet provider is only
 * asked to sign. Its own RPC has been dropping the result after the confirm
 * screen, so the button sat there after a successful signature.
 */
const relay = createPublicClient({
  chain: celo,
  transport: fallback(
    [
      http("https://forno.celo.org", { timeout: 12_000, retryCount: 1 }),
      http(process.env.NEXT_PUBLIC_CELO_RPC_URL ?? process.env.NEXT_PUBLIC_RPC_URL ?? "https://forno.celo.org", {
        timeout: 12_000,
        retryCount: 0,
      }),
    ],
    { rank: false },
  ),
});

const SIGN_MS = 90_000;

export type WalletCall = {
  address: `0x${string}`;
  abi: Abi | readonly unknown[];
  functionName: string;
  args?: readonly unknown[];
};

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

/** A sentence a person can read. Long viem dumps become one line. */
export function friendlyTxError(err: unknown): Error {
  if (isInsufficientGasError(err)) {
    return new Error("Not enough CELO for gas. Add a little gas and try again.");
  }
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (/user rejected|user denied|rejected the request|cancelled|canceled/i.test(raw)) {
    return new Error("You cancelled the signature.");
  }
  if (isRateLimited(err)) {
    return new Error("The network is busy right now. Wait a few seconds and try again.");
  }
  if (err instanceof BaseError) {
    const revert = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revert instanceof ContractFunctionRevertedError) {
      const name = revert.data?.errorName;
      if (name === "PeriodAlreadyResolved") return new Error("This day is already set. You can top up when the next day opens.");
      if (name === "PeriodNotOpen") return new Error("That day isn't open yet.");
      if (name === "DeadlinePassed") return new Error("The deadline has passed.");
      if (name === "NotActive") return new Error("This card isn't active anymore.");
      if (name) return new Error(name.replace(/([A-Z])/g, " $1").trim() + ".");
    }
    const short = err.shortMessage?.trim();
    if (short && short.length < 160 && !/request arguments|contractfunction/i.test(short)) return new Error(short);
  }
  if (raw && raw.length < 160 && !/request arguments|version:/i.test(raw)) return new Error(raw);
  return new Error("The transaction didn't go through. Please try again.");
}

function isRevert(err: unknown): boolean {
  return err instanceof BaseError && !!err.walk((e) => e instanceof ContractFunctionRevertedError);
}

/**
 * Simulate on a public node, then ask the wallet to send a plain transaction.
 * Returns the hash, or throws a short error. Never hangs after the signature.
 */
export async function sendContract(provider: EIP1193Provider, call: WalletCall): Promise<`0x${string}`> {
  const request = provider.request.bind(provider) as (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  const accounts = (await request({ method: "eth_accounts" })) as string[] | undefined;
  const from = accounts?.[0] as `0x${string}` | undefined;
  if (!from) throw new Error("Your wallet isn't connected. Sign in again.");

  const abi = call.abi as Abi;
  const data = encodeFunctionData({ abi, functionName: call.functionName, args: call.args ?? [] });

  try {
    await relay.simulateContract({
      address: call.address,
      abi,
      functionName: call.functionName,
      args: call.args ?? [],
      account: from,
    });
  } catch (err) {
    if (isRevert(err)) throw friendlyTxError(err);
  }

  let gas: `0x${string}` | undefined;
  try {
    const units = await relay.estimateGas({ account: from, to: call.address, data });
    gas = toHex((units * 12n) / 10n);
  } catch {
    gas = undefined;
  }

  // A complete legacy transaction. The wallet then only has to sign and
  // broadcast — it doesn't stop to ask its own node for gas or a nonce.
  // Those extra calls are what leave the confirm screen up after Sign.
  const nonce = await relay.getTransactionCount({ address: from, blockTag: "pending" });
  let gasPrice: `0x${string}` | undefined;
  try {
    gasPrice = toHex((await relay.getGasPrice()) * 12n / 10n);
  } catch {
    gasPrice = undefined;
  }
  const tx: Record<string, string> = {
    from,
    to: call.address,
    data,
    value: "0x0",
    nonce: toHex(nonce),
    chainId: "0xa4ec",
  };
  if (gas) tx.gas = gas;
  if (gasPrice) tx.gasPrice = gasPrice;

  // Web3Auth often signs, broadcasts, and then never hands the hash back.
  // Watch the chain for this exact nonce at the same time, and continue
  // as soon as either side has it.
  const gate = { stop: false };
  const chainP = findMined(from, call.address, data, Number(nonce), () => gate.stop);
  const walletP = request({ method: "eth_sendTransaction", params: [tx] })
    .then((h) => ({ src: "wallet" as const, h }))
    .catch((err) => ({ src: "error" as const, err }));
  const timeoutP = sleep(SIGN_MS).then(() => ({ src: "timeout" as const }));

  const first = await Promise.race([walletP, chainP, timeoutP]);
  gate.stop = true;

  if (first.src === "chain") return first.h;
  if (first.src === "wallet") {
    if (typeof first.h === "string" && /^0x[0-9a-fA-F]{64}$/.test(first.h)) return first.h as `0x${string}`;
  }
  if (first.src === "error") {
    const friendly = friendlyTxError(first.err);
    if (/cancel/i.test(friendly.message)) throw friendly;
    const late = await Promise.race([chainP, sleep(8_000).then(() => null)]);
    if (late && late.src === "chain") return late.h;
    throw friendly;
  }
  const late = await Promise.race([chainP, sleep(1_000).then(() => null)]);
  if (late && late.src === "chain") return late.h;
  throw new Error("Your wallet didn't send the transaction back. If you approved it, wait a moment and try again.");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** The tx Web3Auth signed, found on a public node when the wallet keeps the hash. */
async function findMined(
  from: `0x${string}`,
  to: `0x${string}`,
  data: `0x${string}`,
  nonce: number,
  stopped: () => boolean,
): Promise<{ src: "chain"; h: `0x${string}` } | { src: "none" }> {
  const fromL = from.toLowerCase();
  const toL = to.toLowerCase();
  const dataL = data.toLowerCase();
  // Full blocks are the call providers reject with "request exceeds defined
  // limit". Look at the newest block only, a few times, and stop if the node
  // is already rate limiting. The wallet hash is the normal path.
  for (let attempt = 0; attempt < 4 && !stopped(); attempt++) {
    await sleep(4_000);
    if (stopped()) break;
    let tip: bigint;
    try {
      tip = await relay.getBlockNumber();
    } catch (err) {
      if (isRateLimited(err)) return { src: "none" };
      continue;
    }
    let block: Awaited<ReturnType<typeof relay.getBlock>>;
    try {
      block = await relay.getBlock({ blockNumber: tip, includeTransactions: true });
    } catch (err) {
      if (isRateLimited(err)) return { src: "none" };
      continue;
    }
    for (const tx of block.transactions) {
      if (typeof tx === "string" || tx.nonce !== nonce) continue;
      if (tx.from.toLowerCase() !== fromL) continue;
      if ((tx.to ?? "").toLowerCase() !== toL) continue;
      if (tx.input.toLowerCase() !== dataL) continue;
      return { src: "chain", h: tx.hash };
    }
  }
  return { src: "none" };
}

function isRateLimited(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return /rate limit|exceeds defined limit|-32005/i.test(msg);
}

/** Wait on the public node, and say so if it never lands. */
export async function waitForMined(hash: `0x${string}`, failureMessage: string): Promise<void> {
  try {
    const receipt = await relay.waitForTransactionReceipt({
      hash,
      confirmations: 1,
      timeout: 45_000,
      pollingInterval: 1_500,
    });
    if (receipt.status !== "success") throw new Error(failureMessage);
  } catch (err) {
    if (err instanceof Error && err.message === failureMessage) throw err;
    throw new Error(failureMessage);
  }
}
