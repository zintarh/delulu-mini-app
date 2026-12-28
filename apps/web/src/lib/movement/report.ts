import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { MOVEMENT, movementPhase, type MovementPhase } from "@/lib/movement/config";
import { movesOn, roundTotals } from "@/lib/movement/round-score";
import { roundBoard, type RoundBoard } from "@/lib/movement/round-board";
import { classifyActions, rankBoard, rankCombined, standingFor, type BoardRow, type ClassifiedAction, type MovementAction, type SkipReason } from "@/lib/movement/score";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

export type NamedRow = BoardRow & { username: string | null };

export type MovementFeedRow = {
  kind: "boost" | "cheer";
  wallet: string;
  username: string | null;
  counterparty: string | null;
  amount: number;
  at: string;
  tx: string;
  counted: boolean;
  reason: SkipReason | null;
};

export type Standing = NonNullable<ReturnType<typeof standingFor>>;

export type MovementView = {
  name: string;
  phase: MovementPhase;
  startMs: number;
  endMs: number;
  minG: number;
  syncing: boolean;
  overall: NamedRow[];
  boosters: NamedRow[];
  supporters: NamedRow[];
  me: { overall: Standing; boost: Standing; cheer: Standing } | null;
  totals: { moves: number; boosts: number; boostG: number; cheers: number; cheerG: number; senders: number };
  feed?: MovementFeedRow[];
  /** The public board: score out of 100 (lib/movement/round-board.ts). */
  board?: RoundBoard;
  /** The viewer's moves today, read fresh every time (the board itself is up to a minute old). */
  movesToday: number;
};

export function emptyMovementView(wallet: string | null): MovementView {
  const meWallet = wallet?.toLowerCase() ?? null;
  const none = standingFor([], meWallet);
  return {
    name: MOVEMENT.name,
    phase: movementPhase(),
    startMs: MOVEMENT.startMs,
    endMs: MOVEMENT.endMs,
    minG: MOVEMENT.minG,
    syncing: false,
    overall: [],
    boosters: [],
    supporters: [],
    me: meWallet && none ? { overall: none, boost: none, cheer: none } : null,
    totals: { moves: 0, boosts: 0, boostG: 0, cheers: 0, cheerG: 0, senders: 0 },
    movesToday: 0,
    feed: [],
  };
}

async function namesFor(admin: Admin, wallets: string[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const unique = [...new Set(wallets.map((w) => w.toLowerCase()))];
  if (!unique.length) return out;
  for (let i = 0; i < unique.length; i += 200) {
    const slice = unique.slice(i, i + 200);
    const { data } = await admin.from("profiles").select("address, username").in("address", slice);
    for (const row of data ?? []) {
      const address = String(row.address).toLowerCase();
      out.set(address, row.username ? String(row.username) : null);
    }
  }
  return out;
}

function nameRows(rows: BoardRow[], names: Map<string, string | null>, limit: number): NamedRow[] {
  return rows.slice(0, limit).map((r) => ({ ...r, username: names.get(r.wallet) ?? null }));
}

/** Every row of this round, a page at a time: the database returns at most 1,000 per read. */
async function roundRows(admin: Admin, table: "bingo_boosts" | "card_cheers", columns: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .gte("created_at", new Date(MOVEMENT.startMs).toISOString())
      .lt("created_at", new Date(MOVEMENT.endMs).toISOString())
      .order("created_at", { ascending: true })
      .order("tx_hash", { ascending: true })
      .range(from, from + 999);
    if (error) throw new Error(`[movement] ${table}: ${error.message}`);
    const rows = (data ?? []) as unknown as Record<string, unknown>[];
    out.push(...rows);
    if (rows.length < 1000) return out;
  }
}

async function loadBoosts(admin: Admin): Promise<MovementAction[]> {
  const rows = await roundRows(admin, "bingo_boosts", "wallet, attempt_id, amount, tx_hash, log_index, created_at");
  return rows.map((r) => ({
    kind: "boost" as const,
    wallet: String(r.wallet).toLowerCase(),
    counterparty: null,
    cardId: r.attempt_id ? String(r.attempt_id) : null,
    amount: Number(r.amount),
    atMs: Date.parse(String(r.created_at)),
    tx: String(r.tx_hash),
    logIndex: Number(r.log_index ?? 0),
  }));
}

async function loadCheers(admin: Admin): Promise<MovementAction[]> {
  const rows = await roundRows(admin, "card_cheers", "from_wallet, to_wallet, amount, tx_hash, created_at");
  return rows.map((r) => ({
    kind: "cheer" as const,
    wallet: String(r.from_wallet).toLowerCase(),
    counterparty: String(r.to_wallet).toLowerCase(),
    cardId: null,
    amount: Number(r.amount),
    atMs: Date.parse(String(r.created_at)),
    tx: String(r.tx_hash),
    logIndex: 0,
  }));
}

export async function movementView(admin: Admin, wallet: string | null, opts: { feed?: boolean; syncing?: boolean } = {}): Promise<MovementView> {
  const [boosts, cheers] = await Promise.all([loadBoosts(admin), loadCheers(admin)]);
  const classified = classifyActions([...boosts, ...cheers]);
  const board = await roundBoard(admin, classified, wallet).catch((e) => {
    console.error("[movement] board", e);
    return undefined;
  });
  const overall = rankCombined(classified);
  const boosters = rankBoard(classified, "boost");
  const supporters = rankBoard(classified, "cheer");
  const meWallet = wallet?.toLowerCase() ?? null;
  const feedRows: ClassifiedAction[] = opts.feed
    ? classified.slice().sort((a, b) => b.atMs - a.atMs || b.logIndex - a.logIndex).slice(0, 80)
    : [];
  const namedWallets = [
    ...overall.slice(0, 50).map((r) => r.wallet),
    ...boosters.slice(0, 50).map((r) => r.wallet),
    ...supporters.slice(0, 50).map((r) => r.wallet),
    ...feedRows.flatMap((r) => [r.wallet, r.counterparty].filter((x): x is string => !!x)),
    ...(meWallet ? [meWallet] : []),
  ];
  const names = await namesFor(admin, namedWallets);
  const counted = classified.filter((a) => a.counted);
  const senders = new Set(counted.map((a) => a.wallet));
  const of = (kind: "boost" | "cheer") => counted.filter((a) => a.kind === kind);

  return {
    name: MOVEMENT.name,
    phase: movementPhase(),
    startMs: MOVEMENT.startMs,
    endMs: MOVEMENT.endMs,
    minG: MOVEMENT.minG,
    syncing: opts.syncing ?? false,
    overall: nameRows(overall, names, 50),
    boosters: nameRows(boosters, names, 50),
    supporters: nameRows(supporters, names, 50),
    me: meWallet
      ? {
          overall: standingFor(overall, meWallet)!,
          boost: standingFor(boosters, meWallet)!,
          cheer: standingFor(supporters, meWallet)!,
        }
      : null,
    totals: {
      moves: counted.length,
      boosts: of("boost").length,
      boostG: of("boost").reduce((n, a) => n + a.amount, 0),
      cheers: of("cheer").length,
      cheerG: of("cheer").reduce((n, a) => n + a.amount, 0),
      senders: senders.size,
    },
    board,
    movesToday: meWallet ? movesOn(roundTotals(classified.filter((a) => a.wallet === meWallet)).get(meWallet)) : 0,
    feed: opts.feed
      ? feedRows.map((r) => ({
          kind: r.kind,
          wallet: r.wallet,
          username: names.get(r.wallet) ?? null,
          counterparty: r.counterparty,
          amount: r.amount,
          at: new Date(r.atMs).toISOString(),
          tx: r.tx,
          counted: r.counted,
          reason: r.reason,
        }))
      : undefined,
  };
}
