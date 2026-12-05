import { createPublicClient, formatUnits, parseAbi, parseAbiItem } from "viem";
import { celo } from "viem/chains";
import { celoTransport } from "@/lib/celo/transport";
import { DELULU_CONTRACT_ADDRESS, GOODDOLLAR_ADDRESSES, getForfeitMarketAddress } from "@/lib/constant";
import { DELULU_CONTRACTS } from "@/lib/referral/partner-onchain";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { MOVEMENT } from "@/lib/movement/config";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

const READ_ABI = parseAbi([
  "function commitments(uint256) view returns (address creator, address token, uint256 stakeAmount, uint8 destinationType, address destinationAddr, uint8 cadence, uint64 periodSeconds, uint64 currentPeriodDeadline, uint32 currentPeriodIndex, uint32 totalPeriods, address verifier, bool active, bool cancelled)",
  "function delulus(uint256) view returns (uint256 id, address creator, address token, string contentHash, uint256 stakingDeadline, uint256 resolutionDeadline, uint256 totalSupportCollected, uint256 totalSupporters, uint256 milestoneCount, uint256 challengeId, uint256 points, bool isResolved, bool rewardClaimed)",
]);
const BOOST_EVENT = parseAbiItem(
  "event CommitmentBoosted(uint256 indexed commitmentId, uint32 indexed periodIndex, address indexed creator, uint256 amount, uint256 newStakeAmount)",
);
const TIP_EVENT = parseAbiItem(
  "event TipExecuted((uint256 deluluId, uint256 milestoneId, address tipper, uint256 amount, bool isScout, bool isGenesis, bool isFinisher) data)",
);
const TIP_POINTS_EVENT = parseAbiItem(
  "event TipPointsAwarded(uint256 indexed deluluId, address indexed creator, address indexed tipper, uint256 points, uint256 totalPoints)",
);

const CHUNK = 2_000n;
const G = GOODDOLLAR_ADDRESSES.mainnet.toLowerCase();

function marketAddress(): `0x${string}` {
  try {
    return getForfeitMarketAddress(celo.id);
  } catch {
    return DELULU_CONTRACTS.forfeitMarket as `0x${string}`;
  }
}

function client() {
  const rpc = process.env.NEXT_PUBLIC_CELO_RPC_URL ?? process.env.CELO_RPC_URL ?? process.env.NEXT_PUBLIC_RPC_URL ?? "https://forno.celo.org";
  return createPublicClient({ chain: celo, transport: celoTransport(rpc) });
}

type Row = {
  kind: "boost" | "tip";
  wallet: string;
  counterparty: string | null;
  amount: number;
  tx_hash: string;
  log_index: number;
  block_time: string;
};

/**
 * Read new CommitmentBoosted and TipExecuted logs since the last pass and
 * store them. Each call scans a limited number of block chunks so a page
 * load stays short; the cursor remembers where it stopped.
 */
export async function syncMovement(admin: Admin, opts: { maxChunks?: number } = {}): Promise<{ inserted: number; caughtUp: boolean; skipped?: string }> {
  const probe = await admin.from("movement_actions").select("tx_hash").limit(1);
  if (probe.error) throw new Error(`${probe.error.message} — run docs/migrations/20261205_movement.sql`);
  const now = Date.now();
  if (now < MOVEMENT.startMs) return { inserted: 0, caughtUp: true, skipped: "before" };
  const maxChunks = opts.maxChunks ?? 12;
  const pub = client();
  const head = await pub.getBlock();
  const startSec = BigInt(Math.floor(MOVEMENT.startMs / 1000));
  const { data: cursorRow } = await admin.from("movement_cursor").select("last_block").eq("id", 1).maybeSingle();
  let from = cursorRow?.last_block != null ? BigInt(cursorRow.last_block) + 1n : head.number - (head.timestamp - startSec) - 5_000n;
  if (from < 0n) from = 0n;
  if (from > head.number) return { inserted: 0, caughtUp: true };

  const market = marketAddress();
  const delulu = DELULU_CONTRACT_ADDRESS;
  const tokenCache = new Map<string, boolean>();
  const timeCache = new Map<string, number>();
  let inserted = 0;
  let scannedTo = from - 1n;
  let chunks = 0;

  const isG = async (key: string, read: () => Promise<string>) => {
    const hit = tokenCache.get(key);
    if (hit != null) return hit;
    const token = (await read()).toLowerCase();
    const ok = token === G;
    tokenCache.set(key, ok);
    return ok;
  };
  const blockTime = async (blockNumber: bigint) => {
    const k = blockNumber.toString();
    const hit = timeCache.get(k);
    if (hit != null) return hit;
    const block = await pub.getBlock({ blockNumber });
    const ms = Number(block.timestamp) * 1000;
    timeCache.set(k, ms);
    return ms;
  };

  for (let start = from; start <= head.number && chunks < maxChunks; start += CHUNK) {
    const end = start + CHUNK - 1n > head.number ? head.number : start + CHUNK - 1n;
    chunks += 1;
    const [boosts, tips, awards] = await Promise.all([
      pub.getLogs({ address: market, event: BOOST_EVENT, fromBlock: start, toBlock: end }),
      pub.getLogs({ address: delulu, event: TIP_EVENT, fromBlock: start, toBlock: end }),
      pub.getLogs({ address: delulu, event: TIP_POINTS_EVENT, fromBlock: start, toBlock: end }),
    ]);
    const owners = new Map<string, string>();
    for (const log of awards) {
      if (log.args.deluluId == null || !log.args.creator) continue;
      owners.set(`${log.transactionHash}:${log.args.deluluId}`, log.args.creator.toLowerCase());
    }
    const rows: Row[] = [];
    for (const log of boosts) {
      if (log.args.commitmentId == null || !log.args.creator || log.args.amount == null || !log.transactionHash) continue;
      const gToken = await isG(`c:${log.args.commitmentId}`, async () => {
        const c = await pub.readContract({ address: market, abi: READ_ABI, functionName: "commitments", args: [log.args.commitmentId!] });
        return c[1];
      });
      if (!gToken) continue;
      const ms = await blockTime(log.blockNumber);
      if (ms < MOVEMENT.startMs || ms >= MOVEMENT.endMs) continue;
      rows.push({
        kind: "boost",
        wallet: log.args.creator.toLowerCase(),
        counterparty: null,
        amount: Number(formatUnits(log.args.amount, 18)),
        tx_hash: log.transactionHash.toLowerCase(),
        log_index: log.logIndex,
        block_time: new Date(ms).toISOString(),
      });
    }
    for (const log of tips) {
      const data = log.args.data;
      if (!data || !log.transactionHash) continue;
      const gToken = await isG(`d:${data.deluluId}`, async () => {
        const d = await pub.readContract({ address: delulu, abi: READ_ABI, functionName: "delulus", args: [data.deluluId] });
        return d[2];
      });
      if (!gToken) continue;
      const ms = await blockTime(log.blockNumber);
      if (ms < MOVEMENT.startMs || ms >= MOVEMENT.endMs) continue;
      rows.push({
        kind: "tip",
        wallet: data.tipper.toLowerCase(),
        counterparty: owners.get(`${log.transactionHash}:${data.deluluId}`) ?? null,
        amount: Number(formatUnits(data.amount, 18)),
        tx_hash: log.transactionHash.toLowerCase(),
        log_index: log.logIndex,
        block_time: new Date(ms).toISOString(),
      });
    }
    if (rows.length) {
      const { error } = await admin.from("movement_actions").upsert(rows, { onConflict: "kind,tx_hash,log_index", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
      inserted += rows.length;
    }
    scannedTo = end;
  }

  if (scannedTo >= from) {
    const { error } = await admin.from("movement_cursor").upsert({ id: 1, last_block: Number(scannedTo), updated_at: new Date().toISOString() });
    if (error) throw new Error(error.message);
  }
  return { inserted, caughtUp: scannedTo >= head.number };
}
