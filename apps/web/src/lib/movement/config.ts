/** G$ Movement. Lagos time (UTC+1). Change the dates here for the next round. */

export const MOVEMENT = {
  name: "G$ Movement",
  /** Round 2: from Monday 14 Dec 2026 00:00 Lagos. Ranked by the score in round-score.ts. Round 1 was 5–11 Dec. */
  startMs: Date.parse("2026-12-14T00:00:00+01:00"),
  /**
   * Saturday 26 Dec 2026, 00:00 Lagos: the last day is Friday 25 Dec (Christmas).
   * Extended on 21 Dec from Sunday 20 Dec, so winners are paid by the end of the week.
   */
  endMs: Date.parse("2026-12-26T00:00:00+01:00"),
  minG: 500,
  /** Eligible boosts that count toward rank, per card, per Lagos day. */
  dailyBoostCap: 5,
  /** Round 2 ranks by points from kept days; cheers are a gift, they no longer rank. */
  cheersRank: false,
  /**
   * Round 2 score out of 100: top-ups 50%, points 25%, flame 25%
   * (lib/movement/round-score.ts). The board ranks by it and shows each part.
   */
  weights: { topUps: 50, points: 25, flame: 25 },
  /** Payout ceiling per player. Nobody more than $5. */
  capUsd: 5,
} as const;

export const LAGOS_OFFSET_MS = 3_600_000;

/** User-facing floor, e.g. "minimum of 500 G$". */
export function movementMinLabel() {
  return `minimum of ${MOVEMENT.minG.toLocaleString("en-US")} G$`;
}

/** After a cheer: other cards still count. */
export function movementCheerAgainCopy() {
  return "You can cheer as many cards as you want.";
}

/** Success screen after a cheer: send them to the next card. */
export function movementCheerNextCopy() {
  return `${movementCheerAgainCopy()} Pick another card.`;
}

/**
 * After a top-up that ranked. They can top up every card they joined. Ranking
 * cap is the first five of a minimum of 500 G$ today, on each card.
 */
export function movementBoostAgainCopy() {
  return "Your stake is higher, so every day you keep earns more points. You can top up every card you've joined.";
}

/** After a ranking top-up: how many of today's 5 on this card are still open. */
export function movementBoostRankedCopy(remainingToday: number) {
  void remainingToday;
  return movementBoostAgainCopy();
}

/** After a top-up that did not rank because this card already used today's 5. */
export function movementBoostCappedCopy() {
  return movementBoostAgainCopy();
}

/** Amount sheet: how many ranking top-ups this card still has today. */
export function movementBoostFormCopy(remainingToday: number, balanceLabel: string) {
  void remainingToday;
  return `A bigger stake earns more points every day you keep. You can top up every card you've joined. You have ${balanceLabel} G$.`;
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

/** Inclusive start / exclusive end of the Lagos day containing `ms`. */
export function lagosDayBounds(ms = Date.now()) {
  const startMs = Date.parse(`${lagosDayKey(ms)}T00:00:00+01:00`);
  const endMs = startMs + 86_400_000;
  return { startMs, endMs, startIso: new Date(startMs).toISOString(), endIso: new Date(endMs).toISOString() };
}

/** Lagos dates for the week, e.g. "Sat 5 Dec – Sat 12 Dec". */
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

/** "Top ups 50% · Points 25% · Flame 25%" — shown wherever the rules are. */
export function movementWeightsLabel() {
  const w = MOVEMENT.weights;
  return `Top ups ${w.topUps}% · Points ${w.points}% · Flame ${w.flame}%`;
}
