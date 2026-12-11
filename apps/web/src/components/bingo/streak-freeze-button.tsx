"use client";

import { useEffect, useState } from "react";
import { parseUnits } from "viem";
import { Snowflake } from "lucide-react";
import { NeedGdBuy } from "@/components/wallet/buy-gd-sheet";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { PURCHASE, useVaultStake } from "@/hooks/use-vault-stake";
import { useResolveForfeitCommitmentSuccess } from "@/hooks/use-create-forfeit-commitment";
import { fmtG } from "@/lib/bingo/format";

/**
 * Can't post today? Pay a streak freeze into the Delulu pot (on-chain) and
 * today's day is kept — up to 3 per 7-day card (2%, 5%, 10% of the stake, at
 * least 500 G$), never on day 1, no photo reward (lib/bingo/freeze.ts). Sits right under "Add
 * today's photo" with one line on what it does; checks the wallet first.
 */
export function StreakFreezeButton({ attemptId, onFrozen }: { attemptId: string; onFrozen: () => void | Promise<void> }) {
  const [offer, setOffer] = useState<{ price: number; ref: `0x${string}`; day: number; signDay: boolean; commitmentId: number; nth: number; max: number } | null>(null);
  const [paidTx, setPaidTx] = useState<`0x${string}` | null>(null);
  const [signedTx, setSignedTx] = useState<`0x${string}` | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { purchaseAndWait } = useVaultStake();
  const { formatted } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const balance = Math.floor(Number(formatted) || 0);
  const { resolveCommitmentSuccessAndWait } = useResolveForfeitCommitmentSuccess();

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/bingo/attempts/${attemptId}/freeze`)
      .then((r) => r.json())
      .then((j) => { if (!cancelled) setOffer(j.available ? { price: j.price, ref: j.ref, day: j.day, signDay: !!j.signDay, commitmentId: Number(j.commitmentId), nth: Number(j.nth ?? 1), max: Number(j.max ?? 1) } : null); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [attemptId]);

  if (!offer) return null;

  const freeze = async () => {
    setBusy(true);
    setError(null);
    try {
      const txHash = paidTx ?? await purchaseAndWait(parseUnits(String(offer.price), 18), PURCHASE.STREAK_FREEZE, offer.ref);
      setPaidTx(txHash);
      // Retrying after a failed save: the payment and the signature are already done, never repeat them.
      const resolveTxHash = offer.signDay ? signedTx ?? await resolveCommitmentSuccessAndWait(offer.commitmentId) : undefined;
      if (resolveTxHash) setSignedTx(resolveTxHash);
      const res = await fetch(`/api/bingo/attempts/${attemptId}/freeze`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ txHash, resolveTxHash }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error ?? "Couldn't freeze today. Try again.");
      setOffer(null);
      await onFrozen();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/user (rejected|denied)|rejected the request|cancel/i.test(msg) ? null : msg);
    } finally {
      setBusy(false);
    }
  };

  const short = !paidTx && balance < offer.price;
  return (
    <div className="mt-3 rounded-2xl border-2 border-ink bg-white p-3.5 shadow-[0_3px_0_#161615]">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#dff1ff]">
          <Snowflake className="h-5 w-5 text-[#0369a1]" strokeWidth={2.6} />
        </span>
        <div className="min-w-0">
          <p className="m-0 text-[15px] font-extrabold leading-tight">Can&apos;t post today?</p>
          <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-muted-foreground">
            Freeze day {offer.day} and your card stays alive.{" "}
            {offer.max > 1 ? `Freeze ${offer.nth} of ${offer.max}` : "Once per card"} · no cashback that day.
          </p>
        </div>
      </div>
      {short ? (
        <NeedGdBuy need={offer.price} have={balance} forWhat="to freeze today" className="mt-3" />
      ) : (
        <button
          type="button"
          onClick={() => void freeze()}
          disabled={busy}
          className="press-edge mt-3 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-yellow text-[14px] font-extrabold uppercase text-ink shadow-edge-yellow disabled:opacity-60"
        >
          <Snowflake className="h-4 w-4" strokeWidth={2.6} />
          {busy ? "Freezing…" : `Freeze day ${offer.day} · ${fmtG(offer.price)} G$`}
        </button>
      )}
      {error ? <p className="m-0 mt-2 text-center text-[12px] font-semibold text-orange">{error}</p> : null}
    </div>
  );
}
