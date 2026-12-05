import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { movementPhase } from "@/lib/movement/config";
import { emptyMovementView, movementView } from "@/lib/movement/report";

export const dynamic = "force-dynamic";

/** The week's boards, scored from recorded top-ups and cheers. */
export async function GET(req: NextRequest) {
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "The board is unavailable right now." }, { status: 500 });
  const wallet = req.nextUrl.searchParams.get("wallet");
  if (movementPhase() === "before") return NextResponse.json(emptyMovementView(wallet));
  try {
    return NextResponse.json(await movementView(admin, wallet));
  } catch (e) {
    console.error("[movement]", e);
    return NextResponse.json({ error: "The board could not be loaded." }, { status: 500 });
  }
}
