import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { isShareToken, readPaid } from "@/lib/bank-details/share";
import { deluluVotes } from "@/lib/bank-details/voted";
import { ShareList, type ShareRow } from "./list";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Bank details · Delulu",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** Every entry in full, for whoever holds the private link. Wrong or old link: 404. */
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const admin = getSupabaseAdmin();
  if (!admin || !(await isShareToken(admin, token))) notFound();
  const paid = await readPaid(admin);
  const { data } = await admin
    .from("bank_details")
    .select("id, full_name, username, wallet_address, address, bank, account_number, account_name, created_at, updated_at")
    .order("created_at", { ascending: false })
    .limit(10_000);
  const rows: ShareRow[] = (data ?? []).map((r) => {
    // Entries saved before the wallet columns: "0x… @username" in address.
    const legacy = /^(0x[0-9a-f]{40}) @(\S+)$/.exec(String(r.address ?? ""));
    return {
      id: String(r.id),
      name: String(r.full_name),
      username: (r.username as string | null) ?? legacy?.[2] ?? "",
      wallet: (r.wallet_address as string | null) ?? legacy?.[1] ?? "",
      bank: String(r.bank),
      account: String(r.account_number),
      accountName: String(r.account_name),
      at: String(r.updated_at ?? r.created_at),
      paidAt: paid[String(r.id)] ?? null,
      voted: null,
    };
  });
  // Checked live on the Flow State council each time the page loads.
  const votes = await deluluVotes(rows.map((r) => r.wallet).filter(Boolean));
  for (const r of rows) r.voted = r.wallet ? (votes.get(r.wallet.toLowerCase()) ?? null) : null;

  return (
    <main className="h-dvh overflow-y-auto bg-[#f7f7f5] px-4 py-10 font-body text-[#161615] sm:py-14">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex items-center gap-2">
          <img src="/brand/lulu.svg" alt="" className="h-8 w-8" />
          <span className="text-lg font-bold tracking-tight">delulu</span>
        </div>
        <section className="rounded-2xl border border-[#ecece6] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.04)] sm:p-7">
          <h1 className="text-2xl font-bold tracking-tight">Bank details</h1>
          <p className="mt-1 mb-5 text-[15px] text-[#6b6b64]">{rows.length.toLocaleString()} entries · private link, please don&apos;t forward it.</p>
          <ShareList token={token} initial={rows} />
        </section>
      </div>
    </main>
  );
}
