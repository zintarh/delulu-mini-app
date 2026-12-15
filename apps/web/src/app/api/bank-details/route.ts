import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { clientIp, ipSubnet } from "@/lib/faucet/rules";
import { verifyCaptcha } from "@/lib/faucet/turnstile";
import { maskAccount, normalize, validate } from "@/lib/bank-details/rules";

export const dynamic = "force-dynamic";

/** Entries one network (IPv4 /24, IPv6 /48) can add in a day. */
const PER_SUBNET_PER_DAY = 10;

/**
 * GET /api/bank-details → the public list. Masked: name, bank, account name,
 * the last 4 digits and the date. Never the address or the full number.
 */
export async function GET() {
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Not available right now." }, { status: 503 });
  const { data, error } = await admin
    .from("bank_details")
    .select("id, full_name, bank, account_name, account_number, created_at")
    .order("created_at", { ascending: false })
    .limit(5000);
  if (error) return NextResponse.json({ error: "Could not load the list." }, { status: 500 });
  const entries = (data ?? []).map((r) => ({
    id: r.id,
    fullName: r.full_name,
    bank: r.bank,
    accountName: r.account_name,
    account: maskAccount(String(r.account_number)),
    createdAt: r.created_at,
  }));
  return NextResponse.json({ entries }, { headers: { "Cache-Control": "no-store" } });
}

/** POST /api/bank-details { fullName, address, accountNumber, bank, accountName, captchaToken } */
export async function POST(req: NextRequest) {
  const admin = getSupabaseAdmin();
  if (!admin) return NextResponse.json({ error: "Not available right now." }, { status: 503 });

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Send the form as JSON." }, { status: 400 });
  }

  const input = normalize(body);
  const errors = validate(input);
  if (Object.keys(errors).length) return NextResponse.json({ error: "Check the highlighted fields.", errors }, { status: 400 });

  const ip = clientIp(req.headers);
  if (!(await verifyCaptcha(typeof body.captchaToken === "string" ? body.captchaToken : null, ip))) {
    return NextResponse.json({ error: "Please complete the check and try again." }, { status: 400 });
  }

  const subnet = ipSubnet(ip);
  if (subnet) {
    const { count } = await admin
      .from("bank_details")
      .select("id", { count: "exact", head: true })
      .eq("ip_subnet", subnet)
      .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
    if ((count ?? 0) >= PER_SUBNET_PER_DAY) {
      return NextResponse.json({ error: "Too many entries from this network today. Try again tomorrow." }, { status: 429 });
    }
  }

  const { error } = await admin.from("bank_details").insert({
    full_name: input.fullName,
    address: input.address,
    account_number: input.accountNumber,
    bank: input.bank,
    account_name: input.accountName,
    ip_subnet: subnet,
  });
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "This account is already on the list.", errors: { accountNumber: "Already submitted for this bank." } }, { status: 409 });
    }
    console.error("[bank-details] insert failed", error.message);
    return NextResponse.json({ error: "Could not save. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
