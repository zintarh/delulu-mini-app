import { MOVEMENT } from "@/lib/movement/config";

/** The player's own numbers, when they're on the board. */
export type TipStanding = { movedG: number; people: number };

const fmt = (n: number) => Math.ceil(n).toLocaleString("en-US");
/** Near enough to the next level that saying so helps: at most this much more than they've already moved. */
const CLOSE = 1;

/**
 * One tip after a proof, the way a friend who knows the board would say it.
 * Only says what the score really rewards (lib/movement/round-score.ts).
 * Started today's moves → how many are left. Otherwise a different one each
 * day; ones that don't fit this player are left out.
 */
export function rankTip(me: TipStanding | null, daysSoFar: number, movesToday = 0): string {
  const { movesPerDay, moveG } = MOVEMENT;
  const left = movesPerDay - movesToday;
  if (movesToday > 0 && left > 0) {
    return `${movesToday} ${movesToday === 1 ? "move" : "moves"} done today. ${left} more small ${left === 1 ? "one" : "ones"} and today is maxed out.`;
  }
  const tips = left <= 0
    ? [`${movesToday} moves today, that part is maxed out. Do the same tomorrow and watch your rank.`]
    : [
        `Don't drop it all at once. ${movesPerDay} top ups of ${moveG} G$ beat one of ${fmt(movesPerDay * moveG)}.`,
        `Here's the trick: every top up or cheer is a move, and ${movesPerDay} moves a day is what gets you up there.`,
      ];
  const next = me ? MOVEMENT.movedLevels.find((n) => n > me.movedG) : undefined;
  if (me && next && next - me.movedG <= Math.max(1_000, me.movedG * CLOSE)) {
    tips.push(`You're only ${fmt(next - me.movedG)} G$ away from the next level. One top up could do it.`);
  }
  if (!me || me.people < MOVEMENT.cheerPeople) {
    tips.push("Cheer someone you haven't cheered yet. It's a move, and your Cheers score goes up too.");
  }
  return tips[Math.max(0, daysSoFar - 1) % tips.length];
}
