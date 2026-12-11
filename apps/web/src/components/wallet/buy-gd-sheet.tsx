"use client";

import { useEffect, useRef, useState, type ButtonHTMLAttributes } from "react";
import { useBalance } from "wagmi";
import { formatUnits, parseUnits } from "viem";
import { ChevronDown, Loader2, ShoppingBag } from "lucide-react";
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
  explainBuyGdError,
  minAmountOut,
  quoteBuyGd,
  quoteCeloToUsdt,
  quoteUsdtToCelo,
  spendableBalance,
  spendableWei,
  swapBuyGdArgs,
} from "@/lib/buy-gd";
import { Segmented, gameButtonClass } from "@/components/ds";
import { TransferOutPanel } from "@/components/wallet/swap-guide-sheet";
import { TransferSheet } from "@/components/transfer-sheet";
import { showAppToast } from "@/lib/celebrate";
import { waitForMined } from "@/lib/wallet/send-contract";
import { cn } from "@/lib/utils";

type BuyGdTab = "buy" | "out";
/** What USDT turns into. CELO always goes to USDT first — its G$ pool is thin. */
type Receive = "gd" | "celo";
type Outcome = "gd" | "usdt" | "celo";

const k = (n: number) =>
  n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n % 1_000_000 ? 2 : 0)}M` : n >= 10_000 ? `${(n / 1000).toFixed(n % 1000 ? 1 : 0)}k` : Math.floor(n).toLocaleString("en-US");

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
  const byId: Record<BuyGdTokenId, PayBal> = { celo, usdt };
  const weiOf = (id: BuyGdTokenId) => {
    const live = byId[id].value;
    if (credit?.id === id && credit.wei > live) return credit.wei;
    return live;
  };
  return {
    of: (id: BuyGdTokenId) => Number(formatUnits(weiOf(id), buyGdToken(id).decimals)) || 0,
    weiOf,
    refetchAll: async () => {
      await Promise.all([celo.refetch(), usdt.refetch()]);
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
  const [credit, setCredit] = useState<{ id: BuyGdTokenId; wei: bigint } | null>(null);
  const balances = usePayBalances(credit);
  const { writeContractAsync } = useUnifiedWriteContract();
  const [tab, setTab] = useState<BuyGdTab>("buy");
  const [sendOpen, setSendOpen] = useState(false);
  const [tokenId, setTokenId] = useState<BuyGdTokenId>("celo");
  const picked = useRef(false);
  const token = buyGdToken(tokenId);
  const approval = useTokenApproval(token.address, UNISWAP_V3.swapRouter);
  const [raw, setRaw] = useState("");
  const [quote, setQuote] = useState<BuyGdQuote | null>(null);
  const [quoting, setQuoting] = useState(false);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [step, setStep] = useState<"idle" | "approving" | "swapping" | "done">("idle");
  const [formError, setFormError] = useState<string | null>(null);
  const [bought, setBought] = useState(0);
  const [gotUsdt, setGotUsdt] = useState(0);
  const [gotCelo, setGotCelo] = useState(0);
  const [receive, setReceive] = useState<Receive>("gd");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [awaitingUsdt, setAwaitingUsdt] = useState(false);

  const weiIn = parseRaw(raw, token.decimals);
  const amount = Number(formatUnits(weiIn, token.decimals)) || 0;
  const balanceWei = balances.weiOf(tokenId);
  const spendableWeiVal = spendableWei(token, balanceWei);
  const balance = Number(formatUnits(balanceWei, token.decimals)) || 0;
  const spendable = Number(formatUnits(spendableWeiVal, token.decimals)) || 0;
  const busy = step === "approving" || step === "swapping";
  const payingCelo = token.id === "celo";
  const toCelo = !payingCelo && receive === "celo";
  const outSymbol = payingCelo ? "USDT" : toCelo ? "CELO" : "G$";
  const usdtOut = payingCelo && quote ? Number(formatUnits(quote.amountOut, 6)) : 0;
  const celoOut = toCelo && quote ? Number(formatUnits(quote.amountOut, 18)) : 0;
  const gdOut = !payingCelo && !toCelo && quote ? Number(formatUnits(quote.amountOut, 18)) : 0;
  const outText = payingCelo ? trim(usdtOut) : toCelo ? trim(celoOut) : k(gdOut);
  const outAmount = payingCelo ? usdtOut : toCelo ? celoOut : gdOut;
  const usdtWei = balances.weiOf("usdt");
  const usdtLanding = token.id === "usdt" && awaitingUsdt && spendableWeiVal <= 0n;

  const pickToken = (id: BuyGdTokenId) => {
    picked.current = true;
    setTokenId(id);
    setRaw("");
    setQuote(null);
    setQuoteError(null);
    setFormError(null);
    void balances.refetchAll();
  };

  const pickReceive = (next: Receive) => {
    if (busy || next === receive) return;
    setReceive(next);
    setQuote(null);
    setQuoteError(null);
    setFormError(null);
  };

  useEffect(() => {
    if (!open) {
      picked.current = false;
      setCredit(null);
      setAwaitingUsdt(false);
      setReceive("gd");
      return;
    }
    setFormError(null);
    setQuoteError(null);
    setStep("idle");
    setOutcome(null);
    setTab("buy");
  }, [open]);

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
      const wei = parseRaw(raw, token.decimals);
      const next =
        token.id === "celo" ? quoteCeloToUsdt(wei) : receive === "celo" ? quoteUsdtToCelo(wei) : quoteBuyGd(token, wei);
      next
        .then((q) => {
          if (cancelled) return;
          setQuote(q);
          setQuoting(false);
        })
        .catch((err) => {
          if (cancelled) return;
          setQuote(null);
          setQuoting(false);
          const raw = err instanceof Error ? err.message : "";
          setQuoteError(
            /rate limit|timeout|fetch|network/i.test(raw)
              ? "Couldn't reach Celo for a price. Wait a few seconds and try again."
              : token.id === "celo"
                ? "Couldn't get a USDT price for that amount. Try a smaller amount."
                : receive === "celo"
                  ? "Couldn't get a CELO price for that amount. Try a smaller amount."
                  : "Couldn't get a G$ price for that amount. Try a smaller amount, or a different token.",
          );
        });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(t);
    };
  }, [open, raw, token, receive]);

  const run = async () => {
    if (!address) {
      setFormError("You're not signed in. Sign in, then buy G$.");
      return;
    }
    if (weiIn <= 0n) {
      setFormError("Enter how much you want to spend.");
      return;
    }
    if (spendableWeiVal <= 0n || weiIn > spendableWeiVal) {
      setFormError(
        usdtLanding
          ? "Your USDT is still landing. Wait a second, then pick USDT and tap Max."
          : missingPayTokenMessage(token, balances.of) ?? (
            token.reserveForGas
              ? `Keep ${BUY_GAS} CELO for gas. You can spend up to ${trim(spendable)} CELO.`
              : `You only have ${trim(balance)} ${token.symbol} in this wallet. Enter a smaller amount, or pick a token you hold.`
          ),
      );
      return;
    }
    if (!quote || quote.amountOut <= 0n) {
      setFormError(
        quoteError ??
          (payingCelo || toCelo
            ? `Wait for the ${outSymbol} price to load, then swap.`
            : "Wait for the G$ price to load, then tap Buy."),
      );
      return;
    }
    setFormError(null);
    try {
      if (approval.needsApproval(amount)) {
        setStep("approving");
        await approval.approve(amount);
      }
      setStep("swapping");
      const minOut = minAmountOut(quote.amountOut);
      const call = swapBuyGdArgs({
        token,
        amountIn: weiIn > spendableWeiVal ? spendableWeiVal : weiIn,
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
      setRaw("");
      setQuote(null);
      if (payingCelo) {
        setCredit({ id: "usdt", wei: minOut });
        setAwaitingUsdt(true);
        setGotUsdt(Number(formatUnits(minOut, 6)) || usdtOut);
        setOutcome("usdt");
        setStep("done");
        showAppToast(`Swapped to about ${trim(usdtOut)} USDT. Pick USDT when you're ready to buy G$.`);
      } else if (toCelo) {
        setCredit(null);
        setGotCelo(celoOut);
        setOutcome("celo");
        setStep("done");
        showAppToast(`Swapped to about ${trim(celoOut)} CELO. It's in your wallet.`);
      } else {
        setCredit(null);
        setBought(gdOut);
        setOutcome("gd");
        setStep("done");
        showAppToast(`Bought about ${k(gdOut)} G$. It's in your wallet.`);
      }
      await balances.refetchAll();
    } catch (e) {
      const mapped = explainBuyGdError(e instanceof Error ? e.message : String(e));
      const text = /not enough of that token/i.test(mapped)
        ? missingPayTokenMessage(token, balances.of) ?? mapped
        : mapped;
      setFormError(text);
      showAppToast(text);
      setStep("idle");
    }
  };

  const title =
    tab === "out"
      ? "Transfer out"
      : step === "done" && outcome === "usdt"
        ? "Got USDT"
        : step === "done" && outcome === "celo"
          ? "Got CELO"
          : step === "done"
            ? "Bought G$"
            : payingCelo
              ? "CELO to USDT"
              : toCelo
                ? "USDT to CELO"
                : "Buy G$";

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
      ) : step === "done" && outcome === "usdt" ? (
        <>
          <p className="m-0 text-[16px] font-extrabold">About {trim(gotUsdt)} USDT is in your wallet.</p>
          <p className="m-0 text-[13px] font-semibold text-muted-foreground">
            Pick USDT from the list when you want to buy G$, or close and come back later. Don&apos;t swap CELO straight to G$.
          </p>
          <button
            type="button"
            onClick={() => {
              setStep("idle");
              setOutcome(null);
              setRaw("");
              setFormError(null);
              void balances.refetchAll();
            }}
            className="press-edge flex h-12 w-full items-center justify-center rounded-2xl bg-green text-[14px] font-extrabold uppercase text-white shadow-[0_3px_0_#1d8a52]"
          >
            Continue
          </button>
          <button type="button" onClick={() => onOpenChange(false)} className="h-10 text-[13px] font-bold text-muted-foreground">
            Later
          </button>
        </>
      ) : step === "done" && outcome === "celo" ? (
        <>
          <p className="m-0 text-[16px] font-extrabold">About {trim(gotCelo)} CELO is in your wallet.</p>
          <button
            type="button"
            onClick={() => {
              setStep("idle");
              setOutcome(null);
              setFormError(null);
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
      ) : step === "done" ? (
        <>
          <p className="m-0 text-[16px] font-extrabold">About {k(bought || gdOut)} G$ is in your wallet.</p>
          <p className="m-0 text-[13px] font-semibold text-muted-foreground">You can stake it, top up a card, or cheer someone.</p>
          <button
            type="button"
            onClick={() => {
              setStep("idle");
              setOutcome(null);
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
            {payingCelo
              ? "Swap CELO to USDT in this wallet, then buy G$. Signed here — you don't connect Uniswap."
              : "Swap USDT in this wallet for G$ or CELO. Signed here — you don't connect Uniswap."}
          </p>
          {payingCelo ? (
            <p className="m-0 rounded-2xl bg-orange/15 px-3 py-2 text-center text-[12px] font-bold text-orange">
              Don&apos;t swap CELO straight to G$. That pool is thin — you get a much worse rate and lose value. Swap to USDT first, then buy G$.
            </p>
          ) : null}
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
                    {t.symbol} · {trim(balances.of(t.id))}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-5 w-5 -translate-y-1/2 text-ink" strokeWidth={2.4} />
            </div>
          </label>
          <p className="m-0 text-[12px] font-semibold text-muted-foreground">
            You have {trim(balance)} {token.symbol} in this wallet
            {token.reserveForGas ? ` · keep ${BUY_GAS} CELO for gas` : ""}
          </p>
          {payingCelo ? null : (
            <div>
              <span className="label-mono text-[10px] text-muted-foreground">You get</span>
              <div className="mt-1">
                <Segmented<Receive>
                  ariaLabel="Token to get"
                  value={receive}
                  onChange={pickReceive}
                  options={[
                    { value: "gd", label: "G$" },
                    { value: "celo", label: "CELO" },
                  ]}
                />
              </div>
            </div>
          )}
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
            disabled={busy || spendableWeiVal <= 0n}
            onClick={() => {
              setRaw(formatMax(spendableWeiVal, token.decimals));
              setFormError(null);
            }}
            className="self-start rounded-full bg-ink px-2.5 py-1 text-[11px] font-extrabold text-white disabled:opacity-40"
          >
            Max
          </button>
          <p className="m-0 text-[14px] font-extrabold">
            {quoting
              ? "Getting a price…"
              : amount > 0 && outAmount > 0
                ? `You get about ${outText} ${outSymbol}`
                : `You get ${outSymbol}`}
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
                  : `You only have ${trim(balance)} ${token.symbol} in this wallet.`)}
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
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShoppingBag className="h-4 w-4" />}
            {step === "approving"
              ? `Approve ${token.symbol}…`
              : step === "swapping"
                ? payingCelo || toCelo
                  ? "Swapping…"
                  : "Buying…"
                : payingCelo || toCelo
                  ? amount > 0
                    ? `Swap to ${outText} ${outSymbol}`
                    : `Swap to ${outSymbol}`
                  : amount > 0
                    ? `Buy ${k(gdOut || 0)} G$`
                    : "Buy G$"}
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

function missingPayTokenMessage(token: ReturnType<typeof buyGdToken>, of: (id: BuyGdTokenId) => number): string | null {
  if (spendableBalance(token, of(token.id)) > 0) return null;
  const held = BUY_GD_TOKENS.filter((t) => t.id !== token.id && spendableBalance(t, of(t.id)) > 0);
  if (held.length === 0) return `You don't have ${token.symbol} in this wallet. Add some, then buy G$.`;
  const best = held.reduce((a, b) => (of(b.id) > of(a.id) ? b : a));
  return `You don't have ${token.symbol} in this wallet. Pick ${best.symbol} — you have ${trim(of(best.id))} of it.`;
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
