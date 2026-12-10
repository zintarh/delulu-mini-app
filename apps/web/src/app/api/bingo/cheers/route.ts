import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { requireAuthenticatedWallet, walletAuthErrorResponse } from "@/lib/auth/wallet-session";
import { CheerError, CheerPendingError, cheerableCard, recordCheer } from "@/lib/bingo/cheers-server";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** GET ?attemptId= — can this card be cheered (owner whitelisted on GoodDollar)? Checked before any G$ is sent. */
export async function GET(request: NextRequest) {
  const attemptId = request.nextUrl.searchParams.get("attemptId")?.trim() ?? "";
  if (!attemptId) return NextResponse.json({ error: "attemptId is required" }, { status: 400 });
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  return NextResponse.json({ cheerable: await cheerableCard(admin, attemptId) });
}

/** POST { attemptId, txHash, amount } — count a cheer once RewardVault.cheer is on-chain. */
export async function POST(request: NextRequest) {
  let wallet: string;
  try {
    wallet = requireAuthenticatedWallet(request);
  } catch (e) {
    return walletAuthErrorResponse(e);
  }
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const body = await request.json().catch(() => ({}));
  const attemptId = String(body.attemptId ?? "");
  const txHash = String(body.txHash ?? "").toLowerCase();
  const amount = Number(body.amount);
  if (!attemptId || !/^0x[0-9a-f]{64}$/.test(txHash)) return NextResponse.json({ error: "Missing cheer details." }, { status: 400 });
  try {
    await recordCheer(admin, wallet, attemptId, txHash as `0x${string}`, amount);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof CheerPendingError) return NextResponse.json({ pending: true, error: e.message }, { status: 202 });
    if (e instanceof CheerError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("[cheers] record failed", e);
    return NextResponse.json({ error: "Couldn't count that cheer — try again in a moment." }, { status: 500 });
  }
}
