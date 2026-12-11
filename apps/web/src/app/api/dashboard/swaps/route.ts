import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { requirePlatformAdmin } from "@/lib/dashboard/require-platform-admin";
import { loadSwapReport } from "@/lib/swap-events";

export const dynamic = "force-dynamic";

/** Admin → Swaps: who opens the Swap sheet, who swaps, which pairs, what fails. */
export async function GET(request: NextRequest) {
  const { error } = await requirePlatformAdmin();
  if (error) return error;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const raw = Number(request.nextUrl.searchParams.get("days"));
  const days = [1, 7, 30, 90].includes(raw) ? raw : 7;
  try {
    return NextResponse.json(await loadSwapReport(admin, days));
  } catch (e) {
    console.error("[dashboard/swaps]", e);
    return NextResponse.json({ error: "Swaps could not be loaded." }, { status: 500 });
  }
}
