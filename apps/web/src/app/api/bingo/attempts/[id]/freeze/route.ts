import { celoTransport } from "@/lib/celo/transport";
import { NextRequest, NextResponse } from "next/server";
import { createPublicClient, decodeEventLog, http, keccak256, parseUnits, toHex } from "viem";
import { celo } from "viem/chains";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { requireAuthenticatedWallet, walletAuthErrorResponse } from "@/lib/auth/wallet-session";
import { loadAttempt, recountAttempt } from "@/lib/bingo/attempts";
import { daySlot } from "@/lib/bingo/types";
import { readCommitment, readPeriodOutcome } from "@/lib/bingo/rolling";
import { parsePeriodResolvedSuccessFromTx } from "@/lib/dashboard/parse-forfeit-tx";
import { isServerVerified } from "@/lib/bingo/server-verify";
import { resolveCommitmentSuccessAsKeeper } from "@/lib/celo/forfeit-keeper";
import { REWARD_VAULT_ABI } from "@/lib/abi/reward-vault";
import { CELO_MAINNET_ID, getRewardVaultAddress } from "@/lib/constant";
import { FREEZE_PERCENT_RULE_AT, FREEZE_PRICE_RISE_AT, freezePrice, freezeRef, legacyFreezePrice, maxFreezes } from "@/lib/bingo/freeze";
import { loadBoosts } from "@/lib/bingo/boost-server";
import { loadVersion, logBingoEvent } from "@/lib/bingo/cycles";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const err = (error: string, status: number, extra?: Record<string, unknown>) => NextResponse.json({ error, ...extra }, { status });
const STREAK_FREEZE_KIND = keccak256(toHex("STREAK_FREEZE"));

/** GET → whether today's square can be frozen, the price and the `ref` to pay with. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let wallet: string;
  try { wallet = requireAuthenticatedWallet(request); } catch (e) { return walletAuthErrorResponse(e); }
  const { id } = await params;
  const admin = getSupabaseAdmin();
  if (!admin) return err("Something went wrong on our side.", 500);
  const check = await freezable(admin, id, wallet);
  if ("error" in check) return NextResponse.json({ available: false, reason: check.error });
  return NextResponse.json({ available: true, price: check.price, nth: check.nth, max: check.max, ref: check.ref, day: check.slot + 1, signDay: check.signDay, commitmentId: check.onChainId });
}

/**
 * POST { txHash, resolveTxHash? } — the player paid the streak freeze. If this
 * card still names Delulu's server as verifier, the server keeps the day.
 * Otherwise the player signs that day themselves (resolveTxHash).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let wallet: string;
  try { wallet = requireAuthenticatedWallet(request); } catch (e) { return walletAuthErrorResponse(e); }
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const txHash = String(body.txHash ?? "");
  if (!/^0x[0-9a-fA-F]{64}$/.test(txHash)) return err("Missing payment.", 400);
  const admin = getSupabaseAdmin();
  if (!admin) return err("Something went wrong on our side.", 500);

  // The player may already have signed today's day (signDay cards sign before this call), so a day
  // already settled as kept is fine here; the signature is checked below.
  const check = await freezable(admin, id, wallet, { afterSign: !!body.resolveTxHash });
  if ("error" in check) return err(check.error ?? "Freeze isn't available.", 409);

  // The payment: a Purchased event from the vault, by this wallet, for this card's day, at the price.
  const client = createPublicClient({ chain: celo, transport: celoTransport(process.env.NEXT_PUBLIC_RPC_URL ?? "https://forno.celo.org") });
  const receipt = await client.waitForTransactionReceipt({ hash: txHash as `0x${string}`, timeout: 60_000 }).catch(() => null);
  if (!receipt || receipt.status !== "success") return err("We couldn't find that payment yet. Try again in a moment.", 409);
  const vault = getRewardVaultAddress(CELO_MAINNET_ID).toLowerCase();
  // Paid before the rising price went live → the old flat price.
  const paidAt = Number((await client.getBlock({ blockNumber: receipt.blockNumber })).timestamp) * 1000;
  // Paid under an older price rule (a retry of an earlier payment) → that rule's price.
  const price = paidAt < FREEZE_PRICE_RISE_AT ? 500 : paidAt < FREEZE_PERCENT_RULE_AT ? legacyFreezePrice(check.slot + 1) : check.price;
  const paid = receipt.logs.some((log) => {
    if (log.address.toLowerCase() !== vault) return false;
    try {
      const ev = decodeEventLog({ abi: REWARD_VAULT_ABI, data: log.data, topics: log.topics });
      if (ev.eventName !== "Purchased") return false;
      const a = ev.args as { user: string; amount: bigint; kind: string; ref: string };
      return a.user.toLowerCase() === wallet && a.kind === STREAK_FREEZE_KIND && a.ref === check.ref && a.amount >= parseUnits(String(price), 18);
    } catch { return false; }
  });
  if (!paid) return err("That payment isn't a streak freeze for this card.", 400);

  let resolveTx: string;
  if (check.signDay) {
    const resolveTxHash = String(body.resolveTxHash ?? "");
    if (!/^0x[0-9a-fA-F]{64}$/.test(resolveTxHash)) return err("Sign today's day in your wallet.", 400);
    const ev = await parsePeriodResolvedSuccessFromTx(resolveTxHash as `0x${string}`).catch(() => null);
    if (!ev || ev.resolver !== wallet.toLowerCase() || ev.commitmentId !== BigInt(check.onChainId)) {
      return err("That signature isn't today's day on this card.", 400);
    }
    resolveTx = resolveTxHash;
  } else {
    resolveTx = await resolveCommitmentSuccessAsKeeper(BigInt(check.onChainId));
  }
  const now = new Date().toISOString();
  // mission_title is required: without it every freeze save failed (paid, day kept on-chain, square missing).
  const attempt = await loadAttempt(admin, id);
  const version = attempt ? await loadVersion(admin, attempt.version_id).catch(() => null) : null;
  const missionTitle = version?.missions[check.slot]?.title ?? `Day ${check.slot + 1}`;
  const { error } = await admin.from("bingo_squares").upsert(
    { attempt_id: id, square_index: check.slot, slot_index: check.slot, mission_title: missionTitle, bonus: false, proof_url: `freeze:${txHash}`, status: "filled", proof_tx: resolveTx, approved_at: now, filled_at: now },
    { onConflict: "attempt_id,square_index" },
  );
  if (error) {
    // Paid and the day is kept on-chain: tell the player, and log loudly so it can be saved by hand.
    console.error("[bingo/freeze] square save failed", id, check.slot, txHash, resolveTx, error.message);
    return err("Your day is kept, but the card didn't update. Try again in a moment.", 500);
  }
  await logBingoEvent(admin, { campaignId: check.campaignId, kind: "streak_freeze", tx: txHash, detail: `attempt ${id} day ${check.slot + 1} · resolved ${resolveTx}` }).catch(() => {});
  await recountAttempt(admin, id);
  return NextResponse.json({ ok: true, resolveTx, day: check.slot + 1 });
}

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;

async function freezable(admin: Admin, attemptId: string, wallet: string, opts: { afterSign?: boolean } = {}) {
  const attempt = await loadAttempt(admin, attemptId);
  if (!attempt || attempt.wallet !== wallet) return { error: "This Bingo card isn't yours." } as const;
  if (attempt.cycle_id != null || !attempt.forfeit_commitment_id) return { error: "Streak freeze works on your own Bingo cards." } as const;
  if (attempt.status !== "active") return { error: "This card has ended." } as const;
  const onChainId = Number(attempt.forfeit_commitment_id);
  const commitment = await readCommitment(onChainId);
  const server = await isServerVerified(onChainId);
  const playerSigns = commitment.verifier === wallet.toLowerCase() || commitment.verifier === "0x0000000000000000000000000000000000000000";
  if (!server && !playerSigns) return { error: "This card is too old for a freeze." } as const;
  const slot = daySlot(attempt.started_at, attempt.ends_at);
  if (slot == null) return { error: "This card has ended." } as const;
  if (slot === 0) return { error: "You can't freeze day 1." } as const;
  const { data: squares } = await admin.from("bingo_squares").select("square_index, status, proof_url").eq("attempt_id", attemptId);
  const { data: campaign } = await admin.from("bingo_campaigns").select("duration_days").eq("id", attempt.campaign_id).maybeSingle();
  const max = maxFreezes(Number(campaign?.duration_days ?? 7));
  const used = (squares ?? []).filter((s) => String(s.proof_url ?? "").startsWith("freeze:") && s.square_index !== slot).length;
  if (used >= max) return { error: max === 1 ? "You've used this card's freeze." : `You've used all ${max} freezes on this card.` } as const;
  if ((squares ?? []).some((s) => s.square_index === slot && s.status === "filled")) return { error: "Today is already done." } as const;
  const outcome = await readPeriodOutcome(onChainId, slot);
  // 0 = Pending. After the player signs the day themselves it's 1 (kept): still freezable.
  if (outcome !== 0 && !(opts.afterSign && !server && outcome === 1)) return { error: "Today is already settled." } as const;
  // Price: a share of the stake, top-ups included (lib/bingo/freeze.ts).
  const stake = Number(attempt.stake_amount ?? 0) + (await loadBoosts(admin, attemptId)).reduce((t, b) => t + b.amount, 0);
  const nth = used + 1;
  return { onChainId, slot, ref: freezeRef(onChainId, slot), campaignId: String(attempt.campaign_id), signDay: !server, nth, max, price: freezePrice(stake, nth) } as const;
}
