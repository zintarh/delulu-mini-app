/** G$ Movement. Lagos time (UTC+1). Change the dates here for the next round. */

export const MOVEMENT = {
  name: "G$ Movement",
  /** Round 3: Monday 28 Dec 2026 00:00 Lagos. Round 1 was 5–11 Dec, round 2 14–25 Dec 2026. */
  startMs: Date.parse("2026-12-28T00:00:00+01:00"),
  /** Tuesday 12 Jan 2027, 00:00 Lagos: the last day is Monday 11 Jan. */
  endMs: Date.parse("2027-01-12T00:00:00+01:00"),
  /** Smallest top-up or cheer that counts, for everyone. No limit on how many. */
  minG: 100,
  /** Score out of 100 (lib/movement/round-score.ts). The board ranks by it and shows each part. */
  weights: { days: 40, moved: 30, cheers: 15, flame: 15 },
  /** G$ moved is scored in levels: each one reached is worth the same share of `weights.moved`. */
  movedLevels: [1_000, 5_000, 20_000, 50_000, 100_000, 250_000],
  /** Different people to cheer for the full `weights.cheers`. */
  cheerPeople: 10,
  /** Payout ceiling per player. Nobody more than $5. */
  capUsd: 5,
} as const;

export const LAGOS_OFFSET_MS = 3_600_000;

/** After a cheer: how to keep going. During the round one person can be cheered again and again. */
export function movementCheerAgainCopy(nowMs = Date.now()) {
  return movementPhase(nowMs) === "live"
    ? "Cheer as much as you like. New people grow your Cheers score."
    : "You can cheer as many cards as you want.";
}

/** After a top-up during the round. */
export function movementBoostAgainCopy() {
  return "Today counts on the board. Top up as much as you like, on every card you've joined.";
}

/** Amount sheet during the round. */
export function movementBoostFormCopy(balanceLabel: string) {
  return `${MOVEMENT.minG} G$ or more makes today count. More G$ takes you up the levels. You have ${balanceLabel} G$.`;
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

/** Lagos dates for the round, e.g. "Mon 28 Dec – Mon 11 Jan". */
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

/** "Days moved 40% · G$ moved 30% · …" — shown wherever the rules are. */
export function movementWeightsLabel() {
  const w = MOVEMENT.weights;
  return `Days moved ${w.days}% · G$ moved ${w.moved}% · Cheers ${w.cheers}% · Flame ${w.flame}%`;
}
