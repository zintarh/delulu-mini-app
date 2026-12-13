import { createPublicClient } from "viem";
import { celo } from "viem/chains";
import { celoTransport } from "@/lib/celo/transport";
import { readIdentityStatus } from "@/lib/identity/status";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { reserveReward, processPayout } from "@/lib/rewards/ledger";
import { engineRewardId } from "@/lib/celo/reward-vault-payout";
import { sendPushAndNotification } from "@/lib/push/notify-recipients";
import {
  WEEK_TWO,
  lagosDay,
  stepsEarned,
  weekIndex,
  weekStartMs,
  weekTwoDedupeKey,
  weekTwoState,
  type WeekTwoState,
} from "@/lib/retention/week-two";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/** The rewards wallet also plays; it never earns a player bonus. */
const NEVER = new Set(["0x9d8a7a866af0eee89b45abbb4f1bc9c3698b33e4"]);

/** Every signed move a player makes: a photo, joining a card, a top-up, a cheer. */
const MOVES = [
  { table: "proof_image_fingerprints", col: "wallet", accepted: true },
  { table: "bingo_attempts", col: "wallet", accepted: false },
  { table: "bingo_boosts", col: "wallet", accepted: false },
  { table: "card_cheers", col: "from_wallet", accepted: false },
] as const;

const client = createPublicClient({
  chain: celo,
  transport: celoTransport(process.env.NEXT_PUBLIC_CELO_RPC_URL ?? process.env.CELO_RPC_URL ?? "https://forno.celo.org"),
});

/** Wallets (of `wallets`) with any move in [fromIso, toIso). */
async function movedIn(admin: Admin, wallets: string[], fromIso: string | null, toIso: string): Promise<Set<string>> {
  const out = new Set<string>();
  for (let i = 0; i < wallets.length; i += 100) {
    const chunk = wallets.slice(i, i + 100);
    for (const m of MOVES) {
      let q = admin.from(m.table).select(m.col).in(m.col, chunk).lt("created_at", toIso).limit(5000);
      if (fromIso) q = q.gte("created_at", fromIso);
      if (m.accepted) q = q.eq("status", "accepted");
      const { data, error } = await q;
      if (error) throw new Error(`[week-two] ${m.table}: ${error.message}`);
      for (const r of data ?? []) out.add(String((r as Record<string, unknown>)[m.col]).toLowerCase());
    }
  }
  return out;
}

/** Lagos days with an accepted photo, per wallet, in [fromMs, toMs). */
async function photoDays(admin: Admin, wallets: string[] | null, fromMs: number, toMs: number): Promise<Map<string, Set<string>>> {
  const out = new Map<string, Set<string>>();
  for (let from = 0; ; from += 1000) {
    let q = admin
      .from("proof_image_fingerprints")
      .select("wallet, created_at")
      .eq("status", "accepted")
      .gte("created_at", new Date(fromMs).toISOString())
      .lt("created_at", new Date(toMs).toISOString())
      .order("created_at", { ascending: true })
      .range(from, from + 999);
    if (wallets) q = q.in("wallet", wallets);
    const { data, error } = await q;
    if (error) throw new Error(`[week-two] photos: ${error.message}`);
    for (const r of data ?? []) {
      const w = String(r.wallet).toLowerCase();
      if (!out.has(w)) out.set(w, new Set());
      out.get(w)!.add(lagosDay(Date.parse(String(r.created_at))));
    }
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** When this wallet first moved on Delulu (ms), or null. */
export async function firstMoveMs(admin: Admin, wallet: string): Promise<number | null> {
  const w = wallet.toLowerCase();
  let first: number | null = null;
  for (const m of MOVES) {
    let q = admin.from(m.table).select("created_at").eq(m.col, w).order("created_at", { ascending: true }).limit(1);
    if (m.accepted) q = q.eq("status", "accepted");
    const { data, error } = await q;
    if (error) throw new Error(`[week-two] ${m.table}: ${error.message}`);
    const t = data?.[0] ? Date.parse(String(data[0].created_at)) : null;
    if (t != null && (first == null || t < first)) first = t;
  }
  return first;
}

/** One player's Week Two standing, for Home. */
export async function weekTwoFor(admin: Admin, wallet: string, nowMs = Date.now()): Promise<WeekTwoState> {
  const w = wallet.toLowerCase();
  if (NEVER.has(w)) return weekTwoState(null, 0, nowMs);
  const first = await firstMoveMs(admin, w);
  const base = weekTwoState(first, 0, nowMs);
  if (base.phase === "none" || base.phase === "week_one" || base.weekTwoStartMs == null) return base;
  const days = (await photoDays(admin, [w], base.weekTwoStartMs, Math.min(nowMs + 1, base.weekTwoEndMs!))).get(w)?.size ?? 0;
  return weekTwoState(first, days, nowMs);
}

/**
 * Players in their week two right now (or just past it, inside the grace),
 * with their photo days that week. Cohort = first move in the week before.
 */
async function weekTwoPlayers(admin: Admin, nowMs: number) {
  const out: { wallet: string; cohort: number; days: number }[] = [];
  const thisWeek = weekIndex(nowMs);
  // This week's week-two players, and last week's while the grace runs.
  const cohorts = [thisWeek - 1];
  if (nowMs - weekStartMs(thisWeek) < WEEK_TWO.graceMs) cohorts.push(thisWeek - 2);
  for (const cohort of cohorts) {
    const cohortStart = weekStartMs(cohort);
    if (cohortStart < WEEK_TWO.firstCohortMs) continue;
    const twoStart = weekStartMs(cohort + 1);
    const twoEnd = weekStartMs(cohort + 2);
    const days = await photoDays(admin, null, twoStart, Math.min(twoEnd, nowMs + 1));
    const wallets = [...days.keys()].filter((w) => !NEVER.has(w));
    if (wallets.length === 0) continue;
    const before = await movedIn(admin, wallets, null, new Date(cohortStart).toISOString());
    const inCohort = await movedIn(admin, wallets, new Date(cohortStart).toISOString(), new Date(twoStart).toISOString());
    for (const w of wallets) {
      if (before.has(w) || !inCohort.has(w)) continue;
      out.push({ wallet: w, cohort, days: days.get(w)!.size });
    }
  }
  return out;
}

export type WeekTwoRun = { checked: number; credited: number; already: number; unverified: number; failed: number };

/**
 * Credits every Week Two step earned so far. Idempotent: one row per person
 * per step (dedupe on the GoodDollar root), and the vault refuses a reward id twice.
 */
export async function runWeekTwo(admin: Admin, opts: { nowMs?: number; dryRun?: boolean } = {}): Promise<WeekTwoRun> {
  const nowMs = opts.nowMs ?? Date.now();
  const run: WeekTwoRun = { checked: 0, credited: 0, already: 0, unverified: 0, failed: 0 };
  for (const p of await weekTwoPlayers(admin, nowMs)) {
    run.checked++;
    const steps = stepsEarned(p.days);
    if (steps.length === 0) continue;
    const identity = await readIdentityStatus(client, p.wallet).catch(() => null);
    if (!identity || identity.state !== "verified" || !identity.root) {
      run.unverified++;
      continue;
    }
    for (const s of steps) {
      const key = weekTwoDedupeKey(identity.root, s.step);
      if (opts.dryRun) {
        console.log("[week-two] would credit", p.wallet, s.g, key);
        continue;
      }
      try {
        const row = await reserveReward(admin, {
          wallet: p.wallet,
          category: "weekly_consistency",
          amount: s.g,
          dedupeKey: key,
          rewardId: engineRewardId(key),
          periodKey: `week-two:${lagosDay(weekStartMs(p.cohort + 1))}`,
          rewardDay: lagosDay(nowMs),
          metadata: { kind: "week_two", step: s.step, photoDays: p.days, cohortWeek: lagosDay(weekStartMs(p.cohort)), root: identity.root.toLowerCase() },
        });
        if (!row.created && row.status === "confirmed") {
          run.already++;
          continue;
        }
        const status = await processPayout(admin, row.id, { waitMs: 20_000 });
        if (status !== "confirmed") {
          // Stays pending/submitted: the rewards cron finishes it. Tell them once it's real.
          run.failed++;
          continue;
        }
        run.credited++;
        const more = WEEK_TWO.steps.find((x) => x.step === s.step + 1);
        await sendPushAndNotification({
          supabase: admin,
          recipientAddress: p.wallet,
          eventKey: `week-two-paid:${key}`,
          title: `🎁 +${s.g.toLocaleString("en-US")} G$ for coming back`,
          body: more
            ? `Claim it in Rewards. Post on ${more.days} days this week for ${more.g.toLocaleString("en-US")} G$ more.`
            : "Claim it in Rewards. That's your full 5,000 G$ — keep your streak going!",
          url: "/rewards",
          type: "system",
          message: `**🎁 +${s.g.toLocaleString("en-US")} G$ for coming back** Claim it in Rewards.`,
        }).catch(() => undefined);
      } catch (e) {
        run.failed++;
        console.error("[week-two] credit failed", p.wallet, s.step, e instanceof Error ? e.message : e);
      }
    }
  }
  return run;
}

/**
 * Tuesday kickoff: last week's new players hear that their bonus week has started.
 * Idempotent per player per week via the notification event key.
 */
export async function announceWeekTwo(admin: Admin, nowMs = Date.now()): Promise<number> {
  const week = weekIndex(nowMs);
  const cohortStart = weekStartMs(week - 1);
  if (cohortStart < WEEK_TWO.firstCohortMs) return 0;
  // Only during the first day of week two.
  if (nowMs - weekStartMs(week) > 86_400_000) return 0;
  const cohortIso = new Date(cohortStart).toISOString();
  const twoIso = new Date(weekStartMs(week)).toISOString();
  const moved = new Set<string>();
  for (const m of MOVES) {
    let q = admin.from(m.table).select(m.col).gte("created_at", cohortIso).lt("created_at", twoIso).limit(5000);
    if (m.accepted) q = q.eq("status", "accepted");
    const { data } = await q;
    for (const r of data ?? []) moved.add(String((r as Record<string, unknown>)[m.col]).toLowerCase());
  }
  const wallets = [...moved].filter((w) => !NEVER.has(w));
  const before = await movedIn(admin, wallets, null, cohortIso);
  let sent = 0;
  for (const w of wallets) {
    if (before.has(w)) continue;
    const r = await sendPushAndNotification({
      supabase: admin,
      recipientAddress: w,
      eventKey: `week-two-start:${lagosDay(weekStartMs(week))}:${w}`,
      title: "🎁 Your 5,000 G$ week starts today",
      body: "Post a photo today for 2,000 G$. Post on 3 days this week for 3,000 G$ more.",
      url: "/home",
      type: "system",
      message: "**🎁 Your 5,000 G$ week starts today** Post a photo today for 2,000 G$. Post on 3 days this week for 3,000 G$ more.",
    }).catch(() => null);
    if (r && !r.skipped) sent++;
  }
  return sent;
}
