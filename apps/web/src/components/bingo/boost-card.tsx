"use client";

import { useQueryClient } from "@tanstack/react-query";

import { useState } from "react";
import { parseUnits } from "viem";
import { useChainId } from "wagmi";
import { Loader2 } from "lucide-react";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useAuth } from "@/hooks/use-auth";
import { useTokenApproval } from "@/hooks/use-token-approval";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { useUnifiedWriteContract } from "@/hooks/use-unified-write-contract";
import { BOOST_ABI } from "@/lib/bingo/boost";
import { moveMinFor } from "@/lib/bingo/cheers";
import { useStakeRules } from "@/hooks/use-stake-rules";
import type { BingoView } from "@/lib/bingo/view";
import { GOODDOLLAR_ADDRESSES, getForfeitMarketAddress } from "@/lib/constant";
import { showAppToast, fireConfetti } from "@/lib/celebrate";
import { waitForMined } from "@/lib/wallet/send-contract";
import { checkBoost } from "@/lib/bingo/boost-preflight";
import { cn } from "@/lib/utils";

const k = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : Math.round(n).toLocaleString("en-US"));

function topUpError(raw: string): string {
  const m = raw.toLowerCase();
  if (/user (rejected|denied)|rejected the request|cancel/.test(m)) return "Cancelled.";
  if (m.includes("periodalreadyresolved") || m.includes("already resolved") || m.includes("periodnotopen") || m.includes("not open")) {
    return "This day is already settled. Try again in a moment.";
  }
  if (m.includes("notactive")) return "This card has ended.";
  if (m.includes("deadlinepassed") || m.includes("deadline")) {
    return "Today's deadline has passed.";
  }
  if (m.includes("insufficient") || m.includes("transfer amount exceeds")) {
    return "Not enough G$ in your wallet for that amount.";
  }
  return raw || "Couldn't top up. Try again.";
}

/**
 * Top up is its own action. A button on the card opens an amount sheet.
 * It is not part of the photo, and it is not limited to the moment before a proof.
 */
export function BoostCard({
  bingo,
  onBoosted,
  label = "Top up your stake",
  className,
}: {
  bingo: BingoView;
  onBoosted: () => void | Promise<void>;
  /** Short label on the home card; the full line on the Bingo card. */
  label?: string;
  className?: string;
}) {
  const me = bingo.me;
  const boost = me?.boost;
  const ended = !me || me.phase === "ended" || me.missedDay;
  const { address } = useAuth();
  // Top-ups from 100 G$ are for new players only; everyone else (and anyone still loading) from 500.
  const { rules, loading: rulesLoading } = useStakeRules(address);
  const MIN_TOP_UP_G = moveMinFor(!rulesLoading && rules.tier === "newcomer" ? "newcomer" : "regular");
  const qc = useQueryClient();
  const chainId = useChainId();
  const { formatted, refetch } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const market = (() => {
    try {
      return getForfeitMarketAddress(chainId);
    } catch {
      return undefined;
    }
  })();
  const approval = useTokenApproval(GOODDOLLAR_ADDRESSES.mainnet, market);
  const { writeContractAsync } = useUnifiedWriteContract();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"idle" | "boosting" | "saving">("idle");
  const [raw, setRaw] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  if (!boost || ended || boost.openSlot == null) return null;

  const balance = Math.floor(Number(formatted) || 0);
  const amount = /^\d+$/.test(raw) ? Number(raw) : 0;
  const busy = step !== "idle";
  // Top up anytime (after today's photo it counts for tomorrow). None once the last day is done.

  const run = async () => {
    if (!address || !market) {
      setFormError("Connect your wallet to top up.");
      return;
    }
    if (!/^\d+$/.test(raw) || amount <= 0) {
      setFormError("Enter how much G$ you want to add.");
      return;
    }
    if (amount < MIN_TOP_UP_G) {
      setFormError(`Top up at least ${MIN_TOP_UP_G.toLocaleString("en-US")} G$.`);
      return;
    }
    if (amount > balance) {
      setFormError(`You have ${k(balance)} G$ in your wallet.`);
      return;
    }
    setFormError(null);
    try {
      setStep("boosting");
      if (approval.needsApproval(amount)) await approval.approve(amount);
      // Ask the contract first, so a refused top-up is never sent (it would cost the fee and revert).
      await checkBoost({ market, account: address as `0x${string}`, commitmentId: BigInt(boost.commitmentId), amountWei: parseUnits(String(amount), 18) });
      const hash = await writeContractAsync({
        address: market,
        abi: BOOST_ABI,
        functionName: "boostCommitment",
        args: [BigInt(boost.commitmentId), parseUnits(String(amount), 18)],
      });
      await waitForMined(hash, "The top-up was sent but didn't go through. Nothing was added — try again.");
      setStep("saving");
      let saved = false;
      for (let i = 0; i < 6; i++) {
        const res = await fetch(`/api/bingo/attempts/${me.attemptId}/boost`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ txHash: hash }),
        });
        const j = (await res.json().catch(() => ({}))) as { error?: string; retryable?: boolean };
        if (res.ok) {
          saved = true;
          break;
        }
        if (!j.retryable) throw new Error(j.error ?? "Couldn't save your top-up.");
        await new Promise((r) => setTimeout(r, 1500 + i * 1500));
      }
      if (!saved) throw new Error("Top-up is on your card. Pull to refresh if the number doesn't move.");
      fireConfetti?.();
      setRaw("");
      setOpen(false);
      showAppToast(`Added ${k(amount)} G$ to your stake.`);
      void refetch();
      await onBoosted();
      // A top-up unlocks this card's held cashback (lib/rewards/move-gate.ts).
      void qc.invalidateQueries({ queryKey: ["held-cashback"] });
      void qc.invalidateQueries({ queryKey: ["rewards-summary"] });
    } catch (e) {
      const text = topUpError(e instanceof Error ? e.message : String(e));
      setFormError(text);
      showAppToast(text);
    } finally {
      setStep("idle");
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setFormError(null);
          setOpen(true);
        }}
        className={cn(
          "press-edge inline-flex h-9 w-fit shrink-0 items-center justify-center whitespace-nowrap rounded-full border-2 border-ink bg-white px-3 text-[12px] font-extrabold text-ink shadow-[0_2px_0_#000]",
          className,
        )}
      >
        {label}
      </button>
      <ResponsiveSheet open={open} onOpenChange={(o) => !busy && setOpen(o)} title="Top up your stake" sheetClassName="rounded-t-3xl pb-10" modalClassName="max-w-xl">
        <div className="flex flex-col gap-3 px-5 pt-1">
          <p className="m-0 text-[13px] font-semibold text-muted-foreground">
            Add at least {MIN_TOP_UP_G.toLocaleString("en-US")} G$ from your wallet. The higher your stake, the higher your reward. You have {k(balance)} G$.
          </p>
          <label className="block">
            <span className="label-mono text-[10px] text-muted-foreground">Amount in G$</span>
            <input
              inputMode="numeric"
              pattern="[0-9]*"
              value={raw}
              disabled={busy}
              placeholder={String(MIN_TOP_UP_G)}
              autoFocus
              onChange={(e) => {
                setRaw(e.target.value.replace(/\D/g, ""));
                setFormError(null);
              }}
              className="mt-1 h-12 w-full rounded-2xl border-2 border-ink bg-paper px-3 text-[16px] font-extrabold outline-none"
            />
          </label>
          <button
            type="button"
            disabled={busy || balance < MIN_TOP_UP_G}
            onClick={() => {
              if (balance < MIN_TOP_UP_G) {
                setFormError(`Top up at least ${MIN_TOP_UP_G.toLocaleString("en-US")} G$.`);
                return;
              }
              setRaw(String(balance));
              setFormError(null);
            }}
            className="self-start rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold text-white disabled:opacity-40"
          >
            Max
          </button>
          {formError ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">{formError}</p>
          ) : amount > 0 && amount < MIN_TOP_UP_G ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">Top up at least {MIN_TOP_UP_G.toLocaleString("en-US")} G$.</p>
          ) : null}
          <button
            type="button"
            onClick={() => void run()}
            disabled={busy || amount < MIN_TOP_UP_G}
            className="press-edge flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-green text-[14px] font-extrabold uppercase text-white shadow-[0_3px_0_#1d8a52] disabled:opacity-70"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {step === "boosting" ? "Topping up…" : step === "saving" ? "Saving…" : amount > 0 ? `Top up ${k(amount)} G$` : "Top up"}
          </button>
        </div>
      </ResponsiveSheet>
    </>
  );
}
