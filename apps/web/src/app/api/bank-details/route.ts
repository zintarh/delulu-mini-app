import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { clientIp, ipSubnet } from "@/lib/faucet/rules";
import { verifyCaptcha } from "@/lib/faucet/turnstile";
import { normalize, validate } from "@/lib/bank-details/rules";

export const dynamic = "force-dynamic";

/** Entries one network (IPv4 /24, IPv6 /48) can add in a day. */
const PER_SUBNET_PER_DAY = 10;

/** POST /api/bank-details { fullName, username, walletAddress, accountNumber, bank, accountName, captchaToken } */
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

  const row = {
    full_name: input.fullName,
    account_number: input.accountNumber,
    bank: input.bank,
    account_name: input.accountName,
    ip_subnet: subnet,
  };
  let { error } = await admin.from("bank_details").insert({ ...row, username: input.username, wallet_address: input.walletAddress });
  // Until docs/migrations/20261216_bank_details_wallet.sql runs there are no
  // username/wallet columns: keep both in the old address column instead.
  if (error && (error.code === "PGRST204" || error.code === "42703")) {
    ({ error } = await admin.from("bank_details").insert({ ...row, address: `${input.walletAddress} @${input.username}` }));
  }
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "This account is already on the list.", errors: { accountNumber: "Already submitted for this bank." } }, { status: 409 });
    }
    console.error("[bank-details] insert failed", error.message);
    return NextResponse.json({ error: "Could not save. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true }, { status: 201 });
}
