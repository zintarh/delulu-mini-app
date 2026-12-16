import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { isShareToken, setPaid } from "@/lib/bank-details/share";

export const dynamic = "force-dynamic";

/** POST { id, paid } — tick an entry paid from the private list. Same secret as the page. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = getSupabaseAdmin();
  if (!admin || !(await isShareToken(admin, token))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { id?: unknown; paid?: unknown };
  const id = typeof body.id === "string" ? body.id : "";
  if (!/^[0-9a-f-]{36}$/.test(id) || typeof body.paid !== "boolean") return NextResponse.json({ error: "Bad request" }, { status: 400 });
  const { data: exists } = await admin.from("bank_details").select("id").eq("id", id).maybeSingle();
  if (!exists) return NextResponse.json({ error: "No such entry" }, { status: 404 });
  try {
    const paid = await setPaid(admin, id, body.paid);
    return NextResponse.json({ ok: true, paidAt: paid[id] ?? null });
  } catch (e) {
    console.error("[bank-details/paid]", e);
    return NextResponse.json({ error: "Could not save. Try again." }, { status: 500 });
  }
}
