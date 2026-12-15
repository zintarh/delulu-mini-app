/**
 * Rank change since the start of the Lagos day, for the board's green ▲ / red ▼.
 * Kept in app_settings ("movement_rank_snapshot"): `base` = ranks when the day
 * began (the last ranks seen the day before), `ranks` = the latest ranks.
 */
export type RankSnapshot = { startMs: number; day: string; base: Record<string, number>; ranks: Record<string, number> };

/**
 * The snapshot to keep after this board, and whether it changed.
 * New day: yesterday's last ranks become today's base. First time this round: today starts from now.
 */
export function nextSnapshot(prev: RankSnapshot | null, startMs: number, day: string, ranks: Record<string, number>): { snap: RankSnapshot; changed: boolean } {
  if (!prev || prev.startMs !== startMs) return { snap: { startMs, day, base: ranks, ranks }, changed: true };
  if (prev.day !== day) return { snap: { startMs, day, base: prev.ranks, ranks }, changed: true };
  const same = Object.keys(ranks).length === Object.keys(prev.ranks).length && Object.entries(ranks).every(([w, r]) => prev.ranks[w] === r);
  return { snap: same ? prev : { ...prev, ranks }, changed: !same };
}

/** Places moved since the day began: positive = up, negative = down, 0 = same, null = new on the board today. */
export function rankMove(base: Record<string, number>, wallet: string, rank: number): number | null {
  const was = base[wallet];
  return was == null ? null : was - rank;
}
