"use client";

import { useEffect, useMemo, useState } from "react";

type Entry = { id: string; fullName: string; bank: string; accountName: string; account: string; createdAt: string };

const date = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function EntriesList() {
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");

  const load = () => {
    setError(null);
    fetch("/api/bank-details", { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "Could not load the list.");
        setEntries(d.entries ?? []);
      })
      .catch((e: Error) => setError(e.message));
  };
  useEffect(load, []);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!entries) return [];
    return t ? entries.filter((e) => `${e.fullName} ${e.bank} ${e.accountName}`.toLowerCase().includes(t)) : entries;
  }, [entries, q]);

  if (error) {
    return (
      <div className="py-10 text-center">
        <p className="font-bold text-[#a12f2f]">{error}</p>
        <button onClick={load} className="mt-3 rounded-2xl bg-[#161615] px-5 py-2.5 font-black text-white">Try again</button>
      </div>
    );
  }
  if (!entries) {
    return (
      <div className="space-y-2 py-2" aria-busy="true">
        {[0, 1, 2, 3].map((i) => <div key={i} className="h-14 animate-pulse rounded-2xl bg-[#f4f4f0] motion-reduce:animate-none" />)}
      </div>
    );
  }

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-black">
          <span className="rounded-full bg-[#f6c324] px-3 py-1 text-[#161615]">{entries.length.toLocaleString()}</span>{" "}
          {entries.length === 1 ? "person" : "people"} on the list
        </p>
        <label className="w-full sm:w-64">
          <span className="sr-only">Search the list</span>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search name or bank"
            className="w-full rounded-2xl border-2 border-[#d9d9d2] px-4 py-2.5 text-base font-bold outline-none focus:border-[#161615]"
          />
        </label>
      </div>

      {shown.length === 0 ? (
        <div className="flex flex-col items-center py-12 text-center">
          <img src="/brand/lulu.svg" alt="" className="h-16 w-16 opacity-80" />
          <p className="mt-3 font-bold text-[#5c5c56]">{entries.length ? "No one matches that search." : "No one yet. Be the first!"}</p>
        </div>
      ) : (
        <>
          {/* Phones: cards */}
          <ul className="mt-4 space-y-2 sm:hidden">
            {shown.map((e) => (
              <li key={e.id} className="rounded-2xl bg-[#f4f4f0] px-4 py-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-black">{e.fullName}</span>
                  <span className="text-xs font-bold text-[#8a8a82]">{date(e.createdAt)}</span>
                </div>
                <div className="mt-1 text-sm font-bold text-[#5c5c56]">{e.bank} · <span className="font-mono">{e.account}</span></div>
                <div className="text-sm font-bold text-[#5c5c56]">{e.accountName}</div>
              </li>
            ))}
          </ul>
          {/* Wider screens: table */}
          <div className="mt-4 hidden overflow-x-auto sm:block">
            <table className="w-full border-separate border-spacing-y-1.5 text-left">
              <thead>
                <tr className="text-sm text-[#8a8a82]">
                  {["Name", "Bank", "Account", "Account name", "Added"].map((h) => <th key={h} className="px-4 pb-1 font-black">{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {shown.map((e, i) => (
                  <tr key={e.id} className={i % 2 ? "bg-white" : "bg-[#f4f4f0]"}>
                    <td className="rounded-l-2xl px-4 py-3 font-black">{e.fullName}</td>
                    <td className="px-4 py-3 font-bold">{e.bank}</td>
                    <td className="px-4 py-3 font-mono font-bold">{e.account}</td>
                    <td className="px-4 py-3 font-bold">{e.accountName}</td>
                    <td className="rounded-r-2xl px-4 py-3 text-sm font-bold text-[#8a8a82]">{date(e.createdAt)}</td>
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
