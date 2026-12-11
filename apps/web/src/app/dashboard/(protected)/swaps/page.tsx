"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { DashboardPage } from "@/components/dashboard/dashboard-ui";
import { adminFetch } from "@/components/admin/reward-engine-ui";
import type { SwapReport } from "@/lib/swap-events";
import { cn } from "@/lib/utils";

const RANGES = [1, 7, 30, 90] as const;
const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : "—");
const short = (w: string) => `${w.slice(0, 6)}…${w.slice(-4)}`;

function ago(iso: string): string {
  const m = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 1) return "just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.floor(h / 24)}d ago`;
}

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-background px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-extrabold tabular-nums">{value}</p>
      {sub ? <p className="text-[11px] text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

/** Admin → Swaps: how many people use the in-app Swap, which pairs, and what fails. */
export default function SwapsPage() {
  const [days, setDays] = useState<(typeof RANGES)[number]>(7);
  const [data, setData] = useState<SwapReport | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try {
      setData(await adminFetch<SwapReport>(`/api/dashboard/swaps?days=${days}`));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [days]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <DashboardPage>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">Swaps</h1>
          <p className="text-sm text-muted-foreground">Rewards → Swap: CELO, USDT and G$, through Uniswap on Celo.</p>
        </div>
        <div className="flex items-center gap-2">
          {RANGES.map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => setDays(d)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-sm font-semibold",
                d === days ? "border-foreground bg-foreground text-background" : "border-border",
              )}
            >
              {d === 1 ? "24h" : `${d}d`}
            </button>
          ))}
          <button type="button" onClick={() => void load()} className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold">
            <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} /> Refresh
          </button>
        </div>
      </div>

      {err ? <p className="mt-4 rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-600">{err}</p> : null}

      {data && !data.tableReady ? (
        <p className="mt-4 rounded-lg border border-orange/40 bg-orange/10 px-3 py-2 text-sm">
          Tracking isn&apos;t switched on yet. Run <code>docs/migrations/20261211_wallet_swaps.sql</code> in the Supabase SQL editor.
        </p>
      ) : null}

      {data?.tableReady ? (
        <>
          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
            <Tile label="Opened Swap" value={fmt(data.opened)} sub="people" />
            <Tile label="Swapped" value={fmt(data.swappers)} sub={`people · ${pct(data.swappers, data.opened)} of openers`} />
            <Tile label="Swaps" value={fmt(data.swaps)} sub="confirmed on Celo" />
            <Tile label="Failed" value={fmt(data.failures)} sub={`${fmt(data.failedPeople)} people`} />
            <Tile label="Swapped ever" value={fmt(data.swappersAllTime)} sub="people, all time" />
          </div>

          <section className="mt-5 rounded-xl border border-border p-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wide">By pair</h2>
            {data.pairs.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No swaps in this range.</p>
            ) : (
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="py-1">Pair</th>
                    <th className="py-1 text-right">Swaps</th>
                    <th className="py-1 text-right">People</th>
                    <th className="py-1 text-right">Paid in</th>
                  </tr>
                </thead>
                <tbody>
                  {data.pairs.map((p) => (
                    <tr key={p.pair} className="border-t border-border">
                      <td className="py-1.5 font-semibold">{p.pair}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmt(p.swaps)}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmt(p.people)}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        {fmt(p.amountIn)} {p.fromToken}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          <section className="mt-5 rounded-xl border border-border p-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wide">By day</h2>
            {data.daily.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nothing yet.</p>
            ) : (
              <table className="mt-2 w-full text-sm">
                <thead className="text-left text-[11px] uppercase text-muted-foreground">
                  <tr>
                    <th className="py-1">Day (UTC)</th>
                    <th className="py-1 text-right">Opened</th>
                    <th className="py-1 text-right">Swapped</th>
                    <th className="py-1 text-right">Swaps</th>
                  </tr>
                </thead>
                <tbody>
                  {data.daily.map((d) => (
                    <tr key={d.day} className="border-t border-border">
                      <td className="py-1.5">{d.day}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmt(d.opened)}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmt(d.swappers)}</td>
                      <td className="py-1.5 text-right tabular-nums">{fmt(d.swaps)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>

          {data.topErrors.length ? (
            <section className="mt-5 rounded-xl border border-border p-4">
              <h2 className="text-sm font-extrabold uppercase tracking-wide">What fails</h2>
              <ul className="mt-2 space-y-1 text-sm">
                {data.topErrors.map((e) => (
                  <li key={e.error} className="flex justify-between gap-3 border-t border-border pt-1.5">
                    <span className="min-w-0 break-words">{e.error}</span>
                    <span className="shrink-0 tabular-nums font-semibold">{fmt(e.count)}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="mt-5 rounded-xl border border-border p-4">
            <h2 className="text-sm font-extrabold uppercase tracking-wide">Latest</h2>
            {data.recent.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No swaps or failures in this range.</p>
            ) : (
              <ul className="mt-2 space-y-1 text-sm">
                {data.recent.map((r, i) => (
                  <li key={`${r.at}-${i}`} className="flex flex-wrap items-baseline justify-between gap-x-3 border-t border-border pt-1.5">
                    <span className="min-w-0">
                      <b>{r.username ?? short(r.wallet)}</b>{" "}
                      {r.kind === "swap" ? (
                        <>
                          swapped {r.amountIn != null ? fmt(r.amountIn) : ""} {r.pair}
                          {r.amountOut != null ? ` (≈${fmt(r.amountOut)})` : ""}
                          {r.txHash ? (
                            <a href={`https://celoscan.io/tx/${r.txHash}`} target="_blank" rel="noreferrer" className="ml-1 text-xs text-muted-foreground underline">
                              tx
                            </a>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-rose-600">
                          failed {r.pair ?? ""}: {r.error ?? "unknown"}
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{ago(r.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      ) : null}
    </DashboardPage>
  );
}
