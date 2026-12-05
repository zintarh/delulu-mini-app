import { MOVEMENT, lagosDayKey } from "@/lib/movement/config";

/** Fire on the board once they came back a second day. */
export const STREAK_HOT = 2;

export type MovementKind = "boost" | "cheer";

/** One confirmed on-chain boost or cheer. `counterparty` is who received the cheer. */
export type MovementAction = {
  kind: MovementKind;
  wallet: string;
  counterparty: string | null;
  /** Bingo card (attempt). Boost cap is per card per day, not per wallet. */
  cardId: string | null;
  amount: number;
  atMs: number;
  tx: string;
  logIndex: number;
};

export type SkipReason = "under_500" | "self_cheer" | "daily_cap";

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

const byTime = (a: MovementAction, b: MovementAction) =>
  a.atMs - b.atMs || a.logIndex - b.logIndex || a.tx.localeCompare(b.tx);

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
 * Which actions count.
 * Boosts: at least 500 G$ on your own card, first five per card per Lagos day.
 * They can top up every card they joined. Cheers: at least 500 G$ to someone
 * else's card, no daily cap. Cheering each other counts for both. Cheering
 * yourself does not.
 */
export function classifyActions(actions: readonly MovementAction[]): ClassifiedAction[] {
  const boosts = actions.filter((a) => a.kind === "boost").slice().sort(byTime);
  const used = new Map<string, number>();
  const boostOut: ClassifiedAction[] = [];
  for (const a of boosts) {
    const g = wholeG(a.amount);
    if (g < MOVEMENT.minG) {
      boostOut.push({ ...a, amount: g, counted: false, reason: "under_500" });
      continue;
    }
    const card = a.cardId?.toLowerCase() || a.tx.toLowerCase();
    const dayKey = `${a.wallet.toLowerCase()}:${card}:${lagosDayKey(a.atMs)}`;
    const n = used.get(dayKey) ?? 0;
    if (n >= MOVEMENT.dailyBoostCap) {
      boostOut.push({ ...a, amount: g, counted: false, reason: "daily_cap" });
      continue;
    }
    used.set(dayKey, n + 1);
    boostOut.push({ ...a, amount: g, counted: true, reason: null });
  }

  const cheers = actions.filter((a) => a.kind === "cheer").map((a): ClassifiedAction => {
    const g = wholeG(a.amount);
    const self = a.counterparty != null && a.counterparty.toLowerCase() === a.wallet.toLowerCase();
    if (self) return { ...a, amount: g, counted: false, reason: "self_cheer" };
    if (g < MOVEMENT.minG) return { ...a, amount: g, counted: false, reason: "under_500" };
    return { ...a, amount: g, counted: true, reason: null };
  });

  return [...boostOut, ...cheers];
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
  under_500: "Under the minimum of 500 G$",
  self_cheer: "Cheer on your own card",
  daily_cap: "Past the five daily boosts on this card",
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
