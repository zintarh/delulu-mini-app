import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { weekTwoFor } from "@/lib/retention/week-two-server";

export const dynamic = "force-dynamic";

/** Week Two bonus standing for Home (lib/retention/week-two.ts). */
export async function GET(req: Request) {
  const address = new URL(req.url).searchParams.get("address")?.trim().toLowerCase() ?? "";
  if (!/^0x[0-9a-f]{40}$/.test(address)) return NextResponse.json({ error: "address required" }, { status: 400 });
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  try {
    const state = await weekTwoFor(admin, address);
    return NextResponse.json(state, { headers: { "Cache-Control": "private, max-age=60" } });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
