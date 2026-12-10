import { Mailer as Resend, emailApiKey } from "@/lib/email/mailer";
import { createPublicClient, formatEther } from "viem";
import { celo } from "viem/chains";
import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { celoTransport } from "@/lib/celo/transport";
import { getPoolAvailableWhole, getRewarderAccount } from "@/lib/celo/reward-vault-payout";
import { faucetAddress } from "@/lib/faucet/chain";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

/**
 * Emails the team before players get stuck: the rewards wallet or the gas
 * wallet running out of CELO, the vault pool running low on G$, or rewards
 * failing because there was no CELO for the network fee.
 *
 * Runs from the rewards-payouts cron (every 15 minutes). Recipients come from
 * ALERT_EMAIL (comma separated). The same problem is emailed again after
 * REPEAT_MS at most; a "fixed" email goes out once when everything is clear.
 */
const REPEAT_MS = 6 * 60 * 60_000;
/** Celo's base fee is 200 gwei: one reward payout costs about 0.05 CELO. */
const CELO_PER_PAYOUT = 0.06;
const num = (v: string | undefined, d: number) => (v && Number.isFinite(Number(v)) ? Number(v) : d);

type Problem = { key: string; line: string };

export async function checkWalletAlerts(admin: Admin) {
  const to = (process.env.ALERT_EMAIL ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const client = createPublicClient({ chain: celo, transport: celoTransport() });
  const rewardAddr = getRewarderAccount().address;
  const gasAddr = faucetAddress();
  const minReward = num(process.env.ALERT_REWARD_WALLET_MIN_CELO, 3);
  const minGas = num(process.env.ALERT_GAS_WALLET_MIN_CELO, 2);
  const minPool = num(process.env.ALERT_POOL_MIN_G, 20_000);

  const [rewardBal, gasBal, pool, stuck] = await Promise.all([
    client.getBalance({ address: rewardAddr }).then((b) => Number(formatEther(b))),
    gasAddr ? client.getBalance({ address: gasAddr }).then((b) => Number(formatEther(b))) : Promise.resolve(null),
    getPoolAvailableWhole().catch(() => null),
    admin
      .from("reward_payouts")
      .select("wallet, amount")
      .eq("status", "failed")
      .ilike("last_error", "%exceeds the balance%")
      .then(({ data }) => data ?? []),
  ]);
  const stuckG = stuck.reduce((s, r) => s + Number(r.amount), 0);
  const stuckPlayers = new Set(stuck.map((r) => String(r.wallet).toLowerCase())).size;

  const problems: Problem[] = [];
  if (rewardBal < minReward || stuck.length > 0) {
    const need = Math.ceil(stuck.length * CELO_PER_PAYOUT + 10 - rewardBal);
    problems.push({
      key: "reward",
      line:
        `Rewards wallet has ${rewardBal.toFixed(3)} CELO (alert below ${minReward}).` +
        (stuck.length ? ` ${stuck.length} rewards to ${stuckPlayers} players (${stuckG.toLocaleString()} G$) are stuck for lack of CELO.` : "") +
        `\nTop up with about ${Math.max(need, 5)} CELO:\n${rewardAddr}`,
    });
  }
  if (gasBal != null && gasBal < minGas) {
    problems.push({ key: "gas", line: `Player gas wallet has ${gasBal.toFixed(3)} CELO (alert below ${minGas}). Top up:\n${gasAddr}` });
  }
  if (pool != null && pool < minPool) {
    problems.push({ key: "pool", line: `Reward vault pool has ${Math.floor(pool).toLocaleString()} G$ left (alert below ${minPool.toLocaleString()}).` });
  }

  const sig = problems.map((p) => p.key).sort().join(",");
  const { data: row } = await admin.from("app_settings").select("value").eq("key", "ops_alert").maybeSingle();
  const last = (row?.value ?? {}) as { sig?: string; at?: number };
  const now = Date.now();
  const save = (value: { sig: string; at: number }) =>
    admin.from("app_settings").upsert({ key: "ops_alert", value, updated_at: new Date().toISOString(), updated_by: "cron" }, { onConflict: "key" });

  const summary = { rewardBal, gasBal, pool, stuck: stuck.length, problems: sig || "none", emailed: false };
  if (!to.length || !emailApiKey()) {
    if (problems.length) console.warn("[alerts] no ALERT_EMAIL/RESEND_API_KEY; problems:", sig);
    return summary;
  }

  let subject: string | null = null;
  let body = "";
  if (problems.length && (sig !== last.sig || !last.at || now - last.at > REPEAT_MS)) {
    subject = `Delulu: ${problems.map((p) => (p.key === "reward" ? "rewards wallet low" : p.key === "gas" ? "gas wallet low" : "vault pool low")).join(", ")}`;
    body = problems.map((p) => p.line).join("\n\n") + "\n\nStuck rewards are retried automatically every 15 minutes once the wallet has CELO.";
  } else if (!problems.length && last.sig) {
    subject = "Delulu: wallets are topped up again";
    body = `All clear. Rewards wallet: ${rewardBal.toFixed(2)} CELO${gasBal != null ? `, gas wallet: ${gasBal.toFixed(2)} CELO` : ""}${pool != null ? `, vault pool: ${Math.floor(pool).toLocaleString()} G$` : ""}.`;
  }
  if (!subject) return summary;

  const { error } = await new Resend(emailApiKey()).emails.send({
    from: process.env.RESEND_FROM_EMAIL ?? "Delulu <onboarding@resend.dev>",
    to,
    subject,
    text: body,
  });
  if (error) throw new Error(`[alerts] email failed: ${error.message}`);
  await save({ sig, at: problems.length ? now : 0 });
  return { ...summary, emailed: true };
}
