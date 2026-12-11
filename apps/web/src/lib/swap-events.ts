import { createPublicClient, type Hash } from "viem";
import { celo } from "viem/chains";
import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { celoTransport } from "@/lib/celo/transport";
import { UNISWAP_V3 } from "@/lib/buy-gd";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

export type SwapEventKind = "open" | "swap" | "fail";
const TOKENS = new Set(["celo", "usdt", "gd"]);
const TABLE = "wallet_swap_events";

export class SwapEventError extends Error {}

const reader = createPublicClient({ chain: celo, transport: celoTransport() });

function token(v: unknown): string | null {
  const s = String(v ?? "").toLowerCase();
  return TOKENS.has(s) ? s : null;
}

function amount(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Store one swap-sheet event. A "swap" only counts once Celo shows it: sent
 * by this wallet, to the Uniswap router, and succeeded.
 */
export async function recordSwapEvent(admin: Admin, wallet: string, body: Record<string, unknown>) {
  const kind = String(body.kind ?? "") as SwapEventKind;
  if (!["open", "swap", "fail"].includes(kind)) throw new SwapEventError("Unknown event.");
  const row: Record<string, unknown> = {
    wallet: wallet.toLowerCase(),
    kind,
    from_token: token(body.from),
    to_token: token(body.to),
    amount_in: amount(body.amountIn),
    amount_out: amount(body.amountOut),
  };

  if (kind === "swap") {
    const txHash = String(body.txHash ?? "").toLowerCase();
    if (!/^0x[0-9a-f]{64}$/.test(txHash)) throw new SwapEventError("Missing transaction.");
    const receipt = await reader.getTransactionReceipt({ hash: txHash as Hash }).catch(() => null);
    if (!receipt) throw new SwapEventError("Transaction not found yet.");
    if (receipt.status !== "success") throw new SwapEventError("That swap didn't succeed.");
    if (receipt.from.toLowerCase() !== row.wallet) throw new SwapEventError("Not your transaction.");
    if (receipt.to?.toLowerCase() !== UNISWAP_V3.swapRouter.toLowerCase()) throw new SwapEventError("Not a swap.");
    row.tx_hash = txHash;
  }
  if (kind === "fail") row.error = String(body.error ?? "").slice(0, 300) || null;

  const { error } = await admin.from(TABLE).insert(row);
  // Same swap reported twice → already counted.
  if (error && error.code !== "23505") throw error;
}

export type SwapReport = {
  days: number;
  tableReady: boolean;
  opened: number;
  swappers: number;
  swaps: number;
  failedPeople: number;
  failures: number;
  /** All-time unique wallets with a confirmed swap. */
  swappersAllTime: number;
  pairs: { pair: string; swaps: number; people: number; amountIn: number; fromToken: string }[];
  daily: { day: string; opened: number; swappers: number; swaps: number }[];
  topErrors: { error: string; count: number }[];
  recent: {
    at: string;
    wallet: string;
    username: string | null;
    kind: SwapEventKind;
    pair: string | null;
    amountIn: number | null;
    amountOut: number | null;
    txHash: string | null;
    error: string | null;
  }[];
};

const SYMBOL: Record<string, string> = { celo: "CELO", usdt: "USDT", gd: "G$" };
const pairOf = (from: string | null, to: string | null) =>
  from && to ? `${SYMBOL[from] ?? from} → ${SYMBOL[to] ?? to}` : null;

type Row = {
  wallet: string;
  kind: SwapEventKind;
  from_token: string | null;
  to_token: string | null;
  amount_in: number | string | null;
  amount_out: number | string | null;
  tx_hash: string | null;
  error: string | null;
  created_at: string;
};

export async function loadSwapReport(admin: Admin, days: number): Promise<SwapReport> {
  const since = new Date(Date.now() - days * 86_400_000).toISOString();
  const empty: SwapReport = {
    days,
    tableReady: false,
    opened: 0,
    swappers: 0,
    swaps: 0,
    failedPeople: 0,
    failures: 0,
    swappersAllTime: 0,
    pairs: [],
    daily: [],
    topErrors: [],
    recent: [],
  };

  const rows: Row[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from(TABLE)
      .select("wallet, kind, from_token, to_token, amount_in, amount_out, tx_hash, error, created_at")
      .gte("created_at", since)
      .order("created_at", { ascending: false })
      .range(from, from + 999);
    if (error) {
      // Table not created yet (migration not run).
      if (error.code === "42P01" || /does not exist|schema cache/i.test(error.message)) return empty;
      throw error;
    }
    rows.push(...((data ?? []) as Row[]));
    if (!data || data.length < 1000) break;
  }

  const { data: allSwaps } = await admin.from(TABLE).select("wallet").eq("kind", "swap").limit(100_000);
  const swappersAllTime = new Set((allSwaps ?? []).map((r: { wallet: string }) => r.wallet)).size;

  const uniq = (kind: SwapEventKind) => new Set(rows.filter((r) => r.kind === kind).map((r) => r.wallet)).size;
  const swapRows = rows.filter((r) => r.kind === "swap");
  const failRows = rows.filter((r) => r.kind === "fail");

  const pairMap = new Map<string, { swaps: number; people: Set<string>; amountIn: number; fromToken: string }>();
  for (const r of swapRows) {
    const p = pairOf(r.from_token, r.to_token) ?? "unknown";
    const cur = pairMap.get(p) ?? { swaps: 0, people: new Set<string>(), amountIn: 0, fromToken: SYMBOL[r.from_token ?? ""] ?? "" };
    cur.swaps += 1;
    cur.people.add(r.wallet);
    cur.amountIn += Number(r.amount_in) || 0;
    pairMap.set(p, cur);
  }

  const dayMap = new Map<string, { opened: Set<string>; swappers: Set<string>; swaps: number }>();
  for (const r of rows) {
    const d = r.created_at.slice(0, 10);
    const cur = dayMap.get(d) ?? { opened: new Set<string>(), swappers: new Set<string>(), swaps: 0 };
    if (r.kind === "open") cur.opened.add(r.wallet);
    if (r.kind === "swap") {
      cur.swappers.add(r.wallet);
      cur.swaps += 1;
    }
    dayMap.set(d, cur);
  }

  const errMap = new Map<string, number>();
  for (const r of failRows) {
    const e = (r.error ?? "unknown").slice(0, 140);
    errMap.set(e, (errMap.get(e) ?? 0) + 1);
  }

  const recentRows = rows.filter((r) => r.kind !== "open").slice(0, 40);
  const wallets = [...new Set(recentRows.map((r) => r.wallet))];
  const names = new Map<string, string | null>();
  if (wallets.length) {
    const { data } = await admin.from("profiles").select("address, username").in("address", wallets);
    for (const p of (data ?? []) as { address: string; username: string | null }[]) names.set(p.address.toLowerCase(), p.username);
  }

  return {
    days,
    tableReady: true,
    opened: uniq("open"),
    swappers: uniq("swap"),
    swaps: swapRows.length,
    failedPeople: uniq("fail"),
    failures: failRows.length,
    swappersAllTime,
    pairs: [...pairMap.entries()]
      .map(([pair, v]) => ({ pair, swaps: v.swaps, people: v.people.size, amountIn: v.amountIn, fromToken: v.fromToken }))
      .sort((a, b) => b.swaps - a.swaps),
    daily: [...dayMap.entries()]
      .map(([day, v]) => ({ day, opened: v.opened.size, swappers: v.swappers.size, swaps: v.swaps }))
      .sort((a, b) => (a.day < b.day ? 1 : -1)),
    topErrors: [...errMap.entries()].map(([error, count]) => ({ error, count })).sort((a, b) => b.count - a.count).slice(0, 8),
    recent: recentRows.map((r) => ({
      at: r.created_at,
      wallet: r.wallet,
      username: names.get(r.wallet) ?? null,
      kind: r.kind,
      pair: pairOf(r.from_token, r.to_token),
      amountIn: r.amount_in == null ? null : Number(r.amount_in),
      amountOut: r.amount_out == null ? null : Number(r.amount_out),
      txHash: r.tx_hash,
      error: r.error,
    })),
  };
}
