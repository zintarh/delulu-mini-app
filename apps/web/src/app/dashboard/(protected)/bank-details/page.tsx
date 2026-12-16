"use client";

import { useEffect, useState } from "react";
import { DashboardPage } from "@/components/dashboard/dashboard-ui";
import { adminFetch } from "@/components/admin/reward-engine-ui";

type Row = { id: string; full_name: string; username: string | null; wallet_address: string | null; address: string | null; account_number: string; bank: string; account_name: string; created_at: string; updated_at?: string | null };

/** Full entries from the public /bank-details form (admins only). */
export default function BankDetailsAdminPage() {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    adminFetch<{ entries: Row[] }>("/api/dashboard/bank-details")
      .then((d) => setRows(d.entries ?? []))
      .catch((e: Error) => setError(e.message));
  }, []);

  const copyCsv = async () => {
    if (!rows) return;
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [["Name", "Username", "Wallet", "Bank", "Account number", "Account name", "Address (old form)", "Added"], ...rows.map((r) => [r.full_name, r.username ?? "", r.wallet_address ?? "", r.bank, r.account_number, r.account_name, r.address ?? "", r.created_at])]
      .map((line) => line.map(cell).join(","))
      .join("\n");
    try {
      await navigator.clipboard.writeText(csv);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Could not copy. Your browser blocked the clipboard.");
    }
  };

  return (
    <DashboardPage>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black">Bank details</h1>
          <p className="text-sm text-muted-foreground">Full entries from the public form at /bank-details. Keep these private.</p>
        </div>
        <button onClick={copyCsv} disabled={!rows?.length} className="rounded-xl bg-foreground px-4 py-2 text-sm font-bold text-background disabled:opacity-50">
          {copied ? "Copied" : "Copy as CSV"}
        </button>
      </div>
      {error ? <p className="mt-4 text-sm font-bold text-red-600">{error}</p> : null}
      {!rows && !error ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p> : null}
      {rows ? (
        <div className="mt-4 overflow-x-auto rounded-xl border">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/50">
              <tr>{["Name", "Username", "Wallet", "Bank", "Account number", "Account name", "Added"].map((h) => <th key={h} className="px-3 py-2 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-2 font-semibold">{r.full_name}</td>
                  <td className="px-3 py-2">{r.username ? `@${r.username}` : "—"}</td>
                  <td className="px-3 py-2 font-mono text-xs" title={r.address ?? undefined}>{r.wallet_address ?? "—"}{r.address ? <span className="block font-sans text-[11px] text-muted-foreground">Address: {r.address}</span> : null}</td>
                  <td className="px-3 py-2">{r.bank}</td>
                  <td className="px-3 py-2 font-mono">{r.account_number}</td>
                  <td className="px-3 py-2">{r.account_name}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                    {new Date(r.created_at).toLocaleString()}
                    {r.updated_at ? <span className="block text-xs">Updated {new Date(r.updated_at).toLocaleString()}</span> : null}
                  </td>
                </tr>
              ))}
              {rows.length === 0 ? <tr><td colSpan={7} className="px-3 py-6 text-center text-muted-foreground">No entries yet.</td></tr> : null}
            </tbody>
          </table>
        </div>
      ) : null}
    </DashboardPage>
  );
}
