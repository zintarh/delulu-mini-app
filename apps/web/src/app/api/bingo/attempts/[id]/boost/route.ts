import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { requireAuthenticatedWallet, walletAuthErrorResponse } from "@/lib/auth/wallet-session";
import { loadAttempt } from "@/lib/bingo/attempts";
import { boostsInTx } from "@/lib/bingo/boost-server";
import { unlockForMove } from "@/lib/rewards/move-gate";
import { MOVEMENT, lagosDayBounds, movementPhase } from "@/lib/movement/config";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TX = /^0x[0-9a-f]{64}$/;

/**
 * POST { txHash } — record a Daily Boost once its ForfeitMarket.boostCommitment
 * tx is on-chain: our contract, this card's commitment, this player. The
 * contract takes a top-up any time the card is running (after the day's
 * photo it counts toward the next day). Retry-safe (tx_hash + log_index is unique).
 */
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  let wallet: string;
  try {
    wallet = requireAuthenticatedWallet(request);
  } catch (e) {
    return walletAuthErrorResponse(e);
  }
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const txHash = String(body.txHash ?? "").trim().toLowerCase();
  if (!TX.test(txHash)) return NextResponse.json({ error: "Missing boost transaction." }, { status: 400 });

  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const attempt = await loadAttempt(admin, id);
  if (!attempt || attempt.wallet !== wallet) return NextResponse.json({ error: "This Bingo card isn't yours." }, { status: 403 });
  if (attempt.forfeit_commitment_id == null) return NextResponse.json({ error: "This card can't be topped up." }, { status: 400 });

  const found = await boostsInTx(txHash as `0x${string}`);
  if (found === "pending") return NextResponse.json({ error: "Still confirming — try again in a moment.", retryable: true }, { status: 503 });
  if (found === "failed") return NextResponse.json({ error: "That boost didn't go through, nothing was taken." }, { status: 400 });
  const mine = found.filter((b) => b.commitmentId === Number(attempt.forfeit_commitment_id) && b.creator === wallet);
  if (!mine.length) return NextResponse.json({ error: "That transaction isn't a boost on this card." }, { status: 400 });

  const { error } = await admin.from("bingo_boosts").upsert(
    mine.map((b) => ({
      attempt_id: attempt.id,
      wallet,
      commitment_id: b.commitmentId,
      slot_index: b.slot,
      amount: b.amount,
      tx_hash: txHash,
      log_index: b.logIndex,
    })),
    { onConflict: "tx_hash,log_index", ignoreDuplicates: true },
  );
  if (error) {
    console.error("[bingo/boost] record failed", error);
    return NextResponse.json({ error: "Boost is on your card — we'll catch up on it shortly.", retryable: true }, { status: 503 });
  }
  const boosted = mine.reduce((n, b) => n + b.amount, 0);
  // A top-up is a move: it unlocks this card's held cashback for today.
  const unlocked = await unlockForMove(admin, wallet, { kind: "boost", attemptId: attempt.id, ref: txHash, amount: boosted }).catch((e) => {
    console.error("[bingo/boost] unlock failed", e);
    return 0;
  });
  const standing = await movementRankForCard(admin, attempt.id, wallet, txHash);
  return NextResponse.json({ ok: true, boosted, unlocked, ...standing });
}

/** Whether this top-up is one of the first five of a minimum of 500 G$ on this card today. */
async function movementRankForCard(
  admin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  attemptId: string,
  wallet: string,
  txHash: string,
): Promise<{ ranked: boolean; remainingToday: number }> {
  const cap = MOVEMENT.dailyBoostCap;
  if (movementPhase() !== "live") return { ranked: false, remainingToday: cap };
  const { startIso, endIso } = lagosDayBounds();
  const { data } = await admin
    .from("bingo_boosts")
    .select("tx_hash, amount, created_at, log_index")
    .eq("attempt_id", attemptId)
    .eq("wallet", wallet)
    .gte("created_at", startIso)
    .lt("created_at", endIso)
    .limit(50);
  const counted = (data ?? [])
    .filter((r) => Math.floor(Number(r.amount)) >= MOVEMENT.minG)
    .sort((a, b) => Date.parse(String(a.created_at)) - Date.parse(String(b.created_at)) || Number(a.log_index) - Number(b.log_index));
  const hash = txHash.toLowerCase();
  const index = counted.findIndex((r) => String(r.tx_hash).toLowerCase() === hash);
  const ranked = index >= 0 && index < cap;
  return { ranked, remainingToday: Math.max(0, cap - Math.min(counted.length, cap)) };
}
