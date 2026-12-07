/** G$ Movement Week. Lagos time (UTC+1). Change the dates here for the next week. */

export const MOVEMENT = {
  name: "G$ Movement Week",
  /** Saturday 5 Dec 2026, 00:00 Lagos. The week started today. */
  startMs: Date.parse("2026-12-05T00:00:00+01:00"),
  /** Saturday 12 Dec 2026, 00:00 Lagos. Seven days, including today. */
  endMs: Date.parse("2026-12-12T00:00:00+01:00"),
  minG: 500,
  /** Eligible boosts that count toward rank, per card, per Lagos day. */
  dailyBoostCap: 5,
  /** This week's payout ceiling. Nobody more than $5. */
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
  return `You can top up every card you've joined. First ${MOVEMENT.dailyBoostCap} today on each card of a ${movementMinLabel()} rank.`;
}

/** After a ranking top-up: how many of today's 5 on this card are still open. */
export function movementBoostRankedCopy(remainingToday: number) {
  if (remainingToday <= 0) {
    return `That's today's ${MOVEMENT.dailyBoostCap} ranking top-ups on this card. You can still top up — it stays on your stake, it just won't add more on the leaderboard today.`;
  }
  const left = remainingToday === 1 ? "1 ranking top-up left" : `${remainingToday} ranking top-ups left`;
  return `${left} on this card today. You can still top up.`;
}

/** After a top-up that did not rank because this card already used today's 5. */
export function movementBoostCappedCopy() {
  return `This top-up is on your card, but it won't add more on the leaderboard today — this card already used its ${MOVEMENT.dailyBoostCap} ranking top-ups. You can still top up this card, or any other card you've joined.`;
}

/** Amount sheet: how many ranking top-ups this card still has today. */
export function movementBoostFormCopy(remainingToday: number, balanceLabel: string) {
  if (remainingToday <= 0) {
    return `This card already used today's ${MOVEMENT.dailyBoostCap} ranking top-ups. You can still top up — it stays on your stake, it just won't add more on the leaderboard today. You have ${balanceLabel} G$.`;
  }
  return `A ${movementMinLabel()} ranks on Daily Boosts. ${remainingToday} of ${MOVEMENT.dailyBoostCap} ranking top-ups left on this card today. You can top up every card you've joined. You have ${balanceLabel} G$.`;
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
  const end = new Date(MOVEMENT.endMs).toLocaleDateString("en-GB", opts);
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
