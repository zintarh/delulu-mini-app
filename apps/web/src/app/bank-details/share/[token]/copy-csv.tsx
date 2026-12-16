"use client";

import { useState } from "react";

export type ShareRow = { id: string; name: string; username: string; wallet: string; bank: string; account: string; accountName: string; at: string };

export function CopyCsv({ rows }: { rows: ShareRow[] }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    const cell = (v: string) => `"${v.replace(/"/g, '""')}"`;
    const csv = [["Name", "Username", "Bank", "Account number", "Account name", "Wallet", "Date"], ...rows.map((r) => [r.name, r.username, r.bank, r.account, r.accountName, r.wallet, r.at])]
      .map((line) => line.map(cell).join(","))
      .join("\n");
    try {
      await navigator.clipboard.writeText(csv);
      setState("copied");
    } catch {
      setState("failed");
    }
    setTimeout(() => setState("idle"), 2000);
  };
  return (
    <button onClick={copy} disabled={!rows.length} className="rounded-xl border border-[#e4e4de] bg-white px-4 py-2 text-sm font-semibold disabled:opacity-50">
      {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : "Copy as CSV"}
    </button>
  );
}
