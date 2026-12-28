"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, RefreshCw } from "lucide-react";
import { DashboardPage } from "@/components/dashboard/dashboard-ui";
import { adminFetch } from "@/components/admin/reward-engine-ui";
import { movementWeightsLabel } from "@/lib/movement/config";
import type { RoundBoard } from "@/lib/movement/round-board";
import { skipLabel } from "@/lib/movement/score";
import { formatAddress } from "@/lib/utils";

type Row = { wallet: string; username: string | null; rank: number; count: number; g: number; days: number; streak: number; boosts: number; cheers: number; boostG: number; cheerG: number };
type Feed = {
  kind: "boost" | "cheer";
  wallet: string;
  username: string | null;
  amount: number;
  at: string;
  tx: string;
  counted: boolean;
  reason: "under_min" | "self_cheer" | null;
};
type Report = {
  phase: "before" | "live" | "after";
  board?: RoundBoard;
  overall: Row[];
  boosters: Row[];
  supporters: Row[];
  totals: { moves: number; boosts: number; boostG: number; cheers: number; cheerG: number; senders: number };
  feed: Feed[];
};

const fmt = (n: number) => n.toLocaleString("en-US");
const who = (username: string | null, wallet: string) => (username ? `@${username}` : formatAddress(wallet));
const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

function Tile({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="rounded-xl border border-border bg-background px-3 py-2.5">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-lg font-extrabold tabular-nums">{value}</p>
      {sub ? <p className="text-[11px] text-muted-foreground">{sub}</p> : null}
    </div>
  );
}

function RankTable({ title, rows, extra }: { title: string; rows: Row[]; extra?: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <p className="border-b border-border px-3 py-2 text-sm font-bold">{title}</p>
      <table className="w-full text-left text-sm">
        <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-semibold">Rank</th>
            <th className="px-3 py-2 font-semibold">Player</th>
            <th className="px-3 py-2 font-semibold">Streak</th>
            <th className="px-3 py-2 font-semibold">Moves</th>
            {extra ? <th className="px-3 py-2 font-semibold">Top-ups G$ / cheers G$</th> : null}
            <th className="px-3 py-2 font-semibold">G$</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={extra ? 6 : 5} className="px-3 py-4 text-muted-foreground">No one has scored yet.</td></tr>
          ) : rows.map((row) => (
            <tr key={row.wallet} className="border-t border-border">
              <td className="px-3 py-2 font-bold tabular-nums">{row.rank}</td>
              <td className="px-3 py-2">
                <span className="font-semibold">{who(row.username, row.wallet)}</span>
                {row.streak >= 2 ? <span aria-label="On a streak"> 🔥</span> : null}
                <span className="mt-0.5 block text-[11px] text-muted-foreground">{formatAddress(row.wallet)}</span>
              </td>
              <td className="px-3 py-2 font-bold tabular-nums">{row.streak}d</td>
              <td className="px-3 py-2 font-bold tabular-nums">{fmt(row.count)}</td>
              {extra ? <td className="px-3 py-2 tabular-nums">{fmt(row.boostG)} / {fmt(row.cheerG)}</td> : null}
              <td className="px-3 py-2 tabular-nums">{fmt(row.g)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** What players see: rank and the four parts of the score. */
function ScoreTable({ board }: { board: RoundBoard | undefined }) {
  const rows = board?.rows ?? [];
  return (
    <div className="overflow-x-auto rounded-xl border border-border">
      <p className="border-b border-border px-3 py-2 text-sm font-bold">
        Score <span className="font-semibold text-muted-foreground">· {movementWeightsLabel()}</span>
      </p>
      <table className="w-full text-left text-sm">
        <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
          <tr>
            {["Rank", "Player", "Moves (counted)", "G$ moved", "People cheered", "Flame", "Score"].map((h) => (
              <th key={h} className="px-3 py-2 font-semibold">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr><td colSpan={7} className="px-3 py-4 text-muted-foreground">{board ? "No one has scored yet." : "The score could not be loaded."}</td></tr>
          ) : rows.map((r) => (
            <tr key={r.wallet} className="border-t border-border tabular-nums">
              <td className="px-3 py-2 font-bold">{r.rank}</td>
              <td className="px-3 py-2 font-semibold">{who(r.username, r.wallet)}</td>
              <td className="px-3 py-2">{r.moves} ({r.cappedMoves})</td>
              <td className="px-3 py-2">{fmt(r.movedG)}</td>
              <td className="px-3 py-2">{r.people}</td>
              <td className="px-3 py-2">{r.flame}</td>
              <td className="px-3 py-2 font-bold">{r.score.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function MovementAdminPage() {
  const [data, setData] = useState<Report | null>(null);
  const [err, setErr] = useState("");
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setErr("");
    try { setData(await adminFetch<Report>("/api/dashboard/movement")); }
    catch (e) { setErr(e instanceof Error ? e.message : "Could not load the campaign."); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { void load(); }, [load]);

  return (
    <DashboardPage>
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold">G$ Movement</h1>
          <p className="text-sm text-muted-foreground">Score decides the rank players see and who is paid. The other tables are G$ sent, before G$ cheered back is taken off. Prizes are paid by hand, and nobody is paid more than $5.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading} className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-sm font-semibold hover:bg-muted disabled:opacity-50">
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
          Refresh
        </button>
      </div>
      {err ? <p className="mt-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm font-semibold text-destructive" role="alert">{err}</p> : null}
      {data ? (
        <div className="mt-5 space-y-4">
          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            <Tile label="Week" value={data.phase === "live" ? "Live" : data.phase === "before" ? "Not started" : "Ended"} />
            <Tile label="Moves that count" value={fmt(data.totals.moves)} />
            <Tile label="Top-ups" value={`${fmt(data.totals.boostG)} G$`} sub={`${fmt(data.totals.boosts)} times`} />
            <Tile label="Cheers" value={`${fmt(data.totals.cheerG)} G$`} sub={`${fmt(data.totals.cheers)} times`} />
          </div>
          <ScoreTable board={data.board} />
          <RankTable title="G$ sent" rows={data.overall} extra />
          <div className="grid gap-4 xl:grid-cols-2">
            <RankTable title="Daily Boosters" rows={data.boosters} />
            <RankTable title="Cheers" rows={data.supporters} />
          </div>
          <div className="overflow-hidden rounded-xl border border-border">
            <p className="border-b border-border px-3 py-2 text-sm font-bold">Every transfer</p>
            <table className="w-full text-left text-sm">
              <thead className="text-[11px] uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-3 py-2 font-semibold">When</th>
                  <th className="px-3 py-2 font-semibold">Who</th>
                  <th className="px-3 py-2 font-semibold">What</th>
                  <th className="px-3 py-2 font-semibold">G$</th>
                  <th className="px-3 py-2 font-semibold">Counts</th>
                </tr>
              </thead>
              <tbody>
                {(data.feed ?? []).length === 0 ? (
                  <tr><td colSpan={5} className="px-3 py-4 text-muted-foreground">Nothing recorded for this week yet.</td></tr>
                ) : (data.feed ?? []).map((row) => (
                  <tr key={`${row.kind}:${row.tx}`} className="border-t border-border">
                    <td className="px-3 py-2 whitespace-nowrap text-xs">{when(row.at)}</td>
                    <td className="px-3 py-2">{who(row.username, row.wallet)}</td>
                    <td className="px-3 py-2">{row.kind === "boost" ? "Top-up" : "Cheer"}</td>
                    <td className="px-3 py-2 tabular-nums">{fmt(row.amount)}</td>
                    <td className="px-3 py-2">{row.counted ? "Yes" : skipLabel(row.reason) ?? "Left out"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : loading ? (
        <p className="text-sm text-muted-foreground">Loading the week…</p>
      ) : null}
    </DashboardPage>
  );
}
