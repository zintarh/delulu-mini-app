"use client";

import { usePathname } from "next/navigation";
import { hidesBottomNav } from "@/components/main-nav-config";

import { Chest } from "@/components/ds";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { formatUnits } from "viem";
import { Gift, Loader2, X } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { useHasGas } from "@/hooks/use-has-gas";
import { usePendingReward, useClaimReward } from "@/hooks/use-reward-vault";
import { GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { cn, formatGAmount } from "@/lib/utils";

const GOOD_DOLLAR = GOODDOLLAR_ADDRESSES.mainnet as `0x${string}`;

/**
 * Persistent low-key banner + modal, shown app-wide whenever the signed-in
 * wallet has an unclaimed G$ balance sitting in the RewardVault — referral
 * payouts land here the same way admin grants and campaign rewards do, so
 * this is a generic "you have something to claim" prompt, not referral-only.
 */
export function RewardsClaimBanner() {
  const { address, authenticated } = useAuth();
  const { isLowGas } = useHasGas();
  const { pending, isLoading, refetch } = usePendingReward(
    address as `0x${string}` | undefined,
    GOOD_DOLLAR,
  );
  const { claimReward, cancel } = useClaimReward();
  // Our own run state, so Cancel frees the button at once even while the
  // wallet is still holding the request.
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const runId = useRef(0);
  const [mounted, setMounted] = useState(false);
  // Focused screens (contract, campaign, settings…) have no dock and their own bottom action.
  const focusedScreen = hidesBottomNav(usePathname() ?? "");
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || !authenticated || !address || isLoading || pending <= 0n || focusedScreen) return null;

  const amount = formatGAmount(parseFloat(formatUnits(pending, 18)));

  const handleClose = () => {
    runId.current += 1;
    if (running) cancel();
    setRunning(false);
    setError(null);
    setOpen(false);
    void refetch();
  };

  const handleClaim = async () => {
    const id = ++runId.current;
    setRunning(true);
    setError(null);
    try {
      await claimReward(GOOD_DOLLAR);
      if (id !== runId.current) return;
      await refetch();
      setOpen(false);
    } catch (err) {
      if (id !== runId.current) return;
      setError(err instanceof Error && err.message.length < 200 ? err.message : "The claim didn't go through. Try again.");
    } finally {
      if (id === runId.current) setRunning(false);
    }
  };

  return createPortal(
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        role="status"
        className={cn(
          "fixed inset-x-3 z-[90] text-left sm:inset-x-auto sm:right-4 sm:w-80 lg:right-6 xl:right-[364px]",
          isLowGas
            ? "bottom-[calc(var(--mobile-bottom-nav-bar)+96px)] lg:bottom-24"
            : "bottom-[calc(var(--mobile-bottom-nav-bar)+24px)] lg:bottom-6",
          "press-edge flex items-center gap-3 rounded-[20px] border-2 border-green-line bg-[#f2fbf5] p-3.5 shadow-edge-green-line",
          "animate-in fade-in slide-in-from-bottom-2 duration-300",
        )}
      >
        <Chest size={40} className="animate-wiggle" />
        <span className="flex-1 text-sm font-extrabold leading-snug text-foreground">{amount} G$ ready to claim</span>
        <span className="rounded-xl bg-green px-3 py-1.5 text-xs font-extrabold uppercase tracking-[0.06em] text-ink shadow-[0_3px_0_#1e8a52]">
          Claim
        </span>
      </button>

      {open ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-[95] flex items-center justify-center bg-black/40 px-4"
        >
          <div className="w-full max-w-sm animate-sheet-up rounded-[28px] border-2 border-line bg-white p-6 shadow-[0_8px_0_#e6e6e0]">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-extrabold text-foreground">Claim your reward</h2>
              <button
                type="button"
                onClick={handleClose}
                aria-label="Close"
                className="press-edge flex h-10 w-10 items-center justify-center rounded-full border-2 border-line bg-white shadow-edge-sm"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mt-5 text-center font-display text-5xl font-extrabold tabular-nums text-foreground">
              {amount} <span className="text-lg font-bold text-muted-foreground">G$</span>
            </p>
            <p className="mt-1 text-center text-xs text-muted-foreground">
              Earned from referrals and app rewards
            </p>

            {error ? <p className="mt-3 text-center text-xs font-semibold text-orange">{error}</p> : null}

            <button
              type="button"
              onClick={handleClaim}
              disabled={running}
              className="press-edge mt-5 flex h-[52px] w-full items-center justify-center gap-2 rounded-2xl bg-green px-4 text-[15px] font-extrabold uppercase tracking-[0.06em] text-ink shadow-edge-green disabled:cursor-not-allowed disabled:opacity-60"
            >
              {running ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Gift className="h-4 w-4" strokeWidth={2} />
              )}
              {running ? "Claiming…" : `Claim ${amount} G$`}
            </button>
            <button type="button" onClick={handleClose} className="mt-2 h-10 w-full text-[13px] font-bold text-muted-foreground">
              Cancel
            </button>
          </div>
        </div>
      ) : null}
    </>,
    document.body,
  );
}
