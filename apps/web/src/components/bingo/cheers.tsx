"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keccak256, parseUnits, toHex } from "viem";
import { SentUnconfirmedError, useVaultStake } from "@/hooks/use-vault-stake";
import { Loader2 } from "lucide-react";
import { Coin, Lulu } from "@/components/ds";
import { NeedGdBuy } from "@/components/wallet/buy-gd-sheet";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useAuth } from "@/hooks/use-auth";
import { useEarnFacts } from "@/hooks/use-earn-facts";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { useRedirectToSignIn } from "@/hooks/use-redirect-to-sign-in";
import { GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { LEADERBOARD_SIZE, cheerAmountsFor } from "@/lib/bingo/cheers";
import { useStakeRules } from "@/hooks/use-stake-rules";
import { MOVEMENT, movementCheerAgainCopy, movementCheerNextCopy, movementDates, movementMinLabel, movementPhase } from "@/lib/movement/config";
import type { CheerContest } from "@/lib/bingo/cheers-server";
import { fmtNgn } from "@/lib/earn/format";
import { fireConfetti, showAppToast } from "@/lib/celebrate";
import { cn } from "@/lib/utils";

const k = (n: number) => (n >= 1000 ? `${n / 1000}k` : String(n));

export function useCheerContest(slug: string) {
  const { address } = useAuth();
  return useQuery({
    queryKey: ["cheers", slug, address?.toLowerCase() ?? null],
    staleTime: 20_000,
    queryFn: async (): Promise<CheerContest> => {
      const res = await fetch(`/api/bingo/${slug}/cheers${address ? `?address=${address}` : ""}`);
      if (!res.ok) throw new Error("contest unavailable");
      return res.json();
    },
  });
}

/** G$ Movement Week: cheer 500 G$+ to rank on Cheers. No best-card prize. */
export function CheerContestBanner({ contest, onCheer }: { contest: CheerContest; onCheer?: () => void }) {
  if (!MOVEMENT.cheersRank || movementPhase() !== "live" || !contest.live) return null;
  const dates = movementDates();
  return (
    <div className="relative overflow-hidden rounded-[24px] border-2 border-ink bg-yellow p-4 shadow-[0_4px_0_#000]">
      <div className="absolute -right-2 -top-1">
        <Lulu size={64} mood="kept" wave />
      </div>
      <p className="label-mono m-0 text-[10px] text-[#5c4a0a]">{dates.range}</p>
      <p className="m-0 mt-0.5 font-display text-[26px] font-extrabold uppercase leading-none">{MOVEMENT.name}</p>
      <p className="m-0 mt-1 max-w-[70%] text-[12px] font-bold leading-snug">
        Cheer a {movementMinLabel()}. You rank on Cheers. They get the G$.
      </p>
      {onCheer ? (
        <button
          type="button"
          onClick={onCheer}
          className="press-edge mt-3 inline-flex h-10 items-center gap-1.5 rounded-full bg-ink px-4 text-[13px] font-extrabold uppercase text-white shadow-[0_3px_0_#000]"
        >
          🔥 Cheer a card
        </button>
      ) : null}
    </div>
  );
}

/**
 * Cheer one card: pick an amount, one tap, it's sent straight to the player.
 * Every cheer is a vote — more people cheering beats one big wallet.
 */
export function CheerPanel({
  slug,
  attemptId,
  ownerWallet,
  ownerName,
  contest,
}: {
  slug: string;
  attemptId: string;
  ownerWallet: string;
  ownerName: string;
  contest: CheerContest | undefined;
}) {
  const { address } = useAuth();
  const { requireAuth } = useRedirectToSignIn();
  const qc = useQueryClient();
  const facts = useEarnFacts();
  const { formatted } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const balance = Number(formatted) || 0;
  const { cheerAndWait } = useVaultStake();
  const weekLive = MOVEMENT.cheersRank && movementPhase() === "live";
  // 100 G$ cheers are for new players only; everyone else (and anyone still loading) starts at 500.
  const { rules, loading: rulesLoading } = useStakeRules(address);
  const amounts = cheerAmountsFor(!rulesLoading && rules.tier === "newcomer" ? "newcomer" : "regular");
  const [picked, setAmount] = useState<number | null>(null);
  const amount = picked != null && amounts.includes(picked) ? picked : amounts[0];
  const [step, setStep] = useState<"pick" | "sending" | "counting" | "done">("pick");
  const [error, setError] = useState<string | null>(null);

  const mine = !!address && address.toLowerCase() === ownerWallet.toLowerCase();
  const already = contest?.cheeredToday.includes(attemptId);
  // Only players whitelisted on GoodDollar can be cheered: checked before any G$ leaves the wallet.
  const cheerable = useQuery({
    queryKey: ["cheerable", attemptId],
    enabled: !mine && !!contest?.live,
    staleTime: 60_000,
    queryFn: async (): Promise<boolean> => {
      const res = await fetch(`/api/bingo/cheers?attemptId=${encodeURIComponent(attemptId)}`);
      if (!res.ok) throw new Error("check failed");
      return Boolean((await res.json()).cheerable);
    },
  });
  const score = contest?.scores[attemptId];
  const rank = contest ? contest.leaderboard.findIndex((e) => e.attemptId === attemptId) + 1 : 0;
  const ngn = (g: number) => (facts ? fmtNgn(g * facts.gdUsd * facts.ngnPerUsd) : null);

  if (!contest?.live || contest.setupPending) return null;

  const cheer = () =>
    requireAuth(async () => {
      setError(null);
      // Fresh check right before sending: never send G$ to a player who can't be cheered.
      const ok = await cheerable.refetch().then((r) => r.data === true).catch(() => false);
      if (!ok) {
        setError(cheerable.data === false ? "This player isn't verified on GoodDollar, so they can't be cheered." : "Couldn't check this player — try again.");
        return;
      }
      setStep("sending");
      let hash: `0x${string}`;
      try {
        // Always through Delulu's RewardVault, signed by the player's own wallet:
        // G$ goes player → vault (counts as a G$ sender into Delulu), the card's
        // owner gets it minus a small cut that feeds the pot. Never a direct transfer.
        hash = await cheerAndWait(ownerWallet as `0x${string}`, parseUnits(String(amount), 18), keccak256(toHex(`cheer:${attemptId}`)));
      } catch (e) {
        if (e instanceof SentUnconfirmedError) {
          // Sent, just slow to confirm: count it with the server instead of saying nothing was taken.
          hash = e.hash;
        } else {
          const msg = e instanceof Error ? e.message : "";
          console.error("[cheer] send failed", e);
          setError(
            /reject|denied|cancel/i.test(msg)
              ? "Cancelled — nothing was sent."
              : /insufficient|exceeds balance/i.test(msg)
                ? "Not enough G$ in your wallet for this cheer."
                : "Couldn't send — nothing was taken. Try again.",
          );
          setStep("pick");
          return;
        }
      }
      setStep("counting");
      // The server waits for the receipt; while it's still confirming (202), ask again a few times.
      let res: Response | null = null;
      let json: { error?: string; pending?: boolean } = {};
      for (let i = 0; i < 6; i++) {
        res = await fetch("/api/bingo/cheers", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ attemptId, txHash: hash, amount }),
        }).catch(() => null);
        json = res ? await res.json().catch(() => ({})) : {};
        if (res && res.status !== 202) break;
        await new Promise((r) => setTimeout(r, 5000));
      }
      if (!res || res.status === 202) {
        // The G$ is sent; it just hasn't confirmed yet. Don't offer the button again (that would pay twice).
        setStep("done");
        showAppToast("Sent! Your cheer counts as soon as it confirms.");
      } else if (!res.ok) {
        setError(json.error ?? "Sent — counting your vote shortly.");
        setStep("pick");
      } else {
        setStep("done");
        void fireConfetti();
        const ranked = MOVEMENT.cheersRank && amount >= MOVEMENT.minG && movementPhase() === "live";
        showAppToast(
          ranked
            ? `🔥 You cheered ${ownerName} · that counts on Cheers. ${movementCheerAgainCopy()}`
            : `🔥 You cheered ${ownerName}! ${movementCheerAgainCopy()}`,
        );
      }
      void qc.invalidateQueries({ queryKey: ["cheers", slug] });
      void qc.invalidateQueries({ queryKey: ["movement"] });
      // A cheer unlocks held cashback (lib/rewards/move-gate.ts).
      void qc.invalidateQueries({ queryKey: ["held-cashback"] });
      void qc.invalidateQueries({ queryKey: ["rewards-summary"] });
    });

  if (mine) {
    return (
      <div className="mt-3 flex items-center gap-3 rounded-2xl bg-yellow-soft px-3 py-3">
        <Lulu size={44} mood="kept" />
        <p className="m-0 text-[13px] font-bold leading-snug">
          {score ? `🔥 ${score.score} · ${score.voters} ${score.voters === 1 ? "person" : "people"} cheered you` : "Share your card — every cheer sends you G$."}
          {rank ? ` · #${rank}` : ""}
        </p>
      </div>
    );
  }

  if (step === "done" || already) {
    return (
      <div className="mt-3 flex flex-col items-center gap-1 rounded-2xl bg-green-soft px-3 py-4 text-center">
        <Lulu size={72} mood="kept" wave />
        <p className="m-0 font-display text-[22px] font-extrabold uppercase text-green-edge">Cheered!</p>
        <p className="m-0 text-[13px] font-bold text-green-edge">You cheered {ownerName}.</p>
        <p className="m-0 max-w-[16rem] text-[12px] font-semibold text-green-edge">
          {movementCheerNextCopy()}
        </p>
        <Link
          href="/explore"
          className="press-edge mt-2 inline-flex h-10 items-center justify-center rounded-full bg-ink px-4 text-[12px] font-extrabold uppercase text-white no-underline shadow-[0_3px_0_#000]"
        >
          Cheer someone else
        </Link>
      </div>
    );
  }

  if (cheerable.data === false) {
    return (
      <div className="mt-3 flex flex-col items-center gap-1 rounded-2xl bg-yellow-soft px-3 py-4 text-center">
        <Lulu size={56} mood="kept" />
        <p className="m-0 text-[13px] font-bold">{ownerName} isn&apos;t verified on GoodDollar yet, so they can&apos;t be cheered.</p>
        <Link
          href="/explore"
          className="press-edge mt-2 inline-flex h-10 items-center justify-center rounded-full bg-ink px-4 text-[12px] font-extrabold uppercase text-white no-underline shadow-[0_3px_0_#000]"
        >
          Cheer someone else
        </Link>
      </div>
    );
  }

  const busy = step !== "pick" || cheerable.isLoading;
  return (
    <div className="mt-3 rounded-[22px] border-2 border-ink bg-white p-3.5 shadow-[0_3px_0_#000]">
      <div className="flex items-center gap-3">
        <Lulu size={56} mood="kept" wave />
        <div className="min-w-0">
          <p className="m-0 text-[16px] font-extrabold leading-tight">Cheer {ownerName}</p>
          <p className="m-0 text-[12px] font-semibold text-muted-foreground">
            {score ? `🔥 ${score.score} · ${score.voters} cheering` : "Be the first to cheer"}
            {rank ? ` · #${rank}` : ""}
          </p>
        </div>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {amounts.map((a) => (
          <button
            key={a}
            type="button"
            onClick={() => setAmount(a)}
            disabled={busy}
            className={cn(
              "press-edge flex flex-col items-center rounded-2xl border-2 py-2",
              a === amount ? "border-ink bg-ink text-white shadow-[0_3px_0_#000]" : "border-line bg-white shadow-edge-sm",
            )}
          >
            <span className="flex items-center gap-1 font-display text-[18px] font-extrabold leading-none">
              <Coin size={16} /> {k(a)}
            </span>
            {ngn(a) ? <span className="text-[10px] font-bold opacity-70">≈ {ngn(a)}</span> : null}
            {weekLive ? (
              <span className="mt-0.5 text-[9px] font-extrabold uppercase tracking-wide opacity-80">
                {a >= MOVEMENT.minG ? "ranks" : "won't rank"}
              </span>
            ) : null}
          </button>
        ))}
      </div>
      {error ? <p className="m-0 mt-2 text-[12px] font-bold text-orange">{error}</p> : null}
      {address && !busy && balance < amount ? (
        <NeedGdBuy need={amount} have={balance} forWhat="for this cheer" className="mt-3" />
      ) : (
        <button
          type="button"
          onClick={cheer}
          disabled={busy}
          className="press-edge mt-3 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-yellow text-[15px] font-extrabold uppercase text-ink shadow-edge-yellow disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "🔥"}
          {step === "sending" ? "Confirm in your wallet…" : step === "counting" ? "Counting your vote…" : `Cheer ${k(amount)} G$`}
        </button>
      )}
      <p className="m-0 mt-1.5 text-center text-[10px] font-semibold text-muted-foreground">
        {weekLive
          ? `A ${movementMinLabel()} ranks you on Cheers · ${movementCheerAgainCopy()}`
          : `Goes to ${ownerName} · 5% feeds the pot · ${movementCheerAgainCopy()}`}
      </p>
    </div>
  );
}

const PROMPT_KEY = "delulu:cheer-prompt";

/** Once a day during G$ Movement Week: Lulu asks you to cheer 500 G$+. */
export function CheerPrompt({ contest, onPick }: { contest: CheerContest | undefined; onPick: () => void }) {
  const { address } = useAuth();
  const [open, setOpen] = useState(false);
  const weekLive = MOVEMENT.cheersRank && movementPhase() === "live";
  const show = weekLive && !!address && !!contest?.live && !contest.setupPending && contest.cheeredToday.length === 0;
  useEffect(() => {
    if (!show) return;
    const today = new Date(Date.now() + 3_600_000).toISOString().slice(0, 10);
    try {
      if (localStorage.getItem(PROMPT_KEY) === today) return;
      localStorage.setItem(PROMPT_KEY, today);
    } catch {
      /* show it */
    }
    const t = window.setTimeout(() => setOpen(true), 900);
    return () => window.clearTimeout(t);
  }, [show]);
  if (!contest || !weekLive) return null;
  const dates = movementDates();
  return (
    <ResponsiveSheet open={open} onOpenChange={setOpen} title="Cheer someone" hideTitleVisually sheetClassName="rounded-t-3xl pb-10" modalClassName="max-w-xl">
      <div className="flex flex-col items-center gap-2 px-5 pb-2 pt-2 text-center">
        <Lulu size={96} mood="kept" wave />
        <p className="label-mono m-0 text-[11px] text-muted-foreground">{dates.range}</p>
        <p className="m-0 font-display text-[28px] font-extrabold uppercase leading-none">{MOVEMENT.name}</p>
        <p className="m-0 text-[14px] font-semibold text-muted-foreground">
          Cheer a {movementMinLabel()}. You rank on Cheers. They get the G$.
        </p>
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onPick();
          }}
          className="press-edge mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-ink text-[15px] font-extrabold uppercase text-white shadow-[0_3px_0_#000]"
        >
          🔥 Pick a card to cheer
        </button>
        <button type="button" onClick={() => setOpen(false)} className="h-9 text-[13px] font-bold text-muted-foreground">
          Maybe later
        </button>
      </div>
    </ResponsiveSheet>
  );
}
