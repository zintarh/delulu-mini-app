/**
 * Weekly Active Pot paid early (5 Dec 2026, the user's call): everyone who kept a
 * photo on a staked card every Lagos day 28 Nov–4 Dec gets tickets × 1,000 G$
 * (× streak bonus), capped at ACTIVE_POT.maxShareG. Recorded under the
 * 30 Nov pot week (active-pot:2026-11-30:<wallet>), so the Monday job can
 * never pay the same week twice. Notifies each player: "Your share of the 1M pot".
 * Dry run by default; --apply to pay.
 */
import { config } from "dotenv";
config({ path: process.cwd() + "/.env.local" });
const APPLY = process.argv.includes("--apply");
(async () => {
  const { getSupabaseAdmin } = await import("../src/lib/push/supabase");
  const m = await import("../src/lib/pool/active-pot");
  const { reserveReward, processPayout } = await import("../src/lib/rewards/ledger");
  const { engineRewardId } = await import("../src/lib/celo/reward-vault-payout");
  const { sendPushAndNotification } = await import("../src/lib/push/notify-recipients");
  const admin = getSupabaseAdmin()!;
  const WEEK = "2026-11-30";
  const DAYS = Array.from({ length: 7 }, (_, i) => new Date(Date.parse("2026-11-28") + i * 86400e3).toISOString().slice(0, 10));
  const [a, b] = await Promise.all([m.loadPotWeek(admin, "2026-11-23"), m.loadPotWeek(admin, WEEK)]);
  const all = new Map<string, { days: Set<string>; stake: number; newcomer: boolean }>();
  for (const w of [a, b]) for (const p of w.players) { const c = all.get(p.wallet) ?? { days: new Set(), stake: 0, newcomer: p.newcomer }; p.days.forEach((d) => c.days.add(d)); c.stake = Math.max(c.stake, p.stake); c.newcomer = p.newcomer; all.set(p.wallet, c); }
  const kept = [...all.entries()].filter(([, v]) => DAYS.every((d) => v.days.has(d)));
  const streaks = await m.streakWeeksFor(admin, WEEK, kept.map(([w]) => w));
  const pay = kept.map(([w, v]) => ({ wallet: w, stake: v.stake, tickets: m.ticketsFor(v.stake, v.newcomer), streak: streaks.get(w) ?? 1, amount: Math.min(m.ACTIVE_POT.maxShareG, Math.floor(m.weightedTickets({ stake: v.stake, newcomer: v.newcomer }, streaks.get(w) ?? 1) * m.ACTIVE_POT.ticketValueG)) })).filter((r) => r.amount > 0);
  const names = new Map<string, string>();
  for (let i = 0; i < pay.length; i += 50) { const { data } = await admin.from("profiles").select("address, username").in("address", pay.slice(i, i + 50).map((r) => r.wallet)); for (const p of data ?? []) names.set(String(p.address).toLowerCase(), p.username); }
  const total = pay.reduce((n, r) => n + r.amount, 0);
  console.log(`players ${pay.length} · total ${total} G$`);
  for (const r of pay.sort((x, y) => y.amount - x.amount)) console.log([names.get(r.wallet) ?? r.wallet, r.stake, r.tickets, "×" + m.streakMultiplier(r.streak), r.amount].join("\t"));
  if (!APPLY) return console.log("Dry run — pass --apply to pay.");
  const res: Record<string, number> = {}; let sent = 0;
  for (const r of pay) {
    const key = `active-pot:${WEEK}:${r.wallet}`;
    const row = await reserveReward(admin, { wallet: r.wallet, category: "weekly_consistency", amount: r.amount, dedupeKey: key, rewardId: engineRewardId(key), periodKey: `pot:${WEEK}`, rewardDay: "2026-12-04", metadata: { kind: "active_pot", week: WEEK, window: "2026-11-28..2026-12-04", paidEarly: true, stake: r.stake, tickets: r.tickets, streakWeeks: r.streak } });
    const st = row.status === "confirmed" ? "confirmed(already)" : await processPayout(admin, row.id, { waitMs: 20_000 }).catch((e) => "error:" + String(e?.message ?? e).slice(0, 80));
    res[st] = (res[st] ?? 0) + 1;
    if (st === "confirmed") {
      sent += r.amount;
      await sendPushAndNotification({ supabase: admin, recipientAddress: r.wallet, eventKey: `pot-share:${WEEK}:${r.wallet}`, title: `🎉 Your share of the 1M pot: +${r.amount.toLocaleString("en-US")} G$`, body: "You showed up 7 days in a row on a staked card. It's in your Rewards — claim it anytime.", url: "/rewards", type: "system", message: `**🎉 Your share of the 1M pot: +${r.amount.toLocaleString("en-US")} G$** You showed up 7 days in a row on a staked card. It's in your Rewards — claim it anytime.` }).catch((e) => console.error("notify", r.wallet, e?.message));
    } else console.log("NOT SENT", names.get(r.wallet) ?? r.wallet, r.amount, st);
  }
  console.log("DONE", res, "sent G$", sent);
})();
