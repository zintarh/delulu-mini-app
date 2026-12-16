import { createPublicClient } from "viem";
import { celo } from "viem/chains";
import { celoTransport } from "@/lib/celo/transport";
import { FLOW_ABI, FLOW_COUNCIL, votedForDelulu } from "@/lib/flow-state";

const client = createPublicClient({
  chain: celo,
  transport: celoTransport(process.env.NEXT_PUBLIC_CELO_RPC_URL ?? process.env.CELO_RPC_URL ?? "https://forno.celo.org"),
});

/**
 * Has each wallet's vote on the Flow State council gone to Delulu (current or
 * earlier recipient address)? true / false, or null when the read failed.
 * One multicall per 200 wallets.
 */
export async function deluluVotes(wallets: string[]): Promise<Map<string, boolean | null>> {
  const out = new Map<string, boolean | null>();
  const list = [...new Set(wallets.map((w) => w.toLowerCase()))].filter((w) => /^0x[0-9a-f]{40}$/.test(w));
  for (let i = 0; i < list.length; i += 200) {
    const chunk = list.slice(i, i + 200);
    try {
      const res = await client.multicall({
        contracts: chunk.map((w) => ({ address: FLOW_COUNCIL, abi: FLOW_ABI, functionName: "getVotes", args: [w as `0x${string}`] }) as const),
        allowFailure: true,
      });
      res.forEach((r, j) => out.set(chunk[j], r.status === "success" ? votedForDelulu(r.result as readonly { recipient: string; amount: bigint }[]) : null));
    } catch {
      for (const w of chunk) out.set(w, null);
    }
  }
  return out;
}
