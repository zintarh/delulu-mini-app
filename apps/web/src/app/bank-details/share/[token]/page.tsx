import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/push/supabase";
import { isShareToken } from "@/lib/bank-details/share";
import { CopyCsv, type ShareRow } from "./copy-csv";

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
    };
  });
  const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

  return (
    <main className="min-h-dvh bg-[#f7f7f5] px-4 py-10 font-body text-[#161615] sm:py-14">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <img src="/brand/lulu.svg" alt="" className="h-8 w-8" />
            <span className="text-lg font-bold tracking-tight">delulu</span>
          </div>
          <CopyCsv rows={rows} />
        </div>
        <section className="rounded-2xl border border-[#ecece6] bg-white p-5 shadow-[0_1px_2px_rgba(0,0,0,0.04),0_8px_24px_rgba(0,0,0,0.04)] sm:p-7">
          <h1 className="text-2xl font-bold tracking-tight">Bank details</h1>
          <p className="mt-1 mb-6 text-[15px] text-[#6b6b64]">{rows.length.toLocaleString()} entries · private link, please don&apos;t forward it.</p>
          {rows.length === 0 ? (
            <p className="py-10 text-center text-[#6b6b64]">No entries yet.</p>
          ) : (
            <>
              <ul className="divide-y divide-[#f0f0eb] md:hidden">
                {rows.map((r) => (
                  <li key={r.id} className="py-3.5">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="font-semibold">{r.name}</span>
                      <span className="text-xs text-[#8a8a82]">{date(r.at)}</span>
                    </div>
                    {r.username ? <div className="text-sm text-[#6b6b64]">@{r.username}</div> : null}
                    <div className="mt-1 text-sm">{r.bank} · <span className="font-mono">{r.account}</span> · {r.accountName}</div>
                    <div className="mt-0.5 break-all font-mono text-xs text-[#6b6b64]">{r.wallet || "No wallet yet"}</div>
                  </li>
                ))}
              </ul>
              <div className="hidden overflow-x-auto md:block">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-[#ecece6] text-xs uppercase tracking-wide text-[#8a8a82]">
                      {["Name", "Username", "Bank", "Account number", "Account name", "Wallet", "Date"].map((h) => <th key={h} className="px-3 py-2.5 font-semibold">{h}</th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#f0f0eb]">
                    {rows.map((r) => (
                      <tr key={r.id}>
                        <td className="px-3 py-3 font-semibold">{r.name}</td>
                        <td className="px-3 py-3 text-[#6b6b64]">{r.username ? `@${r.username}` : "—"}</td>
                        <td className="px-3 py-3">{r.bank}</td>
                        <td className="px-3 py-3 font-mono">{r.account}</td>
                        <td className="px-3 py-3">{r.accountName}</td>
                        <td className="px-3 py-3 font-mono text-xs text-[#6b6b64]">{r.wallet || "No wallet yet"}</td>
                        <td className="whitespace-nowrap px-3 py-3 text-[#8a8a82]">{date(r.at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </main>
  );
}
