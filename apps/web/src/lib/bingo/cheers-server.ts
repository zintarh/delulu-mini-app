import { celoTransport } from "@/lib/celo/transport";
import { createPublicClient, decodeEventLog, http, parseUnits } from "viem";
import { REWARD_VAULT_ABI } from "@/lib/abi/reward-vault";
import { CELO_MAINNET_ID, getRewardVaultAddress } from "@/lib/constant";
import { celo } from "viem/chains";
import type { getSupabaseAdmin } from "@/lib/push/supabase";
import { GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { isGoodDollarVerified, isWhitelistedNow } from "@/lib/referral/verify-identity";
import { sendPushAndNotification } from "@/lib/push/notify-recipients";
import { unlockForMove } from "@/lib/rewards/move-gate";
import { loadStakeActivity } from "@/lib/season/activity";
import { stakeTierFor } from "@/lib/season/rules";
import { arePhotosPrivate, privatePhotoWallets } from "@/lib/bingo/privacy";
import {
  CONTEST_MIN_PLAYERS,
  LEADERBOARD_SIZE,
  canCheerAgain,
  sendMinFor,
  cheerRecordWeek,
  lagosDay,
  nextContestStart,
  scoreCards,
} from "@/lib/bingo/cheers";

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

const RPC = process.env.NEXT_PUBLIC_CELO_RPC_URL ?? process.env.CELO_RPC_URL ?? "https://forno.celo.org";
const client = createPublicClient({ chain: celo, transport: celoTransport(RPC) });
const G = GOODDOLLAR_ADDRESSES.mainnet.toLowerCase();

export class CheerError extends Error {}
/** The cheer tx isn't mined (or visible to us) yet: the client should ask again shortly. */
export class CheerPendingError extends CheerError {}

/**
 * Records a cheer once RewardVault.cheer is on-chain (G$ goes to the vault,
 * the card owner is credited minus the pot cut). Direct wallet-to-wallet
 * transfers do not count. Rules: face-verified voters, only to card owners
 * whitelisted on GoodDollar right now (9 Dec 2026), not your own card,
 * during a contest week or G$ Movement. One cheer per card per day, except
 * during G$ Movement, when the same card can be cheered again and again.
 */
export async function recordCheer(admin: Admin, voter: string, attemptId: string, txHash: `0x${string}`, amount: number) {
  const from = voter.toLowerCase();
  const week = cheerRecordWeek();
  if (!week) throw new CheerError("Cheering opens with the next round.");
  const minCheer = sendMinFor(stakeTierFor(await loadStakeActivity(admin, from)));
  if (!(amount >= minCheer)) throw new CheerError(`Cheers start at ${minCheer.toLocaleString("en-US")} G$.`);

  const { data: attempt } = await admin.from("bingo_attempts").select("id, wallet, campaign_id").eq("id", attemptId).maybeSingle();
  if (!attempt) throw new CheerError("Card not found.");
  const to = String(attempt.wallet).toLowerCase();
  if (to === from) throw new CheerError("You can't cheer your own card.");
  if (await arePhotosPrivate(admin, to)) throw new CheerError("This card is private — only public cards can be cheered.");
  if (!(await isGoodDollarVerified(from))) throw new CheerError("Verify once to cheer — it keeps the vote fair.");
  // The cheer screen checks this before sending (cheerableCard); this stops one sent anyway from counting.
  if (!(await isWhitelistedNow(to))) throw new CheerError("This player isn't verified on GoodDollar, so cheers to them don't count.");

  const day = lagosDay(Date.now());
  const { data: dup } = canCheerAgain()
    ? { data: null }
    : await admin.from("card_cheers").select("id").eq("attempt_id", attemptId).eq("from_wallet", from).eq("lagos_day", day).limit(1).maybeSingle();
  if (dup) throw new CheerError("You've cheered this card today. Cheer someone else — you can cheer as many cards as you want.");

  // The wallet's hash isn't proof: wait for the receipt and match RewardVault.cheer.
  let receipt = null;
  for (let i = 0; i < 12 && !receipt; i++) {
    receipt = await client.getTransactionReceipt({ hash: txHash }).catch(() => null);
    if (!receipt) await new Promise((r) => setTimeout(r, 2_500));
  }
  if (!receipt) throw new CheerPendingError("Still confirming — your cheer will count in a moment.");
  if (receipt.status !== "success") throw new CheerError("That cheer didn't go through, nothing was sent.");
  const wei = parseUnits(String(amount), 18);
  if (!matchVaultCheer(receipt.logs, from, to, wei)) {
    throw new CheerError("That transaction isn't a cheer through Delulu.");
  }

  const { error } = await admin.from("card_cheers").insert({
    attempt_id: attemptId,
    campaign_id: attempt.campaign_id,
    from_wallet: from,
    to_wallet: to,
    amount,
    tx_hash: txHash.toLowerCase(),
    week_start: week.start,
    lagos_day: day,
  });
  if (error && !/duplicate|unique/i.test(error.message)) throw error;
  if (error) {
    // Already counted (a retry) — already notified too. Any other clash must not pass as counted: the G$ was sent.
    const { data: same } = await admin.from("card_cheers").select("id").eq("tx_hash", txHash.toLowerCase()).maybeSingle();
    if (same) return;
    throw new Error(`cheer ${txHash} sent but not recorded: ${error.message} — run docs/migrations/20270101_cheer_again.sql`);
  }

  // A cheer is a move: it unlocks one of the cheerer's held cashbacks today.
  await unlockForMove(admin, from, { kind: "cheer", ref: txHash.toLowerCase(), amount }).catch((e) => console.error("[cheers] unlock failed", e));

  // Tell the player — best effort, never fails the cheer.
  try {
    const [{ data: voterProfile }, { data: camp }] = await Promise.all([
      admin.from("profiles").select("username").eq("address", from).maybeSingle(),
      admin.from("bingo_campaigns").select("slug, title").eq("id", attempt.campaign_id).maybeSingle(),
    ]);
    const who = voterProfile?.username ? `@${voterProfile.username}` : "Someone";
    const title = `🔥 ${who} cheered your card +${amount.toLocaleString("en-US")} G$`;
    const body = camp?.title ? `${camp.title} — they sent you G$.` : "They sent you G$.";
    await sendPushAndNotification({
      supabase: admin,
      recipientAddress: to,
      eventKey: `cheer:${txHash.toLowerCase()}`,
      title,
      body,
      url: camp?.slug ? `/bingo/${camp.slug}#players` : "/explore",
      type: "system",
      message: `**${title}** ${body}`,
    });
  } catch (err) {
    console.error("[cheers] notify failed", err);
  }
}

/** Can this card be cheered? Its owner must be whitelisted on GoodDollar right now. */
export async function cheerableCard(admin: Admin, attemptId: string): Promise<boolean> {
  const { data } = await admin.from("bingo_attempts").select("wallet").eq("id", attemptId).maybeSingle();
  return !!data?.wallet && (await isWhitelistedNow(String(data.wallet)));
}

export type CheerBoardEntry = {
  attemptId: string;
  wallet: string;
  username: string | null;
  avatarUrl: string | null;
  score: number;
  cheers: number;
  voters: number;
  totalG: number;
};

export type CheerContest = {
  live: boolean;
  /** Enough players this week for cheer ranking to show. */
  eligible: boolean;
  players: number;
  minPlayers: number;
  endsAt: string | null;
  nextStart: string | null;
  /** Top cards by cheer score. */
  leaderboard: CheerBoardEntry[];
  /** Every card's score this week (attemptId → score), for the player list. */
  scores: Record<string, { score: number; cheers: number; voters: number }>;
  /** Cards the viewer already cheered today. */
  cheeredToday: string[];
  /** The card_cheers table isn't there yet. */
  setupPending?: boolean;
};

export async function loadCheerContest(admin: Admin, campaignId: string, viewer: string | null): Promise<CheerContest> {
  const week = cheerRecordWeek();
  const base: CheerContest = {
    live: !!week,
    eligible: false,
    players: 0,
    minPlayers: CONTEST_MIN_PLAYERS,
    endsAt: week?.end ?? null,
    nextStart: nextContestStart(),
    leaderboard: [],
    scores: {},
    cheeredToday: [],
  };
  if (!week) return base;

  const [{ count: players }, cheers] = await Promise.all([
    // Cards running during the week (3-day and 7-day alike).
    admin
      .from("bingo_attempts")
      .select("id", { count: "exact", head: true })
      .eq("campaign_id", campaignId)
      .lt("started_at", new Date(week.end).toISOString())
      .gt("ends_at", new Date(week.start).toISOString()),
    admin.from("card_cheers").select("attempt_id, from_wallet, to_wallet, amount, lagos_day").eq("campaign_id", campaignId).eq("week_start", week.start).limit(20_000),
  ]);
  if (cheers.error && /card_cheers/.test(cheers.error.message)) return { ...base, players: players ?? 0, eligible: (players ?? 0) >= CONTEST_MIN_PLAYERS, setupPending: true };

  // Private cards can't be seen, so they don't show on the cheer ranking.
  const cheerRows = cheers.data ?? [];
  const hidden = await privatePhotoWallets(admin, [...new Set(cheerRows.map((r) => String(r.to_wallet ?? "")).filter(Boolean))]);
  const rows = cheerRows
    .filter((r) => !hidden.has(String(r.to_wallet ?? "").toLowerCase()))
    .map((r) => ({ attemptId: String(r.attempt_id), fromWallet: String(r.from_wallet), amount: Number(r.amount) }));
  const scored = scoreCards(rows);
  const top = scored.slice(0, LEADERBOARD_SIZE);
  const ids = top.map((s) => s.attemptId);
  const { data: owners } = ids.length ? await admin.from("bingo_attempts").select("id, wallet").in("id", ids) : { data: [] as { id: string; wallet: string }[] };
  const ownerOf = new Map((owners ?? []).map((o) => [String(o.id), String(o.wallet).toLowerCase()]));
  const wallets = [...new Set([...ownerOf.values()])];
  const { data: profiles } = wallets.length ? await admin.from("profiles").select("address, username, pfp_url").in("address", wallets) : { data: [] as { address: string; username: string | null; pfp_url: string | null }[] };
  const profile = new Map((profiles ?? []).map((p) => [String(p.address).toLowerCase(), p]));
  const today = lagosDay(Date.now());

  return {
    ...base,
    players: players ?? 0,
    eligible: (players ?? 0) >= CONTEST_MIN_PLAYERS,
    leaderboard: top.map((s) => {
      const w = ownerOf.get(s.attemptId) ?? "";
      const p = profile.get(w);
      return { ...s, wallet: w, username: (p?.username as string) ?? null, avatarUrl: (p?.pfp_url as string) ?? null };
    }),
    scores: Object.fromEntries(scored.map((s) => [s.attemptId, { score: s.score, cheers: s.cheers, voters: s.voters }])),
    cheeredToday: viewer
      ? [...new Set((cheers.data ?? []).filter((r) => r.from_wallet === viewer.toLowerCase() && r.lagos_day === today).map((r) => String(r.attempt_id)))]
      : [],
  };
}

/** A RewardVault `Cheered` event from `from` to `to` worth at least `amountWei` in total. */
function matchVaultCheer(logs: readonly { address: string; data: `0x${string}`; topics: readonly `0x${string}`[] }[], from: string, to: string, amountWei: bigint): boolean {
  let vault: string;
  try {
    vault = getRewardVaultAddress(CELO_MAINNET_ID).toLowerCase();
  } catch {
    return false;
  }
  return logs.some((log) => {
    if (log.address.toLowerCase() !== vault) return false;
    try {
      const ev = decodeEventLog({ abi: REWARD_VAULT_ABI, data: log.data, topics: log.topics as [`0x${string}`, ...`0x${string}`[]] });
      if (ev.eventName !== "Cheered") return false;
      const a = ev.args as { from: string; to: string; token: string; toPlayer: bigint; toPot: bigint };
      return a.from.toLowerCase() === from && a.to.toLowerCase() === to && a.token.toLowerCase() === G.toLowerCase() && a.toPlayer + a.toPot >= amountWei;
    } catch {
      return false;
    }
  });
}
