import { NextRequest, NextResponse } from "next/server";
import { getAddress, isAddress } from "viem";
import { requireAuthenticatedWallet, walletAuthErrorResponse } from "@/lib/auth/wallet-session";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { heldCashback } from "@/lib/rewards/move-gate";

export const dynamic = "force-dynamic";

export type HeldCashbackDto = { total: number; cards: { amount: number; slug: string | null; title: string | null; unlockBy: "top_up" | "cheer" }[] };

/** GET /api/rewards/held?address=0x… — today's proof cashback waiting for a move (a top-up on the card; a cheer where there's nothing to top up). */
export async function GET(request: NextRequest) {
  const raw = request.nextUrl.searchParams.get("address")?.trim() ?? "";
  if (!isAddress(raw)) return NextResponse.json({ error: "Valid address is required" }, { status: 400 });
  const wallet = getAddress(raw).toLowerCase();
  try {
    requireAuthenticatedWallet(request, wallet);
  } catch (err) {
    return walletAuthErrorResponse(err);
  }
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const held = await heldCashback(admin, wallet);
  const ids = held.cards.map((c) => c.attemptId).filter((x): x is string => !!x);
  const { data: attempts } = ids.length
    ? await admin.from("bingo_attempts").select("id, bingo_campaigns!inner(slug, title)").in("id", ids)
    : { data: [] as unknown[] };
  const byId = new Map(
    ((attempts ?? []) as { id: string; bingo_campaigns: { slug: string; title: string } | { slug: string; title: string }[] }[]).map((a) => {
      const c = Array.isArray(a.bingo_campaigns) ? a.bingo_campaigns[0] : a.bingo_campaigns;
      return [a.id, c] as const;
    }),
  );
  const body: HeldCashbackDto = {
    total: held.total,
    cards: held.cards.map((c) => ({ amount: c.amount, slug: c.attemptId ? byId.get(c.attemptId)?.slug ?? null : null, title: c.attemptId ? byId.get(c.attemptId)?.title ?? null : null, unlockBy: c.unlockBy })),
  };
  return NextResponse.json(body);
}
