/** G$ Movement. Lagos time (UTC+1). Change the dates here for the next round. */

export const MOVEMENT = {
  name: "G$ Movement",
  /** Round 3: Monday 28 Dec 2026 00:00 Lagos. Round 1 was 5–11 Dec, round 2 14–25 Dec 2026. */
  startMs: Date.parse("2026-12-28T00:00:00+01:00"),
  /** Thursday 7 Jan 2027, 00:00 Lagos: the last day is Wednesday 6 Jan. */
  endMs: Date.parse("2027-01-07T00:00:00+01:00"),
  /**
   * What the rules say one move is. New players can send from 100 G$ in their first days
   * and those count too (moveMinFor in lib/bingo/cheers.ts sets who can send what), so the
   * score itself accepts anything from `minG`.
   */
  moveG: 500,
  minG: 100,
  /** Score out of 100 (lib/movement/round-score.ts). The board ranks by it and shows each part. */
  weights: { moves: 50, moved: 30, cheers: 10, flame: 10 },
  /** Moves (top-ups or cheers) a day for the full `weights.moves`. More than this still adds to G$ moved. */
  movesPerDay: 5,
  /** G$ moved is scored in levels: each one reached is worth the same share of `weights.moved`. */
  movedLevels: [1_000, 5_000, 20_000, 50_000, 100_000, 250_000],
  /** Different people to cheer for the full `weights.cheers`. */
  cheerPeople: 10,
  /** Payout ceiling per player. Nobody more than $5. */
  capUsd: 5,
} as const;

export const LAGOS_OFFSET_MS = 3_600_000;

/** After a cheer: other cards are still open today. */
export function movementCheerAgainCopy() {
  return "You can cheer as many cards as you want.";
}

/** After a top-up during the round. */
export function movementBoostAgainCopy() {
  return `Every top up is a move. ${MOVEMENT.movesPerDay} moves a day gets you the most.`;
}

/** Amount sheet during the round. */
export function movementBoostFormCopy(minG: number, balanceLabel: string) {
  return `Every top up from ${minG} G$ is a move. Split it: ${MOVEMENT.movesPerDay} moves a day gets you the most. You have ${balanceLabel} G$.`;
}

export type MovementPhase = "before" | "live" | "after";

export function movementPhase(nowMs = Date.now()): MovementPhase {
  if (nowMs < MOVEMENT.startMs) return "before";
  if (nowMs >= MOVEMENT.endMs) return "after";
  return "live";
}

/** Public board, rank tiles, and prize copy are G$ Movement until the week ends. */
export function movementIsContest(nowMs = Date.now()): boolean {
  return movementPhase(nowMs) !== "after";
}

/** Lagos calendar day, YYYY-MM-DD. */
export function lagosDayKey(ms: number): string {
  return new Date(ms + LAGOS_OFFSET_MS).toISOString().slice(0, 10);
}

/** Lagos dates for the round, e.g. "Mon 28 Dec – Wed 6 Jan". */
export function movementDates() {
  const opts: Intl.DateTimeFormatOptions = { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Lagos" };
  const start = new Date(MOVEMENT.startMs).toLocaleDateString("en-GB", opts);
  // endMs is the first moment after the round: show the last day that counts.
  const end = new Date(MOVEMENT.endMs - 1).toLocaleDateString("en-GB", opts);
  return { start, end, range: `${start} – ${end}` };
}

export function movementCountdown(nowMs = Date.now()): { label: string; ms: number } {
  const phase = movementPhase(nowMs);
  const target = phase === "before" ? MOVEMENT.startMs : MOVEMENT.endMs;
  const ms = Math.max(0, target - nowMs);
  const totalMin = Math.floor(ms / 60_000);
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin - days * 60 * 24) / 60);
  const mins = totalMin - days * 60 * 24 - hours * 60;
  const label = days > 0 ? `${days}d ${hours}h` : hours > 0 ? `${hours}h ${mins}m` : `${mins}m`;
  return { label, ms };
}

/** "5 moves a day 50% · G$ moved 30% · …" — shown wherever the rules are. */
export function movementWeightsLabel() {
  const w = MOVEMENT.weights;
  return `${MOVEMENT.movesPerDay} moves a day ${w.moves}% · G$ moved ${w.moved}% · Cheers ${w.cheers}% · Flame ${w.flame}%`;
}
