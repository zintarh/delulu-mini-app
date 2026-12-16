import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { clientIp, ipSubnet } from "@/lib/faucet/rules";
import { verifyCaptcha } from "@/lib/faucet/turnstile";
import { entryHasWallet, normalize, sameAccountName, validate } from "@/lib/bank-details/rules";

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

  // Already submitted (same bank + account number): fill in the wallet and
  // username on that entry instead of refusing. Only while it has no wallet,
  // and only with the same account name, so a stranger who knows the number
  // can't redirect it. Later changes go through the team (admin page).
  const existing = await findEntry(admin, input.bank, input.accountNumber);
  if (existing === "no_columns") {
    return NextResponse.json({ error: "Updating details isn't available yet. Please try again later." }, { status: 503 });
  }
  if (existing) {
    if (entryHasWallet(existing)) {
      return NextResponse.json(
        { error: "This account already has a wallet on file. Message the Delulu team to change it.", errors: { accountNumber: "Already submitted with a wallet." } },
        { status: 409 },
      );
    }
    if (!sameAccountName(existing.account_name, input.accountName)) {
      return NextResponse.json(
        { error: "To update your details, use the same account name you sent the first time.", errors: { accountName: "Doesn't match the first submission." } },
        { status: 409 },
      );
    }
    const { error: upError } = await admin
      .from("bank_details")
      .update({ full_name: input.fullName, username: input.username, wallet_address: input.walletAddress, updated_at: new Date().toISOString() })
      .eq("id", existing.id)
      .is("wallet_address", null); // never overwrite a wallet, even in a race
    if (upError) {
      console.error("[bank-details] update failed", upError.message);
      return NextResponse.json({ error: "Could not save. Please try again." }, { status: 500 });
    }
    return NextResponse.json({ ok: true, updated: true }, { status: 200 });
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

type Admin = NonNullable<ReturnType<typeof getSupabaseAdmin>>;
type Entry = { id: string; account_name: string; address: string | null; wallet_address: string | null };

/** The entry for this bank account, null when there is none, "no_columns" before the wallet migration. */
async function findEntry(admin: Admin, bank: string, accountNumber: string): Promise<Entry | null | "no_columns"> {
  const { data, error } = await admin
    .from("bank_details")
    .select("id, account_name, address, wallet_address, updated_at")
    .eq("bank", bank)
    .eq("account_number", accountNumber)
    .maybeSingle();
  if (error) {
    if (error.code === "42703" || error.code === "PGRST204") {
      // Before the migration: an existing entry can't be updated, but a new one can still be added.
      const { data: old } = await admin.from("bank_details").select("id").eq("bank", bank).eq("account_number", accountNumber).maybeSingle();
      return old ? "no_columns" : null;
    }
    throw new Error(`[bank-details] lookup: ${error.message}`);
  }
  return (data as Entry | null) ?? null;
}
