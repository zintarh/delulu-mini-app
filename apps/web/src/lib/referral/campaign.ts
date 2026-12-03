/**
 * Referral rounds — the single switch for referrals.
 *
 * Referrals run in weekly rounds, two per 2-week epoch. Each round has a
 * reward per referral and a number of spots (set from the admin): once a
 * round's spots are taken, no more referrals are credited until the next
 * round (evaluate.ts). Friends who qualify while it's full are credited when
 * the next round opens, first come first served. Outside every round nothing is credited and the invite link
 * is hidden; sign-ups through a link keep working, they just earn nothing.
 *
 * Only friends who signed up on/after the first round's start count (no
 * leftovers from the old Sep campaign). A credit is paid at the reward of the
 * round it was earned in — also after that round ends (payout.ts).
 *
 * To plan the next epoch: add its two rounds below (Lagos midnights) and deploy.
 *
 * Shared by server (evaluate/payout/gift) and client (Rewards card,
 * /referrals), so keep it free of server-only imports.
 */
export type ReferralRound = {
  /** Inclusive start, Lagos midnight. */
  start: string;
  /** Exclusive end, Lagos midnight (7 days later). */
  end: string;
  /** G$ per counted referral in this round, in total (what the app advertises). */
  reward: number;
  /**
   * Paid when the friend qualifies; the rest of `reward` follows once they've
   * shown up 3 days in a row (lib/referral/streak.ts). Unset = all at once.
   */
  firstPayment?: number;
  /**
   * Days after the credit the friend has to finish the 3 days in a row, or
   * the bonus isn't paid. Unset = no deadline (round 1).
   */
  streakWindowDays?: number;
  /** Total G$ this round may pay out (reward × referrals). */
  budget: number;
  /**
   * Referral spots this round — how many friends can be credited. The admin
   * can change it per round (referral_round_slots, lib/referral/slots.ts);
   * this is the default when they haven't.
   */
  slots?: number;
};

/**
 * GoodBuilders Season 2: six 2-week epochs from Tue 17 Nov 2026, each ending on
 * a Tuesday demo day (1 Dec, 15 Dec, 29 Dec, 12 Jan, 26 Jan, 9 Feb). Referrals
 * run weekly inside them — two rounds per epoch, Tuesday to Tuesday (Lagos
 * midnight). Round 1 (17 Nov): 7,000 = 4,000 on qualify + 3,000 after 3 days
 * in a row. Round 2 (24 Nov): 2,630 G$, about $0.30, all at once.
 * From round 3 (Tue 1 Dec, switched on 3 Dec): 3,000 = 1,000 when the friend
 * qualifies + 2,000 once they show up 3 days in a row within 7 days
 * (lib/referral/streak.ts). Credits from 1–3 Dec already paid 2,630 get the
 * remaining 370 at the streak (streakBonusFor).
 * Paid at once, only 3 of 46 friends came back on 3+ days; with the split,
 * 8 of 17 kept the streak. Spots per round are set from the admin; `slots`
 * is the default.
 */
export const SEASON_START_LAGOS = "2026-11-17";
export const EPOCH_COUNT = 6;

const lagosMidnightIso = (dateUtcMs: number) => `${new Date(dateUtcMs).toISOString().slice(0, 10)}T00:00:00+01:00`;
const seasonDay = (days: number) => Date.parse(`${SEASON_START_LAGOS}T00:00:00Z`) + days * 86_400_000;

/**
 * Default referral spots per week — ONE shared pool for everyone referring
 * (not per person): every referrer sees the same "N of M spots left" go down
 * as anyone's friends count. A ramp: start small while the season is
 * young (competitors are small too), grow toward the season target. Each week
 * can be changed from the admin (Referrals → Referral spots).
 */
export const DEFAULT_WEEKLY_SPOTS = [50, 50, 100, 100, 125, 125, 150, 150, 175, 175, 200, 200];

/** About $0.30. 5,000 G$ was about $0.57, so 2,630 G$ is 0.30 / 0.57 of that. Round 2. */
export const REFERRAL_REWARD_G = 2_630;
/** From round 3 (Tue 1 Dec 2026): 3,000 in two parts, most of it for friends who stay. */
export const REFERRAL_SPLIT_FROM_ROUND = 2;
export const REFERRAL_SPLIT = { reward: 3_000, firstPayment: 1_000, streakWindowDays: 7 } as const;

export const REFERRAL_ROUNDS: ReferralRound[] = Array.from({ length: EPOCH_COUNT * 2 }, (_, i) => ({
  start: lagosMidnightIso(seasonDay(i * 7)),
  end: lagosMidnightIso(seasonDay((i + 1) * 7)),
  ...(i === 0 ? { reward: 7_000, firstPayment: 4_000 } : i < REFERRAL_SPLIT_FROM_ROUND ? { reward: REFERRAL_REWARD_G } : { ...REFERRAL_SPLIT }),
  budget: 50_000,
  slots: DEFAULT_WEEKLY_SPOTS[i] ?? 100,
}));

/** Per-epoch goals the Season dashboard measures against (G$ circulation is editable from the admin). */
export const DEFAULT_EPOCH_CIRCULATION_TARGET = 1_000_000;
export const WEEK2_RETENTION_TARGET = 0.1;

/** The six epochs: two referral rounds each, ending on demo day. */
export type SeasonEpoch = { number: number; start: string; end: string; demoDay: string; rounds: [ReferralRound, ReferralRound] };
export const SEASON_EPOCHS: SeasonEpoch[] = Array.from({ length: EPOCH_COUNT }, (_, e) => ({
  number: e + 1,
  start: REFERRAL_ROUNDS[e * 2].start,
  end: REFERRAL_ROUNDS[e * 2 + 1].end,
  demoDay: REFERRAL_ROUNDS[e * 2 + 1].end.slice(0, 10),
  rounds: [REFERRAL_ROUNDS[e * 2], REFERRAL_ROUNDS[e * 2 + 1]],
}));

/** Previous programme (Sep 11 → 29 2026, 6,000 G$ each) is closed for good. */
const SERIES_START_MS = Math.min(...REFERRAL_ROUNDS.map((r) => Date.parse(r.start)));

/** The round running at `now`, if any. */
export function currentReferralRound(now: Date = new Date()): ReferralRound | null {
  const t = now.getTime();
  return REFERRAL_ROUNDS.find((r) => t >= Date.parse(r.start) && t < Date.parse(r.end)) ?? null;
}

/** The round a timestamp (a credit) falls in, if any. */
export function referralRoundAt(iso: string | null | undefined): ReferralRound | null {
  if (!iso) return null;
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return null;
  return REFERRAL_ROUNDS.find((r) => t >= Date.parse(r.start) && t < Date.parse(r.end)) ?? null;
}

/** What the first payment is (the rest is the 3-day bonus). */
export function roundFirstPayment(round: ReferralRound): number {
  return Math.min(round.reward, round.firstPayment ?? round.reward);
}

/**
 * The 3-day bonus still owed on a credit: the round's total minus what its
 * first payment actually paid. A credit paid before its round switched to
 * the split (1–3 Dec, 2,630 at once) gets only the rest of the 3,000.
 * `paidFirst` = the credit's gdollars_amount once sent (null = not paid yet).
 * Round 1 keeps its fixed 3,000 bonus.
 */
export function streakBonusFor(round: ReferralRound, paidFirst: number | null | undefined): number {
  const first = roundFirstPayment(round);
  const paid = round.streakWindowDays && paidFirst != null && paidFirst > first ? paidFirst : first;
  return Math.max(0, round.reward - paid);
}

/** Whether this round holds part of the reward back for the 3-day streak. */
export function roundHasStreakBonus(round: ReferralRound | null | undefined): boolean {
  return !!round && roundFirstPayment(round) < round.reward;
}

/** The running round, else the next one, else the last — for copy shown between rounds. */
export function referralRoundForCopy(now: Date = new Date()): ReferralRound {
  const t = now.getTime();
  return currentReferralRound(now) ?? REFERRAL_ROUNDS.find((r) => Date.parse(r.end) > t) ?? REFERRAL_ROUNDS[REFERRAL_ROUNDS.length - 1];
}

/** Max referrals a round can pay (budget ÷ reward). */
export function roundCapacity(round: ReferralRound): number {
  if (typeof round.slots === "number") return round.slots;
  return round.reward > 0 ? Math.floor(round.budget / round.reward) : 0;
}

/** Reward per referral right now (or the next/last round's, for copy shown between rounds). */
export function referralRewardNow(now: Date = new Date()): number {
  return referralRoundForCopy(now).reward;
}

/** @deprecated Use referralRewardNow() — rounds can pay different amounts. */
export const REFERRAL_GDOLLARS_REWARD = referralRewardNow();

/**
 * This week's spots are taken (26 Nov 2026). New credits wait until Wednesday
 * 2 Dec, Lagos midnight. The round after that opens on its own. Already-earned
 * rewards still pay.
 */
export const REFERRAL_PAUSE_UNTIL = "2026-12-02T00:00:00+01:00";
export const REFERRAL_PAUSE_COPY = "This week's referral target is met. Referrals continue Wednesday.";

export function isReferralPaused(now: Date = new Date()): boolean {
  return now.getTime() < Date.parse(REFERRAL_PAUSE_UNTIL);
}

/** Referrals are being credited right now. */
export function isReferralCampaignLive(now: Date = new Date()): boolean {
  return currentReferralRound(now) != null && !isReferralPaused(now);
}

/** The programme is finished — a weekly pause is not the end. */
export function isReferralCampaignOver(now: Date = new Date()): boolean {
  if (isReferralPaused(now)) return false;
  const t = now.getTime();
  return t >= Date.parse(REFERRAL_ROUNDS[REFERRAL_ROUNDS.length - 1].end);
}

/** Whether a timestamp (sign-up, credit) is within the round-based programme. */
export function isInCurrentReferralCampaign(iso: string | null | undefined): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return Number.isFinite(t) && t >= SERIES_START_MS;
}

/** When the running round ends: "today" / "tomorrow" / "Nov 24" (its last day, WAT). */
export function referralCampaignEndLabel(now: Date = new Date()): string {
  const round = currentReferralRound(now) ?? REFERRAL_ROUNDS[REFERRAL_ROUNDS.length - 1];
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);
  const lastDay = new Date(Date.parse(round.end) - 1);
  if (day(now) === day(lastDay)) return "today";
  if (day(new Date(now.getTime() + 24 * 60 * 60 * 1000)) === day(lastDay)) return "tomorrow";
  return new Intl.DateTimeFormat("en-US", { timeZone: "Africa/Lagos", month: "short", day: "numeric" }).format(lastDay);
}

/** The next round that hasn't started yet, if any. */
export function nextReferralRound(now: Date = new Date()): ReferralRound | null {
  const t = now.getTime();
  return REFERRAL_ROUNDS.find((r) => Date.parse(r.start) > t) ?? null;
}

/**
 * Where referrals stand: "live" (link works), "soon" (announced — everything
 * visible, link opens at the round start), or "off".
 */
export type ReferralPhase =
  | { phase: "live"; round: ReferralRound }
  | { phase: "soon"; round: ReferralRound }
  | { phase: "paused" }
  | { phase: "off" };

/** How far ahead an upcoming round is announced. */
const ANNOUNCE_MS = 36 * 60 * 60 * 1000;

export function referralPhase(now: Date = new Date()): ReferralPhase {
  if (isReferralPaused(now)) return { phase: "paused" };
  const live = currentReferralRound(now);
  if (live) return { phase: "live", round: live };
  const next = nextReferralRound(now);
  if (next && Date.parse(next.start) - now.getTime() <= ANNOUNCE_MS) return { phase: "soon", round: next };
  return { phase: "off" };
}

/** "tomorrow" / "today" / "Wed 25 Nov" for when a round opens (Lagos time). */
export function referralOpensLabel(round: ReferralRound, now: Date = new Date()): string {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(d);
  const start = new Date(round.start);
  if (day(now) === day(start)) return "today";
  if (day(new Date(now.getTime() + 24 * 60 * 60 * 1000)) === day(start)) return "tomorrow";
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Lagos", weekday: "short", day: "numeric", month: "short" }).format(start);
}
