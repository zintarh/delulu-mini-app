import { MOVEMENT, lagosDayKey } from "@/lib/movement/config";

/** Fire on the board once they came back a second day. */
export const STREAK_HOT = 2;

export type MovementKind = "boost" | "cheer";

/** One confirmed on-chain boost or cheer. `counterparty` is who received the cheer. */
export type MovementAction = {
  kind: MovementKind;
  wallet: string;
  counterparty: string | null;
  /** Bingo card (attempt). */
  cardId: string | null;
  amount: number;
  atMs: number;
  tx: string;
  logIndex: number;
};

export type SkipReason = "under_min" | "self_cheer";

export type ClassifiedAction = MovementAction & {
  counted: boolean;
  reason: SkipReason | null;
};

export type BoardRow = {
  wallet: string;
  rank: number;
  /** Eligible top-ups + cheers. Tie-break when G$ is the same. */
  count: number;
  /** Accumulated G$ from counted top-ups + cheers. This is the rank. */
  g: number;
  /** Distinct Lagos days they ranked. */
  days: number;
  /** Consecutive Lagos days ending today (yesterday still counts until midnight). */
  streak: number;
  boosts: number;
  cheers: number;
  boostG: number;
  cheerG: number;
};

function wholeG(amount: number): number {
  return Math.floor(amount);
}

function prevLagosDay(day: string): string {
  return lagosDayKey(Date.parse(`${day}T00:00:00+01:00`) - 86_400_000);
}

/**
 * Days in a row of a ranking top-up or cheer. Miss a day and it goes back to
 * zero. Today still open without a move yet keeps yesterday's streak.
 */
export function consecutiveStreak(dayKeys: Iterable<string>, nowMs = Date.now()): number {
  const set = dayKeys instanceof Set ? dayKeys : new Set(dayKeys);
  if (set.size === 0 || nowMs < MOVEMENT.startMs) return 0;
  const today = lagosDayKey(Math.min(nowMs, MOVEMENT.endMs - 1));
  const start = lagosDayKey(MOVEMENT.startMs);
  let cursor = today;
  if (!set.has(today)) {
    if (nowMs >= MOVEMENT.endMs) return 0;
    const yesterday = prevLagosDay(today);
    if (yesterday < start || !set.has(yesterday)) return 0;
    cursor = yesterday;
  }
  let n = 0;
  while (cursor >= start && set.has(cursor)) {
    n += 1;
    cursor = prevLagosDay(cursor);
  }
  return n;
}

/**
 * Which actions count: every top-up and every cheer of MOVEMENT.minG or more.
 * Top-ups have no limit; cheers are held to one per card per day when sent. Cheering yourself never counts.
 */
export function classifyActions(actions: readonly MovementAction[]): ClassifiedAction[] {
  return actions.map((a): ClassifiedAction => {
    const amount = wholeG(a.amount);
    const self = a.kind === "cheer" && a.counterparty?.toLowerCase() === a.wallet.toLowerCase();
    const reason: SkipReason | null = self ? "self_cheer" : amount < MOVEMENT.minG ? "under_min" : null;
    return { ...a, amount, counted: reason === null, reason };
  });
}

function tally(actions: readonly ClassifiedAction[], kind?: MovementKind, nowMs = Date.now()): BoardRow[] {
  const byWallet = new Map<string, { count: number; g: number; days: Set<string>; boosts: number; cheers: number; boostG: number; cheerG: number }>();
  for (const a of actions) {
    if (!a.counted) continue;
    if (kind && a.kind !== kind) continue;
    const wallet = a.wallet.toLowerCase();
    const row = byWallet.get(wallet) ?? { count: 0, g: 0, days: new Set<string>(), boosts: 0, cheers: 0, boostG: 0, cheerG: 0 };
    row.count += 1;
    row.g += a.amount;
    row.days.add(lagosDayKey(a.atMs));
    if (a.kind === "boost") {
      row.boosts += 1;
      row.boostG += a.amount;
    } else {
      row.cheers += 1;
      row.cheerG += a.amount;
    }
    byWallet.set(wallet, row);
  }
  return [...byWallet.entries()]
    .sort((a, b) => b[1].g - a[1].g || b[1].count - a[1].count || a[0].localeCompare(b[0]))
    .map(([wallet, v], i) => ({
      wallet,
      rank: i + 1,
      count: v.count,
      g: v.g,
      days: v.days.size,
      streak: consecutiveStreak(v.days, nowMs),
      boosts: v.boosts,
      cheers: v.cheers,
      boostG: v.boostG,
      cheerG: v.cheerG,
    }));
}

/** Rank by accumulated G$ of this kind, then by how many counted actions. */
export function rankBoard(actions: readonly ClassifiedAction[], kind: MovementKind, nowMs = Date.now()): BoardRow[] {
  return tally(actions, kind, nowMs);
}

/** Overall week rank: G$ from top-ups + cheers, added up. Times break a tie. */
export function rankCombined(actions: readonly ClassifiedAction[], nowMs = Date.now()): BoardRow[] {
  return tally(actions, undefined, nowMs);
}

const REASON_LABEL: Record<SkipReason, string> = {
  under_min: `Under ${MOVEMENT.minG} G$`,
  self_cheer: "Cheer on your own card",
};

export function skipLabel(reason: SkipReason | null): string | null {
  return reason ? REASON_LABEL[reason] : null;
}

export function standingFor(board: readonly BoardRow[], wallet: string | null | undefined) {
  if (!wallet) return null;
  const empty = { rank: null as number | null, count: 0, g: 0, days: 0, streak: 0, boosts: 0, cheers: 0, boostG: 0, cheerG: 0, above: null as BoardRow | null };
  const me = board.find((r) => r.wallet === wallet.toLowerCase()) ?? null;
  if (!me) return empty;
  const above = me.rank > 1 ? board[me.rank - 2] ?? null : null;
  return { rank: me.rank, count: me.count, g: me.g, days: me.days, streak: me.streak, boosts: me.boosts, cheers: me.cheers, boostG: me.boostG, cheerG: me.cheerG, above };
}
