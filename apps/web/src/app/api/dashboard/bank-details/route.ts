import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { requirePlatformAdmin } from "@/lib/dashboard/require-platform-admin";

export const dynamic = "force-dynamic";

/** GET /api/dashboard/bank-details → every entry in full (admins only). */
export async function GET() {
  const { error } = await requirePlatformAdmin();
  if (error) return error;
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "DB unavailable" }, { status: 500 });
  const { data, error: dbError } = await admin
    .from("bank_details")
    .select("id, full_name, address, account_number, bank, account_name, created_at")
    .order("created_at", { ascending: false })
    .limit(10_000);
  if (dbError) return NextResponse.json({ error: dbError.message }, { status: 500 });
  return NextResponse.json({ entries: data ?? [] });
}
