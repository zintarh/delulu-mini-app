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
  const read = (cols: string) =>
    admin.from("bank_details").select(cols).order("created_at", { ascending: false }).limit(10_000);
  const base = "id, full_name, address, account_number, bank, account_name, created_at";
  // Before the wallet migration runs, username/wallet live in address ("0x… @name").
  let { data, error: dbError } = await read(`${base}, username, wallet_address, updated_at`);
  if (dbError && (dbError.code === "42703" || dbError.code === "PGRST204")) ({ data, error: dbError } = await read(base));
  if (dbError) return NextResponse.json({ error: dbError.message }, { status: 500 });
  const entries = ((data ?? []) as unknown as Record<string, string | null>[]).map((r) => {
    const legacy = /^(0x[0-9a-f]{40}) @(\S+)$/.exec(r.address ?? "");
    return {
      ...r,
      wallet_address: r.wallet_address ?? legacy?.[1] ?? null,
      username: r.username ?? legacy?.[2] ?? null,
      address: legacy ? null : r.address,
    };
  });
  return NextResponse.json({ entries });
}
