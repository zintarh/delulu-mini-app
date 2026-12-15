import { createPublicClient, formatUnits } from "viem";
import { celo } from "viem/chains";
import { celoTransport } from "@/lib/celo/transport";
import { getForfeitMarketAddress } from "@/lib/constant";
import { BOOST_ABI } from "@/lib/bingo/boost";
import type { getSupabaseAdmin } from "@/lib/push/supabase";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

const client = createPublicClient({
  chain: celo,
  transport: celoTransport(process.env.NEXT_PUBLIC_CELO_RPC_URL ?? process.env.CELO_RPC_URL ?? "https://forno.celo.org"),
});

const BOOSTED = BOOST_ABI.find((x) => x.type === "event" && x.name === "CommitmentBoosted")!;
const CHUNK = 5_000n;

export type BoostRow = {
  attempt_id: string;
  wallet: string;
  commitment_id: number;
  slot_index: number;
  amount: number;
  tx_hash: string;
  log_index: number;
  created_at: string;
};

export type ReconcileResult = { fromBlock: string; toBlock: string; onChain: number; missing: number; saved: number; noCard: number; rows: BoostRow[] };

/**
 * Top-ups the contract accepted but the app never saved (the player closed
 * the app, or lost signal, before POST /api/bingo/attempts/[id]/boost ran).
 * Reads CommitmentBoosted from our ForfeitMarket and adds whatever
 * bingo_boosts lacks, dated at the block so day counts stay right.
 * Same row shape and same unique key (tx_hash, log_index) as the route, so
 * running it twice, or alongside the route, never doubles a top-up.
 */
export async function reconcileBoosts(
  admin: Admin,
  opts: { lookbackBlocks?: bigint; fromBlock?: bigint; toBlock?: bigint; dryRun?: boolean } = {},
): Promise<ReconcileResult> {
  const head = opts.toBlock ?? (await client.getBlockNumber());
  const from = opts.fromBlock ?? (head > (opts.lookbackBlocks ?? 10_800n) ? head - (opts.lookbackBlocks ?? 10_800n) : 0n);
  const market = getForfeitMarketAddress();

  const logs = [];
  for (let start = from; start <= head; start += CHUNK) {
    const end = start + CHUNK - 1n > head ? head : start + CHUNK - 1n;
    logs.push(...(await client.getLogs({ address: market, event: BOOSTED, fromBlock: start, toBlock: end })));
  }
  const base: Omit<ReconcileResult, "rows"> = { fromBlock: from.toString(), toBlock: head.toString(), onChain: logs.length, missing: 0, saved: 0, noCard: 0 };
  if (!logs.length) return { ...base, rows: [] };

  // Which of these are already saved.
  const hashes = [...new Set(logs.map((l) => l.transactionHash.toLowerCase()))];
  const have = new Set<string>();
  for (let i = 0; i < hashes.length; i += 200) {
    const { data, error } = await admin.from("bingo_boosts").select("tx_hash, log_index").in("tx_hash", hashes.slice(i, i + 200));
    if (error) throw new Error(`[boost-reconcile] read saved: ${error.message}`);
    for (const r of data ?? []) have.add(`${String(r.tx_hash).toLowerCase()}:${r.log_index}`);
  }
  const missing = logs.filter((l) => !have.has(`${l.transactionHash.toLowerCase()}:${l.logIndex}`));
  base.missing = missing.length;
  if (!missing.length) return { ...base, rows: [] };

  // The Bingo card each top-up belongs to: same commitment, same player.
  const ids = [...new Set(missing.map((l) => Number(l.args.commitmentId)))];
  const { data: attempts, error: aErr } = await admin.from("bingo_attempts").select("id, wallet, forfeit_commitment_id").in("forfeit_commitment_id", ids);
  if (aErr) throw new Error(`[boost-reconcile] read cards: ${aErr.message}`);
  const card = new Map((attempts ?? []).map((a) => [`${a.forfeit_commitment_id}:${String(a.wallet).toLowerCase()}`, String(a.id)]));

  const times = new Map<bigint, string>();
  const rows: BoostRow[] = [];
  for (const l of missing) {
    const wallet = l.args.creator!.toLowerCase();
    const attemptId = card.get(`${Number(l.args.commitmentId)}:${wallet}`);
    if (!attemptId) {
      base.noCard++;
      continue;
    }
    if (!times.has(l.blockNumber)) {
      const b = await client.getBlock({ blockNumber: l.blockNumber });
      times.set(l.blockNumber, new Date(Number(b.timestamp) * 1000).toISOString());
    }
    rows.push({
      attempt_id: attemptId,
      wallet,
      commitment_id: Number(l.args.commitmentId),
      slot_index: Number(l.args.periodIndex),
      amount: Number(formatUnits(l.args.amount!, 18)),
      tx_hash: l.transactionHash.toLowerCase(),
      log_index: Number(l.logIndex),
      created_at: times.get(l.blockNumber)!,
    });
  }
  if (rows.length && !opts.dryRun) {
    const { error } = await admin.from("bingo_boosts").upsert(rows, { onConflict: "tx_hash,log_index", ignoreDuplicates: true });
    if (error) throw new Error(`[boost-reconcile] save: ${error.message}`);
    base.saved = rows.length;
  }
  return { ...base, rows };
}
