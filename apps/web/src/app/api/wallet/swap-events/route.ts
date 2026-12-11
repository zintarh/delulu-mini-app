import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { requireAuthenticatedWallet, walletAuthErrorResponse } from "@/lib/auth/wallet-session";
import { SwapEventError, recordSwapEvent } from "@/lib/swap-events";

export const dynamic = "force-dynamic";

/** POST { kind: "open" | "swap" | "fail", from, to, amountIn, amountOut, txHash?, error? } — Swap sheet usage. */
export async function POST(request: NextRequest) {
  let wallet: string;
  try {
    wallet = requireAuthenticatedWallet(request);
  } catch (e) {
    return walletAuthErrorResponse(e);
  }
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  try {
    await recordSwapEvent(admin, wallet, body);
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof SwapEventError) return NextResponse.json({ error: e.message }, { status: 400 });
    console.error("[swap-events] record failed", e);
    return NextResponse.json({ error: "Couldn't record that." }, { status: 500 });
  }
}
