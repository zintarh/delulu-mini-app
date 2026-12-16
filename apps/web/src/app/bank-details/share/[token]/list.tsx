"use client";

import { useMemo, useState } from "react";
import { Check, Copy } from "lucide-react";

export type ShareRow = {
  id: string;
  name: string;
  username: string;
  wallet: string;
  bank: string;
  account: string;
  accountName: string;
  at: string;
  paidAt: string | null;
  /** Voted for Delulu on Flow State. null = no wallet, or the check failed. */
  voted: boolean | null;
};

type Filter = "all" | "unpaid" | "paid";

/** Account number with a copy button next to it. */
function CopyNumber({ value }: { value: string }) {
  const [done, setDone] = useState(false);
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="font-mono">{value}</span>
      <button
        type="button"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value);
            setDone(true);
            setTimeout(() => setDone(false), 1500);
          } catch {
            /* clipboard blocked: the number is still on screen */
          }
        }}
        aria-label={done ? "Copied" : `Copy account number ${value}`}
        title={done ? "Copied" : "Copy"}
        className="rounded-md p-1 text-[#8a8a82] transition hover:bg-[#f2f2ee] hover:text-[#161615]"
      >
        {done ? <Check className="h-3.5 w-3.5 text-[#157041]" /> : <Copy className="h-3.5 w-3.5" />}
      </button>
    </span>
  );
}

function Voted({ r }: { r: ShareRow }) {
  if (!r.wallet) return <span className="text-xs text-[#a8a8a0]">No wallet</span>;
  if (r.voted === null) return <span className="text-xs text-[#a8a8a0]">Couldn&apos;t check</span>;
  return r.voted ? (
    <span className="whitespace-nowrap rounded-md bg-[#e8f5ee] px-2 py-0.5 text-xs font-semibold text-[#157041]">✓ Voted</span>
  ) : (
    <span className="whitespace-nowrap rounded-md bg-[#fdf0f0] px-2 py-0.5 text-xs font-semibold text-[#a12f2f]">Not voted</span>
  );
}

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function ShareList({ token, initial }: { token: string; initial: ShareRow[] }) {
  const [rows, setRows] = useState(initial);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [saving, setSaving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const counts = useMemo(() => {
    const paid = rows.filter((r) => r.paidAt).length;
    return {
      all: rows.length,
      paid,
      unpaid: rows.length - paid,
      voted: rows.filter((r) => r.voted === true).length,
      notVoted: rows.filter((r) => r.voted === false).length,
      noWallet: rows.filter((r) => !r.wallet).length,
    };
  }, [rows]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase().replace(/^@/, "");
    return rows.filter((r) => {
      if (filter === "paid" && !r.paidAt) return false;
      if (filter === "unpaid" && r.paidAt) return false;
      if (!t) return true;
      return [r.name, r.username, r.bank, r.account, r.accountName, r.wallet].some((v) => v.toLowerCase().includes(t));
    });
  }, [rows, q, filter]);

  async function togglePaid(row: ShareRow) {
    const paid = !row.paidAt;
    setSaving(row.id);
    setError(null);
    try {
      const res = await fetch(`/api/bank-details/share/${token}/paid`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: row.id, paid }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Could not save. Try again.");
      setRows((rs) => rs.map((r) => (r.id === row.id ? { ...r, paidAt: data.paidAt ?? null } : r)));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save. Try again.");
    } finally {
      setSaving(null);
    }
  }

  async function copyCsv() {
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [
      ["Name", "Username", "Bank", "Account number", "Account name", "Wallet", "Voted for Delulu", "Date", "Paid"],
      ...shown.map((r) => [r.name, r.username, r.bank, r.account, r.accountName, r.wallet, r.voted === null ? "" : r.voted ? "yes" : "no", r.at, r.paidAt ?? ""]),
    ]
      .map((line) => line.map(cell).join(","))
      .join("\n");
    try {
      await navigator.clipboard.writeText(csv);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Your browser blocked the clipboard.");
    }
  }

  const PaidButton = ({ r }: { r: ShareRow }) => (
    <button
      type="button"
      onClick={() => togglePaid(r)}
      disabled={saving === r.id}
      title={r.paidAt ? `Paid ${date(r.paidAt)}. Click to undo.` : "Mark as paid"}
      className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
        r.paidAt ? "bg-[#e8f5ee] text-[#157041] hover:bg-[#dcefe4]" : "border border-[#e4e4de] bg-white text-[#161615] hover:bg-[#f7f7f5]"
      }`}
    >
      {saving === r.id ? "Saving…" : r.paidAt ? "✓ Paid" : "Mark as paid"}
    </button>
  );

  return (
    <div>
      <div className="mb-4 grid grid-cols-3 gap-2">
        {[
          { label: "Voted for Delulu", n: counts.voted, tone: "bg-[#e8f5ee] text-[#157041]" },
          { label: "Not voted", n: counts.notVoted, tone: "bg-[#fdf0f0] text-[#a12f2f]" },
          { label: "No wallet yet", n: counts.noWallet, tone: "bg-[#f2f2ee] text-[#6b6b64]" },
        ].map((c) => (
          <div key={c.label} className={`rounded-xl px-3 py-2.5 ${c.tone}`}>
            <div className="text-2xl font-bold tabular-nums leading-none">{c.n}</div>
            <div className="mt-1 text-xs font-semibold">{c.label}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="inline-flex rounded-xl bg-[#f2f2ee] p-1" role="tablist" aria-label="Filter">
          {(["all", "unpaid", "paid"] as const).map((f) => (
            <button
              key={f}
              type="button"
              role="tab"
              aria-selected={filter === f}
              onClick={() => setFilter(f)}
              className={`rounded-lg px-3.5 py-1.5 text-sm font-semibold capitalize transition ${filter === f ? "bg-white text-[#161615] shadow-sm" : "text-[#6b6b64] hover:text-[#161615]"}`}
            >
              {f} <span className="tabular-nums text-[#8a8a82]">{counts[f]}</span>
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <label className="flex-1 sm:w-64 sm:flex-none">
            <span className="sr-only">Search</span>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, bank, account, wallet"
              className="w-full rounded-xl border border-[#e4e4de] bg-white px-3.5 py-2 text-sm outline-none focus:border-[#161615]"
            />
          </label>
          <button type="button" onClick={copyCsv} disabled={!shown.length} className="whitespace-nowrap rounded-xl border border-[#e4e4de] bg-white px-3.5 py-2 text-sm font-semibold disabled:opacity-50">
            {copied ? "Copied" : "Copy CSV"}
          </button>
        </div>
      </div>

      {error ? <p role="alert" className="mt-3 rounded-xl bg-[#fdf0f0] px-3.5 py-2.5 text-sm text-[#a12f2f]">{error}</p> : null}

      {shown.length === 0 ? (
        <p className="py-12 text-center text-[#6b6b64]">{rows.length ? "Nothing matches." : "No entries yet."}</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-[#f0f0eb] md:hidden">
            {shown.map((r) => (
              <li key={r.id} className="py-3.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-semibold">{r.name}</div>
                    {r.username ? <div className="text-sm text-[#6b6b64]">@{r.username}</div> : null}
                  </div>
                  <PaidButton r={r} />
                </div>
                <div className="mt-1.5 flex flex-wrap items-center gap-x-1.5 text-sm">{r.bank} · <CopyNumber value={r.account} /></div>
                <div className="text-sm text-[#6b6b64]">{r.accountName}</div>
                <div className="mt-0.5 break-all font-mono text-xs text-[#6b6b64]">{r.wallet || "No wallet yet"}</div>
                <div className="mt-1.5"><Voted r={r} /></div>
                <div className="mt-1 text-xs text-[#8a8a82]">{date(r.at)}</div>
              </li>
            ))}
          </ul>
          <div className="mt-4 hidden overflow-x-auto md:block">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[#ecece6] text-xs uppercase tracking-wide text-[#8a8a82]">
                  {["Name", "Username", "Bank", "Account number", "Account name", "Wallet", "Voted", "Date", ""].map((h, i) => <th key={i} className="px-3 py-2.5 font-semibold">{h}</th>)}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#f0f0eb]">
                {shown.map((r) => (
                  <tr key={r.id} className={r.paidAt ? "bg-[#fafcfa]" : undefined}>
                    <td className="px-3 py-3 font-semibold">{r.name}</td>
                    <td className="px-3 py-3 text-[#6b6b64]">{r.username ? `@${r.username}` : "—"}</td>
                    <td className="px-3 py-3">{r.bank}</td>
                    <td className="whitespace-nowrap px-3 py-3"><CopyNumber value={r.account} /></td>
                    <td className="px-3 py-3">{r.accountName}</td>
                    <td className="px-3 py-3 font-mono text-xs text-[#6b6b64]">{r.wallet || "No wallet yet"}</td>
                    <td className="px-3 py-3"><Voted r={r} /></td>
                    <td className="whitespace-nowrap px-3 py-3 text-[#8a8a82]">{date(r.at)}</td>
                    <td className="px-3 py-3 text-right"><PaidButton r={r} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
