"use client";

import { useEffect, useState, type ButtonHTMLAttributes } from "react";
import { useBalance } from "wagmi";
import { formatUnits, parseUnits } from "viem";
import { ArrowLeftRight, ChevronDown, Loader2, ShoppingBag } from "lucide-react";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useAuth } from "@/hooks/use-auth";
import { useTokenApproval } from "@/hooks/use-token-approval";
import { useUnifiedWriteContract } from "@/hooks/use-unified-write-contract";
import { CELO_MAINNET_ID } from "@/lib/constant";
import {
  BUY_GD_TOKENS,
  UNISWAP_V3,
  SWAP_ROUTER_ABI,
  type BuyGdQuote,
  type BuyGdTokenId,
  buyGdToken,
  celoGasReserveWei,
  explainBuyGdError,
  isPullFailure,
  minAmountOut,
  readPayState,
  swapGoesThroughUsdt,
  waitForSwapAllowance,
  quoteSwap,
  spendableBalance,
  spendableWei,
  swapBuyGdArgs,
  swapTargets,
} from "@/lib/buy-gd";
import { Segmented, gameButtonClass } from "@/components/ds";
import { TransferOutPanel } from "@/components/wallet/swap-guide-sheet";
import { TransferSheet } from "@/components/transfer-sheet";
import { waitForMined } from "@/lib/wallet/send-contract";
import { cn } from "@/lib/utils";

type SwapTab = "swap" | "out";

/**
 * Admin → Swaps. Fire-and-forget; never blocks or breaks the swap. A "swap"
 * is checked on Celo by the server, so retry briefly if its node lags.
 */
function trackSwap(event: Record<string, unknown>) {
  const send = async (tries: number): Promise<void> => {
    const res = await fetch("/api/wallet/swap-events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(event),
      keepalive: true,
    }).catch(() => null);
    if (res?.ok || tries <= 1 || event.kind !== "swap") return;
    await new Promise((r) => setTimeout(r, 4000));
    return send(tries - 1);
  };
  void send(3);
}

const k = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0)}M` : n >= 10_000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : Math.floor(n).toLocaleString("en-US");

/** G$ reads as whole money (k/M); CELO and USDT keep their decimals. */
const fmt = (id: BuyGdTokenId, n: number) => (id === "gd" ? k(n) : trim(n));

type PayBal = { value: bigint; formatted: string; refetch: () => Promise<unknown> };

function useCeloTokenBalance(token?: `0x${string}`): PayBal {
  const { address } = useAuth();
  const { data, refetch } = useBalance({
    address,
    token,
    chainId: CELO_MAINNET_ID,
    query: { enabled: !!address },
  });
  return { value: data?.value ?? 0n, formatted: data?.formatted ?? "0", refetch };
}

function useNativeCeloBalance(): PayBal {
  const { address } = useAuth();
  const { data, refetch } = useBalance({
    address,
    chainId: CELO_MAINNET_ID,
    query: { enabled: !!address },
  });
  return { value: data?.value ?? 0n, formatted: data?.formatted ?? "0", refetch };
}

function usePayBalances(credit: { id: BuyGdTokenId; wei: bigint } | null) {
  // Native CELO (not the ERC-20 balanceOf) — that's what the rest of the app
  // shows, and what this wallet actually spends.
  const celo = useNativeCeloBalance();
  const usdt = useCeloTokenBalance(buyGdToken("usdt").address);
  const gd = useCeloTokenBalance(buyGdToken("gd").address);
  const byId: Record<BuyGdTokenId, PayBal> = { celo, usdt, gd };
  const weiOf = (id: BuyGdTokenId) => {
    const live = byId[id].value;
    if (credit?.id === id && credit.wei > live) return credit.wei;
    return live;
  };
  return {
    of: (id: BuyGdTokenId) => Number(formatUnits(weiOf(id), buyGdToken(id).decimals)) || 0,
    weiOf,
    refetchAll: async () => {
      await Promise.all([celo.refetch(), usdt.refetch(), gd.refetch()]);
    },
  };
}

/**
 * Swap in the app wallet: CELO → USDT, USDT → G$ or CELO, G$ → USDT.
 * USDT is the hub — CELO never goes straight to G$ (thin pool).
 */
export function BuyGdSheet({
  open,
  onOpenChange,
  onSend,
  initialPay,
  initialGet,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Close this sheet and open Send. Rewards passes its own TransferSheet. */
  onSend?: () => void;
  /** Preselect what they pay with when the sheet opens (e.g. "usdt" when they need G$). */
  initialPay?: BuyGdTokenId;
  initialGet?: BuyGdTokenId;
}) {
  const { address } = useAuth();
  const [credit, setCredit] = useState<{ id: BuyGdTokenId; wei: bigint } | null>(null);
  const balances = usePayBalances(credit);
  const { writeContractAsync } = useUnifiedWriteContract();
  const [tab, setTab] = useState<SwapTab>("swap");
  const [sendOpen, setSendOpen] = useState(false);
  const [tokenId, setTokenId] = useState<BuyGdTokenId>("celo");
  const [getId, setGetId] = useState<BuyGdTokenId>("usdt");
  const token = buyGdToken(tokenId);
  const targets = swapTargets(tokenId);
  const outId = targets.includes(getId) ? getId : targets[0];
  const outToken = buyGdToken(outId);
  const approval = useTokenApproval(token.address, UNISWAP_V3.swapRouter);
  const [raw, setRaw] = useState("");
  const [quote, setQuote] = useState<BuyGdQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "approving" | "swapping" | "done">("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const [got, setGot] = useState<{ id: BuyGdTokenId; amount: number } | null>(null);
  const [awaitingUsdt, setAwaitingUsdt] = useState(false);

  const weiIn = parseRaw(raw, token.decimals);
  const amount = Number(formatUnits(weiIn, token.decimals)) || 0;
  const balanceWei = balances.weiOf(tokenId);
  const spendableWeiVal = spendableWei(token, balanceWei);
  const balance = Number(formatUnits(balanceWei, token.decimals)) || 0;
  const spendable = Number(formatUnits(spendableWeiVal, token.decimals)) || 0;
  const busy = step === "approving" || step === "swapping";
  const outAmount = quote ? Number(formatUnits(quote.amountOut, outToken.decimals)) || 0 : 0;
  const usdtWei = balances.weiOf("usdt");
  const usdtLanding = token.id === "usdt" && awaitingUsdt && spendableWeiVal <= 0n;

  const resetForm = () => {
    setRaw("");
    setQuote(null);
    setQuoteError(null);
    setFormError(null);
  };

  const pickToken = (id: BuyGdTokenId) => {
    setTokenId(id);
    setGetId(swapTargets(id)[0]);
    resetForm();
    void balances.refetchAll();
  };

  const pickGet = (id: BuyGdTokenId) => {
    if (busy || id === outId) return;
    setGetId(id);
    setQuote(null);
    setQuoteError(null);
    setFormError(null);
  };

  useEffect(() => {
    if (!open) {
      setCredit(null);
      setAwaitingUsdt(false);
      return;
    }
    if (address) trackSwap({ kind: "open" });
    if (initialPay) {
      setTokenId(initialPay);
      setGetId(initialGet && swapTargets(initialPay).includes(initialGet) ? initialGet : swapTargets(initialPay)[0]);
      setRaw("");
      setQuote(null);
    }
    setFormError(null);
    setQuoteError(null);
    setStep("idle");
    setGot(null);
    setTab("swap");
    // Only on open: address is read once, not a reason to re-run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPay, initialGet]);

  useEffect(() => {
    if (!awaitingUsdt) return;
    if (usdtWei > 0n) setAwaitingUsdt(false);
  }, [awaitingUsdt, usdtWei]);

  const sendOut = () => {
    if (onSend) {
      onSend();
      return;
    }
    onOpenChange(false);
    setSendOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    if (!(amount > 0)) {
      setQuote(null);
      setQuoting(false);
      setQuoteError(null);
      return;
    }
    let cancelled = false;
    setQuoting(true);
    setQuoteError(null);
    const t = window.setTimeout(() => {
      quoteSwap(tokenId, outId, parseRaw(raw, token.decimals))
        .then((q) => {
          if (cancelled) return;
          setQuote(q);
          setQuoting(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setQuote(null);
          setQuoting(false);
          const msg = err instanceof Error ? err.message : "";
          setQuoteError(
            /rate limit|timeout|fetch|network/i.test(msg)
              ? "Couldn't reach Celo for a price. Wait a few seconds and try again."
              : `Couldn't get a ${outToken.symbol} price for that amount. Try a smaller amount.`,
          );
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, raw, tokenId, outId, token.decimals, outToken.symbol]);

  const run = async () => {
    if (!address) {
      setFormError("You're not signed in. Sign in, then swap.");
      return;
    }
    if (weiIn <= 0n) {
      setFormError("Enter how much you want to swap.");
      return;
    }
    if (spendableWeiVal <= 0n || weiIn > spendableWeiVal) {
      setFormError(
        usdtLanding
          ? "Your USDT is still landing. Wait a second, then pick USDT and tap Max."
          : missingPayTokenMessage(token, balances.of) ?? (
            token.reserveForGas
              ? `Keep ${BUY_GAS} CELO for gas. You can spend up to ${trim(spendable)} CELO.`
              : `You only have ${fmt(token.id, balance)} ${token.symbol} in this wallet. Enter a smaller amount, or pick a token you hold.`
          ),
      );
      return;
    }
    if (!quote || quote.amountOut <= 0n) {
      setFormError(quoteError ?? `Wait for the ${outToken.symbol} price to load, then swap.`);
      return;
    }
    setFormError(null);
    const owner = address as `0x${string}`;
    const amountIn = weiIn > spendableWeiVal ? spendableWeiVal : weiIn;
    try {
      // Ask the chain, not the cached UI: is the balance really there, and is
      // the router already approved for this much?
      const live = await readPayState(token, owner).catch(() => null);
      if (live) {
        const reserve = token.reserveForGas ? celoGasReserveWei(live.gasPrice) : 0n;
        const usable = live.balance > reserve ? live.balance - reserve : 0n;
        if (amountIn > usable) {
          const max = Number(formatUnits(usable, token.decimals)) || 0;
          const text =
            usable > 0n
              ? `You can swap up to ${fmt(token.id, max)} ${token.symbol} right now. Tap Max.`
              : missingPayTokenMessage(token, balances.of) ?? `You don't have enough ${token.symbol} in this wallet.`;
          setFormError(text);
          trackSwap({ kind: "fail", from: tokenId, to: outId, amountIn: amount, error: text });
          void balances.refetchAll();
          return;
        }
      }
      if (!live || live.allowance < amountIn) {
        setStep("approving");
        await approval.approve(amount);
        // Don't send the swap until Celo shows the approval (else Uniswap says STF).
        await waitForSwapAllowance(token, owner, amountIn);
      }
      setStep("swapping");
      const minOut = minAmountOut(quote.amountOut);
      const call = swapBuyGdArgs({
        token,
        amountIn,
        minOut,
        recipient: owner,
        path: quote.path,
        direct: quote.direct,
      });
      let hash: `0x${string}` | undefined;
      for (let attempt = 0; ; attempt++) {
        try {
          hash = await writeContractAsync({
            address: UNISWAP_V3.swapRouter,
            abi: SWAP_ROUTER_ABI,
            functionName: call.functionName,
            args: call.args,
          });
          break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          // A node that hasn't seen the approval yet rejects the estimate with STF.
          // Nothing was sent — give Celo a moment and try again.
          if (attempt < 3 && isPullFailure(msg) && !/reject|denied|cancel/i.test(msg)) {
            await new Promise((res) => setTimeout(res, 2500));
            continue;
          }
          throw err;
        }
      }
      await waitForMined(hash, "The swap didn't go through. Nothing was taken — try again.");
      const received = outAmount;
      trackSwap({ kind: "swap", from: tokenId, to: outId, amountIn: amount, amountOut: received, txHash: hash });
      setRaw("");
      setQuote(null);
      if (outId === "usdt") {
        // The new USDT can lag a block behind; count it until the balance catches up.
        setCredit({ id: "usdt", wei: minOut });
        setAwaitingUsdt(true);
      } else {
        setCredit(null);
      }
      setGot({ id: outId, amount: received });
      setStep("done");
      // No toast: the done screen says it, and a toast would sit over Swap more.
      await balances.refetchAll();
    } catch (e) {
      console.error("[swap] failed", e);
      const rawMsg = e instanceof Error ? e.message : String(e);
      const mapped = explainBuyGdError(rawMsg);
      const text = /not enough of that token/i.test(mapped)
        ? missingPayTokenMessage(token, balances.of) ?? mapped
        : mapped;
      // Shown inline only — a toast would cover the Swap button they tap next.
      setFormError(text);
      // What they saw, plus the raw cause so Admin → Swaps can tell real bugs apart.
      trackSwap({
        kind: "fail",
        from: tokenId,
        to: outId,
        amountIn: amount,
        error: mapped === rawMsg ? text : `${text} · ${rawMsg.replace(/\s+/g, " ").slice(0, 140)}`,
      });
      setStep("idle");
    }
  };

  const gotToken = got ? buyGdToken(got.id) : null;
  const title = tab === "out" ? "Transfer out" : step === "done" && gotToken ? `Got ${gotToken.symbol}` : "Swap";

  return (
    <>
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
        if (!next) setStep("idle");
      }}
      title={title}
      sheetClassName="rounded-t-3xl pb-10"
      modalClassName="max-w-md"
    >
      <div className="flex flex-col gap-3 px-5 pt-1">
        <Segmented<SwapTab>
          ariaLabel="Swap or transfer out"
          value={tab}
          onChange={(next) => {
            if (busy) return;
            setTab(next);
          }}
          options={[
            { value: "swap", label: "Swap" },
            { value: "out", label: "Transfer out" },
          ]}
        />
      {tab === "out" ? (
        <TransferOutPanel onSend={sendOut} />
      ) : step === "done" && got && gotToken ? (
        <>
          <p className="m-0 text-[16px] font-extrabold">
            About {fmt(got.id, got.amount)} {gotToken.symbol} is in your wallet.
          </p>
          {got.id === "usdt" ? (
            <p className="m-0 text-[13px] font-semibold text-muted-foreground">Pick USDT when you want G$ or CELO.</p>
          ) : got.id === "gd" ? (
            <p className="m-0 text-[13px] font-semibold text-muted-foreground">You can stake it, top up a card, or cheer someone.</p>
          ) : null}
          <button
            type="button"
            onClick={() => {
              setStep("idle");
              setGot(null);
              resetForm();
              void balances.refetchAll();
            }}
            className="press-edge flex h-12 w-full items-center justify-center rounded-2xl bg-green text-[14px] font-extrabold uppercase text-white shadow-[0_3px_0_#1d8a52]"
          >
            Swap more
          </button>
          <button type="button" onClick={() => onOpenChange(false)} className="h-10 text-[13px] font-bold text-muted-foreground">
            Done
          </button>
        </>
      ) : (
        <>
          <label className="block">
            <span className="label-mono text-[10px] text-muted-foreground">You pay with</span>
            <div className="relative mt-1">
              <select
                aria-label="Token to spend"
                disabled={busy}
                value={tokenId}
                onChange={(e) => pickToken(e.target.value as BuyGdTokenId)}
                className="h-12 w-full appearance-none rounded-2xl border-2 border-ink bg-paper px-3 pr-10 text-[16px] font-extrabold outline-none disabled:opacity-40"
              >
                {BUY_GD_TOKENS.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.symbol} · {fmt(t.id, balances.of(t.id))}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink" strokeWidth={2.4} />
            </div>
          </label>
          <div>
            <span className="label-mono text-[10px] text-muted-foreground">You get</span>
            <div className="mt-1">
              <Segmented<BuyGdTokenId>
                ariaLabel="Token to get"
                value={outId}
                onChange={pickGet}
                options={targets.map((id) => ({ value: id, label: buyGdToken(id).symbol }))}
              />
            </div>
          </div>
          {/* Always say why — players asked why everything goes through USDT. */}
          <div className="rounded-2xl bg-yellow-soft px-3 py-2 text-center">
            <p className="m-0 text-[13px] font-extrabold text-ink">
              {swapGoesThroughUsdt(tokenId, outId)
                ? `${token.symbol} → USDT → ${outToken.symbol} · one tap`
                : `${token.symbol} → ${outToken.symbol}`}
            </p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold text-ink/80">
              Why USDT? Very little G$ and CELO trade with each other directly, so swapping straight between them
              gives you much less. Every swap goes through USDT, which gets you more.
            </p>
          </div>
          <div>
            <label htmlFor="swap-amount" className="label-mono text-[10px] text-muted-foreground">
              You spend
            </label>
            <div className="relative mt-1">
              <input
                id="swap-amount"
                inputMode="decimal"
                value={raw}
                disabled={busy}
                placeholder="0"
                autoFocus
                onChange={(e) => {
                  const next = e.target.value.replace(/[^0-9.]/g, "");
                  if ((next.match(/\./g) ?? []).length > 1) return;
                  const [w, f] = next.split(".");
                  setRaw(f == null ? next : `${w}.${f.slice(0, token.decimals)}`);
                  setFormError(null);
                }}
                className="h-12 w-full rounded-2xl border-2 border-ink bg-paper pl-3 pr-20 text-[16px] font-extrabold outline-none"
              />
              <button
                type="button"
                disabled={busy || spendableWeiVal <= 0n}
                onClick={() => {
                  setRaw(formatMax(spendableWeiVal, token.decimals));
                  setFormError(null);
                }}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-ink px-3 py-1.5 text-[11px] font-extrabold uppercase text-white disabled:opacity-40"
              >
                Max
              </button>
            </div>
          </div>
          <p className="m-0 text-[14px] font-extrabold">
            {quoting
              ? "Getting a price…"
              : amount > 0 && outAmount > 0
                ? `You get about ${fmt(outId, outAmount)} ${outToken.symbol}`
                : `You get ${outToken.symbol}`}
          </p>
          {formError || quoteError ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">{formError ?? quoteError}</p>
          ) : usdtLanding ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">Your USDT is still landing. Wait a second, then tap Max.</p>
          ) : weiIn > spendableWeiVal && weiIn > 0n ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">
              {missingPayTokenMessage(token, balances.of) ??
                (token.reserveForGas
                  ? `Keep ${BUY_GAS} CELO for gas. You can spend up to ${trim(spendable)} CELO.`
                  : `You only have ${fmt(token.id, balance)} ${token.symbol} in this wallet.`)}
            </p>
          ) : spendableWeiVal <= 0n ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">
              {missingPayTokenMessage(token, balances.of) ?? `You don't have ${token.symbol} in this wallet.`}
            </p>
          ) : (
            <p className="m-0 text-center text-[11px] font-semibold text-muted-foreground">Via Uniswap on Celo · 5% slippage</p>
          )}
          <button
            type="button"
            disabled={busy || weiIn <= 0n || weiIn > spendableWeiVal || quoting || !quote || usdtLanding}
            onClick={() => void run()}
            className="press-edge flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-green text-[14px] font-extrabold uppercase text-white shadow-[0_3px_0_#1d8a52] disabled:opacity-70"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ArrowLeftRight className="h-4 w-4" />}
            {step === "approving"
              ? `Approve ${token.symbol}…`
              : step === "swapping"
                ? "Swapping…"
                : amount > 0 && outAmount > 0
                  ? `Swap to ${fmt(outId, outAmount)} ${outToken.symbol}`
                  : `Swap to ${outToken.symbol}`}
          </button>
        </>
      )}
      </div>
    </ResponsiveSheet>
    {onSend ? null : <TransferSheet open={sendOpen} onOpenChange={setSendOpen} />}
    </>
  );
}

const BUY_GAS = "0.1";

function missingPayTokenMessage(token: ReturnType<typeof buyGdToken>, of: (id: BuyGdTokenId) => number): string | null {
  if (spendableBalance(token, of(token.id)) > 0) return null;
  const held = BUY_GD_TOKENS.filter((t) => t.id !== token.id && spendableBalance(t, of(t.id)) > 0);
  if (held.length === 0) return `You don't have ${token.symbol} in this wallet. Add some, then swap.`;
  const best = held.reduce((a, b) => (of(b.id) > of(a.id) ? b : a));
  return `You don't have ${token.symbol} in this wallet. Pick ${best.symbol} — you have ${fmt(best.id, of(best.id))} of it.`;
}

function trim(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1000) return k(n);
  const s = n.toFixed(n >= 1 ? 4 : 6).replace(/\.?0+$/, "");
  return s;
}

function parseRaw(raw: string, decimals: number): bigint {
  const cleaned = raw.replace(/\.$/, "");
  if (!cleaned || cleaned === ".") return 0n;
  try {
    return parseUnits(cleaned, decimals);
  } catch {
    return 0n;
  }
}

function formatMax(wei: bigint, decimals: number): string {
  if (wei <= 0n) return "0";
  const s = formatUnits(wei, decimals);
  return s.includes(".") ? s.replace(/\.?0+$/, "") : s;
}

/**
 * Opens the Swap sheet. With no children it reads "Swap"; pass
 * initialPay="usdt" (and the "Buy G$" label) where they're short of G$.
 */
export function BuyGdButton({
  className,
  children,
  initialPay,
  initialGet,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { initialPay?: BuyGdTokenId; initialGet?: BuyGdTokenId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" {...rest} onClick={() => setOpen(true)} className={className}>
        {children ?? (
          <>
            <ArrowLeftRight className="h-4 w-4" /> Swap
          </>
        )}
      </button>
      <BuyGdSheet open={open} onOpenChange={setOpen} initialPay={initialPay} initialGet={initialGet} />
    </>
  );
}

/** Cheer, top-up, join: they don't have enough G$ — open Swap on USDT → G$. */
export function NeedGdBuy({
  need,
  have,
  forWhat,
  className,
}: {
  need: number;
  have: number;
  forWhat?: string;
  className?: string;
}) {
  const short = Math.max(0, need - have);
  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <p className="m-0 text-center text-[12px] font-bold text-orange">
        You need {k(short)} more G${forWhat ? ` ${forWhat}` : ""} · you have {k(have)}
      </p>
      <BuyGdButton
        initialPay="usdt"
        initialGet="gd"
        className={gameButtonClass({ variant: "ink", full: true, size: "sm" })}
      >
        <ShoppingBag className="h-4 w-4" /> Buy G$
      </BuyGdButton>
    </div>
  );
}
