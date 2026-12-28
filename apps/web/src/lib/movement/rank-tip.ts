import { MOVEMENT } from "@/lib/movement/config";

/** The player's own numbers, when they're on the board. */
export type TipStanding = { daysMoved: number; movedG: number; people: number };

const fmt = (n: number) => Math.ceil(n).toLocaleString("en-US");
/** Near enough to the next level that saying so helps: at most this much more than they've already moved. */
const CLOSE = 1;

/**
 * One tip after a proof, the way a friend who knows the board would say it.
 * Only says what the score really rewards (lib/movement/round-score.ts). A
 * different one each day; ones that don't fit this player are left out.
 */
export function rankTip(me: TipStanding | null, daysSoFar: number): string {
  const tips: string[] = [];
  const everyDay = !!me && daysSoFar > 1 && me.daysMoved >= daysSoFar;
  if (everyDay) {
    tips.push(`${daysSoFar} days in, and you've moved G$ every single one. That's the trick. Don't skip tomorrow.`);
  } else {
    tips.push(
      `Want to climb? Move a little G$ every day. Top up or cheer ${MOVEMENT.minG} G$ and today counts.`,
      "Most people miss this: a small top up every day beats one big one.",
    );
  }
  const next = me ? MOVEMENT.movedLevels.find((n) => n > me.movedG) : undefined;
  if (me && next && next - me.movedG <= Math.max(1_000, me.movedG * CLOSE)) {
    tips.push(`You're only ${fmt(next - me.movedG)} G$ away from the next level. One top up could do it.`);
  }
  if (!me || me.people < MOVEMENT.cheerPeople) {
    tips.push("Cheer someone you haven't cheered yet. Today counts, and your Cheers score goes up too.");
  }
  return tips[Math.max(0, daysSoFar - 1) % tips.length];
}
