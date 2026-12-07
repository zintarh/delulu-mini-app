"use client";

import { useEffect, useState, type ButtonHTMLAttributes } from "react";
import { formatUnits, parseUnits } from "viem";
import { Loader2, ShoppingBag } from "lucide-react";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { useAuth } from "@/hooks/use-auth";
import { useTokenApproval } from "@/hooks/use-token-approval";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { useUnifiedWriteContract } from "@/hooks/use-unified-write-contract";
import {
  BUY_GD_TOKENS,
  UNISWAP_V3,
  SWAP_ROUTER_ABI,
  type BuyGdQuote,
  type BuyGdTokenId,
  buyGdToken,
  minAmountOut,
  quoteBuyGd,
  spendableBalance,
  swapBuyGdArgs,
} from "@/lib/buy-gd";
import { Segmented, gameButtonClass } from "@/components/ds";
import { TransferOutPanel } from "@/components/wallet/swap-guide-sheet";
import { TransferSheet } from "@/components/transfer-sheet";
import { showAppToast } from "@/lib/celebrate";
import { waitForMined } from "@/lib/wallet/send-contract";
import { cn } from "@/lib/utils";

type BuyGdTab = "buy" | "out";

const k = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0)}M` : n >= 10_000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : Math.floor(n).toLocaleString("en-US");

function buyError(raw: string): string {
  const m = raw.toLowerCase();
  if (/user (rejected|denied)|rejected the request|cancel/.test(m)) return "Cancelled.";
  if (/insufficient|exceeds balance|transfer amount exceeds/.test(m)) return "Not enough of that token in your wallet.";
  if (/stf|st2c|too little received|slippage|price/.test(m)) return "The price moved. Try again.";
  if (/allowance|approve/.test(m)) return "Approve the token first, then buy.";
  return raw || "Couldn't buy G$. Try again.";
}

function usePayBalances() {
  const celo = useTokenBalance(buyGdToken("celo").address);
  const cusd = useTokenBalance(buyGdToken("cusd").address);
  const usdt = useTokenBalance(buyGdToken("usdt").address);
  const usdc = useTokenBalance(buyGdToken("usdc").address);
  const byId: Record<BuyGdTokenId, { formatted: string; refetch: () => void }> = {
    celo,
    cusd,
    usdt,
    usdc,
  };
  return {
    of: (id: BuyGdTokenId) => Number(byId[id].formatted) || 0,
    refetchAll: () => {
      void celo.refetch();
      void cusd.refetch();
      void usdt.refetch();
      void usdc.refetch();
    },
  };
}

export function BuyGdSheet({
  open,
  onOpenChange,
  onSend,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Close this sheet and open Send. Rewards passes its own TransferSheet. */
  onSend?: () => void;
}) {
  const { address } = useAuth();
  const balances = usePayBalances();
  const { writeContractAsync } = useUnifiedWriteContract();
  const [tab, setTab] = useState<BuyGdTab>("buy");
  const [sendOpen, setSendOpen] = useState(false);
  const [tokenId, setTokenId] = useState<BuyGdTokenId>("cusd");
  const token = buyGdToken(tokenId);
  const approval = useTokenApproval(token.address, UNISWAP_V3.swapRouter);
  const [raw, setRaw] = useState("");
  const [quote, setQuote] = useState<BuyGdQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "approving" | "swapping" | "done">("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const [bought, setBought] = useState(0);

  const amount = raw === "" || !/^\d*\.?\d*$/.test(raw) ? 0 : Number(raw);
  const balance = balances.of(tokenId);
  const spendable = spendableBalance(token, balance);
  const busy = step === "approving" || step === "swapping";
  const out = quote ? Number(formatUnits(quote.amountOut, 18)) : 0;

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setQuoteError(null);
    setStep("idle");
    setTab("buy");
  }, [open]);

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
      const wei = parseUnits(String(amount), token.decimals);
      quoteBuyGd(token, wei)
        .then((q) => {
          if (cancelled) return;
          setQuote(q);
          setQuoting(false);
        })
        .catch(() => {
          if (cancelled) return;
          setQuote(null);
          setQuoting(false);
          setQuoteError("Couldn't get a price for that amount. Try a bit less.");
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, amount, token]);

  const run = async () => {
    if (!address) {
      setFormError("Sign in to buy G$.");
      return;
    }
    if (!(amount > 0)) {
      setFormError("Enter how much you want to spend.");
      return;
    }
    if (amount > spendable) {
      setFormError(
        token.reserveForGas
          ? `Keep ${BUY_GAS} CELO for gas. You can spend up to ${trim(spendable)} CELO.`
          : `You have ${trim(balance)} ${token.symbol}.`,
      );
      return;
    }
    if (!quote || quote.amountOut <= 0n) {
      setFormError(quoteError ?? "Wait for the price, then buy.");
      return;
    }
    setFormError(null);
    try {
      const wei = parseUnits(String(amount), token.decimals);
      if (approval.needsApproval(amount)) {
        setStep("approving");
        await approval.approve(amount);
      }
      setStep("swapping");
      const minOut = minAmountOut(quote.amountOut);
      const call = swapBuyGdArgs({
        token,
        amountIn: wei,
        minOut,
        recipient: address as `0x${string}`,
        path: quote.path,
        direct: quote.direct,
      });
      const hash = await writeContractAsync({
        address: UNISWAP_V3.swapRouter,
        abi: SWAP_ROUTER_ABI,
        functionName: call.functionName,
        args: call.args,
      });
      await waitForMined(hash, "The swap didn't go through. Nothing was taken — try again.");
      setBought(out);
      setRaw("");
      setQuote(null);
      setStep("done");
      showAppToast(`Bought about ${k(out)} G$. It's in your wallet.`);
      balances.refetchAll();
    } catch (e) {
      const text = buyError(e instanceof Error ? e.message : String(e));
      setFormError(text);
      showAppToast(text);
      setStep("idle");
    }
  };

  const title = tab === "out" ? "Transfer out" : step === "done" ? "Bought G$" : "Buy G$";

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
        <Segmented<BuyGdTab>
          ariaLabel="Buy G$ or transfer out"
          value={tab}
          onChange={(next) => {
            if (busy) return;
            setTab(next);
          }}
          options={[
            { value: "buy", label: "Buy G$" },
            { value: "out", label: "Transfer out" },
          ]}
        />
      {tab === "out" ? (
        <TransferOutPanel onSend={sendOut} />
      ) : step === "done" ? (
        <>
          <p className="m-0 text-[16px] font-extrabold">About {k(bought || out)} G$ is in your wallet.</p>
          <p className="m-0 text-[13px] font-semibold text-muted-foreground">You can stake it, top up a card, or cheer someone.</p>
          <button
            type="button"
            onClick={() => {
              setStep("idle");
              setFormError(null);
            }}
            className="press-edge flex h-12 w-full items-center justify-center rounded-2xl bg-green text-[14px] font-extrabold uppercase text-white shadow-[0_3px_0_#1d8a52]"
          >
            Buy more
          </button>
          <button type="button" onClick={() => onOpenChange(false)} className="h-10 text-[13px] font-bold text-muted-foreground">
            Done
          </button>
        </>
      ) : (
        <>
          <p className="m-0 text-[13px] font-semibold text-muted-foreground">
            Swap a token in this wallet for G$. Signed here — you don&apos;t connect Uniswap.
          </p>
          <div className="grid grid-cols-4 gap-2">
            {BUY_GD_TOKENS.map((t) => (
              <button
                key={t.id}
                type="button"
                disabled={busy}
                onClick={() => {
                  setTokenId(t.id);
                  setFormError(null);
                }}
                className={cn(
                  "h-10 rounded-full text-[12px] font-extrabold disabled:opacity-40",
                  t.id === tokenId ? "bg-ink text-white" : "bg-well text-ink",
                )}
              >
                {t.symbol}
              </button>
            ))}
          </div>
          <p className="m-0 text-[12px] font-semibold text-muted-foreground">
            You have {trim(balance)} {token.symbol}
            {token.reserveForGas ? ` · keep ${BUY_GAS} CELO for gas` : ""}
          </p>
          <label className="block">
            <span className="label-mono text-[10px] text-muted-foreground">You spend</span>
            <input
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
              className="mt-1 h-12 w-full rounded-2xl border-2 border-ink bg-paper px-3 text-[16px] font-extrabold outline-none"
            />
          </label>
          <button
            type="button"
            disabled={busy || spendable <= 0}
            onClick={() => {
              setRaw(trim(spendable));
              setFormError(null);
            }}
            className="self-start rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold text-white disabled:opacity-40"
          >
            Max
          </button>
          <p className="m-0 text-[14px] font-extrabold">
            {quoting ? "Getting a price…" : amount > 0 && out > 0 ? `You get about ${k(out)} G$` : "You get G$"}
          </p>
          {formError || quoteError ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">{formError ?? quoteError}</p>
          ) : amount > spendable && amount > 0 ? (
            <p className="m-0 text-center text-[12px] font-bold text-orange">
              {token.reserveForGas ? `Keep ${BUY_GAS} CELO for gas.` : `You have ${trim(balance)} ${token.symbol}.`}
            </p>
          ) : (
            <p className="m-0 text-center text-[11px] font-semibold text-muted-foreground">Via Uniswap on Celo · 1% slippage</p>
          )}
          <button
            type="button"
            disabled={busy || !(amount > 0) || quoting || !quote}
            onClick={() => void run()}
            className="press-edge flex h-12 w-full items-center justify-center gap-2 rounded-2xl bg-green text-[14px] font-extrabold uppercase text-white shadow-[0_3px_0_#1d8a52] disabled:opacity-70"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingBag className="h-4 w-4" />}
            {step === "approving" ? `Approve ${token.symbol}…` : step === "swapping" ? "Buying…" : amount > 0 ? `Buy ${k(out || 0)} G$` : "Buy G$"}
          </button>
        </>
      )}
      </div>
    </ResponsiveSheet>
    {onSend ? null : <TransferSheet open={sendOpen} onOpenChange={setSendOpen} />}
    </>
  );
}

const BUY_GAS = "0.01";

function trim(n: number) {
  if (!Number.isFinite(n) || n <= 0) return "0";
  if (n >= 1000) return k(n);
  const s = n.toFixed(n >= 1 ? 4 : 6).replace(/\.?0+$/, "");
  return s;
}

export function BuyGdButton({
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" {...rest} onClick={() => setOpen(true)} className={className}>
        {children ?? (
          <>
            <ShoppingBag className="h-4 w-4" /> Buy G$
          </>
        )}
      </button>
      <BuyGdSheet open={open} onOpenChange={setOpen} />
    </>
  );
}

/** Cheer, top-up, join: they don't have enough G$ — send them to Buy G$. */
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
      <BuyGdButton className={gameButtonClass({ variant: "ink", full: true, size: "sm" })} />
    </div>
  );
}
