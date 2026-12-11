"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useBalance } from "wagmi";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, Check, Copy, Landmark, Loader2, Lock } from "lucide-react";

import { formatUnits } from "viem";
import { useAuth } from "@/hooks/use-auth";
import { hasStoredAuthSession } from "@/lib/auth-session-hint";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { useGoodDollarPrice } from "@/hooks/use-gooddollar-price";
import { useCeloPrice } from "@/hooks/use-celo-price";
import { useGraphUserClaims } from "@/hooks/graph/useGraphUserClaims";
import { useGraphUserForfeitActivity } from "@/hooks/graph/useGraphUserForfeitActivity";
import { useAdminRewardGrants } from "@/hooks/use-admin-reward-grants";
import { useClaimAllAdminRewards } from "@/hooks/use-claim-all-admin-rewards";
import { ForfeitDestinationType } from "@/hooks/use-create-forfeit-commitment";
import { WalletClaimsTab } from "@/components/wallet/wallet-claims-tab";
import { TransferSheet } from "@/components/transfer-sheet";
import { BuyGdSheet } from "@/components/wallet/buy-gd-sheet";
import { CashOutSheet } from "@/components/cashout/cash-out-sheet";
import { useCashOutInfo } from "@/hooks/use-cash-out-info";
import { formatNaira, nairaFor } from "@/lib/cashout/goodcash";
import { showAppToast } from "@/lib/celebrate";
import { LeaderboardPrizeCard } from "@/components/leaderboard/prize-card";
import { MainPage } from "@/components/main-app-header";
import { LeaderboardPagination } from "@/components/leaderboard-pagination";
import { Bolt, Chest, Coin, CoinStack, GameButton, GameCard, ShieldBadge, Trophy, gameButtonClass } from "@/components/ds";
import { RewardsDailyCard } from "@/components/home/daily-money-card";
import { ReferralInviteCard } from "@/components/referral-invite-card";
import { RewardStatusPill, RewardsEarnedCard, RewardsHowYouEarnCard } from "@/components/rewards/rewards-engine-cards";
import { useRewardsSummary } from "@/hooks/use-rewards-summary";
import type { HistoryItem } from "@/lib/rewards/summary";
import { useClaimPanel, useFaceCheck } from "@/contexts/right-panel-context";
import { useGoodDollarClaim } from "@/hooks/useGoodDollarClaim";
import { useUserTotalPoints } from "@/hooks/graph/useUserPoints";
import { formatCompact } from "@/lib/levels";
import {
  CELO_MAINNET_ID,
  CUSD_ADDRESSES,
  GOODDOLLAR_ADDRESSES,
  USDT_ADDRESSES,
  KNOWN_TOKEN_SYMBOLS,
  REWARD_CLAIM_ENABLED,
} from "@/lib/constant";
import { toUsdAmount, getTokenDecimals } from "@/lib/token-amounts";
import { cn, formatGAmount } from "@/lib/utils";

type ActivityItem = {
  id: string;
  kind: "team_reward" | "delulu_claim" | "forfeit_success" | "forfeit_sent" | "engine_reward";
  title: string;
  description: string | null;
  amountLabel: string;
  /** Empty when no tx exists yet (a reward still being sent). */
  txHash: string;
  createdAt: string;
  /** Rewards Engine rows only: anything but confirmed is not counted as earned. */
  status?: "pending" | "confirmed" | "failed";
};

const ENGINE_CATEGORY_TITLE: Record<HistoryItem["category"], string> = {
  daily_proof: "Proof reward",
  weekly_consistency: "Weekly streak bonus",
  campaign_completion: "Mission completed",
  goal_completion: "Goal completed",
  streak_milestone: "Streak bonus",
};

function engineRewardContext(item: HistoryItem): string | null {
  if (item.category === "weekly_consistency" && item.rewardDay) {
    const d = new Date(`${item.rewardDay}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    return `Week of ${d}`;
  }
  if (item.category === "streak_milestone" && item.periodKey) {
    const days = item.periodKey.split(":")[1];
    return days ? `${days} days in a row` : null;
  }
  return item.goalTitle;
}

const LEDGER_PAGE_SIZE = 5;

function forfeitDestinationLabel(type: number | null): string {
  switch (type) {
    case ForfeitDestinationType.Charity:
      return "charity";
    case ForfeitDestinationType.Friend:
      return "a friend";
    case ForfeitDestinationType.CommunityPool:
      return "Delulu";
    default:
      return "its destination";
  }
}

export default function RewardsPage() {
  const router = useRouter();
  const { address, isConnected, isReady } = useAuth();
  const [sendOpen, setSendOpen] = useState(false);
  const [buyGdOpen, setBuyGdOpen] = useState(false);
  // ?swap=gas (Home's "Need gas?" banner, the announcement push): open Swap as G$ → CELO.
  const [swapPreset, setSwapPreset] = useState<{ pay: "gd"; get: "celo" } | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("swap") !== "gas") return;
    setSwapPreset({ pay: "gd", get: "celo" });
    setBuyGdOpen(true);
    const url = new URL(window.location.href);
    url.searchParams.delete("swap");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
  }, []);
  const [cashOutOpen, setCashOutOpen] = useState(false);
  const cashOut = useCashOutInfo();
  const [copied, setCopied] = useState(false);
  const { open: openClaimPanel } = useClaimPanel();
  const { start: openVerify } = useFaceCheck();
  const { isWhitelisted, isInitialized: claimReady } = useGoodDollarClaim();
  const { points } = useUserTotalPoints(address);
  const [optimisticSpend, setOptimisticSpend] = useState({
    gdollar: 0,
    celo: 0,
    cusd: 0,
    usdt: 0,
  });
  const sessionHint = hasStoredAuthSession();
  const [restoreTimedOut, setRestoreTimedOut] = useState(false);
  const [ledgerPage, setLedgerPage] = useState(0);
  const {
    hasPending: hasAdminPending,
    isLoading: isLoadingAdminRewards,
    isClaiming: isClaimingAdmin,
    error: adminClaimError,
    claimAll: claimAllAdminRewards,
    pendingByToken: adminPendingByToken,
  } = useClaimAllAdminRewards(address);

  const adminPendingRows = adminPendingByToken
    .filter((t) => t.pending > 0n)
    .map((t) => {
      const decimals = getTokenDecimals(t.token);
      const amount = parseFloat(formatUnits(t.pending, decimals));
      const symbol = KNOWN_TOKEN_SYMBOLS[t.token.toLowerCase()] ?? "";
      return {
        token: t.token,
        amount,
        symbol,
        display: `${amount.toLocaleString(undefined, { maximumFractionDigits: 4 })} ${symbol}`,
      };
    });
  const primaryPending =
    adminPendingRows.find((r) => r.token.toLowerCase() === GOODDOLLAR_ADDRESSES.mainnet.toLowerCase()) ??
    adminPendingRows[0] ??
    null;
  const secondaryPending = adminPendingRows.filter((r) => r !== primaryPending);
  const { claims, isLoading: isLoadingClaims, error: claimsError } = useGraphUserClaims(address);
  const {
    grants: teamGrants,
    isLoading: isLoadingGrants,
    error: grantsError,
  } = useAdminRewardGrants(address);
  const {
    activity: forfeitActivity,
    isLoading: isLoadingForfeitActivity,
    error: forfeitActivityError,
  } = useGraphUserForfeitActivity(address);
  const {
    summary: rewardsSummary,
    isLoading: isLoadingRewardsSummary,
    error: rewardsSummaryError,
    refetch: refetchRewardsSummary,
  } = useRewardsSummary(address);

  const activityItems = useMemo((): ActivityItem[] => {
    const fromClaims: ActivityItem[] = claims.map((claim) => ({
      id: `claim-${claim.id}`,
      kind: "delulu_claim",
      title: "Reward claimed",
      description: null,
      amountLabel: `+${formatGAmount(claim.amount)} G$`,
      txHash: claim.txHash,
      createdAt: claim.createdAt,
    }));

    const fromGrants: ActivityItem[] = teamGrants.map((grant) => {
      const symbol = grant.tokenSymbol || "token";
      const amountStr =
        symbol === "G$"
          ? formatGAmount(grant.amount)
          : grant.amount.toLocaleString(undefined, { maximumFractionDigits: 4 });
      return {
        id: `grant-${grant.id}`,
        kind: "team_reward",
        title: "Reward received",
        description: grant.reason?.trim() || null,
        amountLabel: `+${amountStr} ${symbol}`,
        txHash: grant.txHash,
        createdAt: grant.createdAt,
      };
    });

    const fromForfeits: ActivityItem[] = forfeitActivity.map((item) => {
      const amountStr = item.amount.toLocaleString(undefined, { maximumFractionDigits: 4 });
      if (item.outcome === "forfeited") {
        return {
          id: `forfeit-${item.id}`,
          kind: "forfeit_sent",
          title: `Sent to ${forfeitDestinationLabel(item.destinationType)}`,
          description: null,
          amountLabel: `-${amountStr} ${item.tokenSymbol}`,
          txHash: item.txHash,
          createdAt: item.createdAt,
        };
      }
      return {
        id: `forfeit-${item.id}`,
        kind: "forfeit_success",
        title: "Stake returned",
        description: null,
        amountLabel: `+${amountStr} ${item.tokenSymbol}`,
        txHash: item.txHash,
        createdAt: item.createdAt,
      };
    });

    const fromEngine: ActivityItem[] = (rewardsSummary?.history ?? []).map((item) => ({
      id: `engine-${item.id}`,
      kind: "engine_reward",
      title: ENGINE_CATEGORY_TITLE[item.category],
      description: engineRewardContext(item),
      amountLabel: `+${formatGAmount(item.amount)} G$`,
      txHash: item.txHash ?? "",
      createdAt: item.createdAt,
      status: item.status,
    }));

    return [...fromClaims, ...fromGrants, ...fromForfeits, ...fromEngine].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
    );
  }, [claims, teamGrants, forfeitActivity, rewardsSummary]);

  const isLoadingActivity = isLoadingClaims || isLoadingGrants || isLoadingForfeitActivity || isLoadingRewardsSummary;
  const activityError = claimsError || grantsError || forfeitActivityError || rewardsSummaryError;

  // Clamp when the list shrinks (e.g. after a refetch) so we never sit on an empty page.
  const ledgerPageCount = Math.max(1, Math.ceil(activityItems.length / LEDGER_PAGE_SIZE));
  const safeLedgerPage = Math.min(ledgerPage, ledgerPageCount - 1);
  const ledgerPageItems = activityItems.slice(safeLedgerPage * LEDGER_PAGE_SIZE, (safeLedgerPage + 1) * LEDGER_PAGE_SIZE);

  const {
    formatted: gDollarBalance,
    isLoading: isGdLoading,
    error: gdError,
    refetch: refetchGd,
  } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const {
    formatted: cusdBalance,
    isLoading: isCusdLoading,
    error: cusdError,
    refetch: refetchCusd,
  } = useTokenBalance(CUSD_ADDRESSES.mainnet);
  const {
    formatted: usdtBalance,
    isLoading: isUsdtLoading,
    error: usdtError,
    refetch: refetchUsdt,
  } = useTokenBalance(USDT_ADDRESSES.mainnet);
  const {
    data: celoBalance,
    isLoading: isCeloLoading,
    error: celoError,
    refetch: refetchCelo,
  } = useBalance({
    address,
    chainId: CELO_MAINNET_ID,
    query: { enabled: !!address },
  });

  const { usd: gdPrice } = useGoodDollarPrice();
  const { usd: celoPrice } = useCeloPrice();

  const gdBalanceNum = !isGdLoading && !gdError ? parseFloat(gDollarBalance) || 0 : null;
  const cusdBalanceNum = !isCusdLoading && !cusdError ? parseFloat(cusdBalance) || 0 : null;
  const usdtBalanceNum = !isUsdtLoading && !usdtError ? parseFloat(usdtBalance) || 0 : null;
  const celoBalanceNum =
    !isCeloLoading && !celoError && celoBalance ? parseFloat(celoBalance.formatted) || 0 : null;

  const gdDisplay = Math.max(0, (gdBalanceNum ?? 0) - optimisticSpend.gdollar);
  const cusdDisplay = Math.max(0, (cusdBalanceNum ?? 0) - optimisticSpend.cusd);
  const usdtDisplay = Math.max(0, (usdtBalanceNum ?? 0) - optimisticSpend.usdt);
  const celoDisplay = Math.max(0, (celoBalanceNum ?? 0) - optimisticSpend.celo);

  const gdUsd = gdBalanceNum != null ? toUsdAmount(gdDisplay, GOODDOLLAR_ADDRESSES.mainnet, gdPrice) : null;
  const cusdUsd = cusdBalanceNum != null ? toUsdAmount(cusdDisplay, CUSD_ADDRESSES.mainnet, null) : null;
  const usdtUsd = usdtBalanceNum != null ? toUsdAmount(usdtDisplay, USDT_ADDRESSES.mainnet, null) : null;
  const celoUsd = celoBalanceNum != null && celoPrice != null ? celoDisplay * celoPrice : null;

  const usdLegs = [gdUsd, cusdUsd, usdtUsd, celoUsd];
  const knownUsdLegs = usdLegs.filter((v): v is number => v != null);
  const totalUsd = knownUsdLegs.reduce((sum, v) => sum + v, 0);
  const hasAnyUsdValue = knownUsdLegs.length > 0;

  const otherBalancesLine = (() => {
    const parts: string[] = [];
    if (usdtBalanceNum != null && usdtDisplay > 0) parts.push(`${usdtDisplay.toFixed(2)} USDT`);
    if (cusdBalanceNum != null && cusdDisplay > 0) parts.push(`${cusdDisplay.toFixed(2)} cUSD`);
    if (celoBalanceNum != null && celoDisplay > 0) parts.push(`${celoDisplay.toFixed(3)} CELO`);
    return parts.length > 0 ? `+ ${parts.join(" · ")}` : null;
  })();

  // Not face-verified and holding no G$: show points and what verifying unlocks.
  const showUnverified = claimReady && !isWhitelisted && !isGdLoading && gdDisplay <= 0;

  const balancesLoaded = !isGdLoading && !isCusdLoading && !isUsdtLoading && !isCeloLoading;
  // Cash out to a Nigerian bank: wherever it's on, for anyone holding G$ (no location check since 11 Dec).
  const canCashOut = cashOut.enabled && cashOut.inNigeria && gdBalanceNum != null && gdDisplay >= 1;
  const hasSendableBalance =
    gdDisplay > 0 || cusdDisplay > 0 || usdtDisplay > 0 || celoDisplay > 0;

  // Arrived from Home's cash-out banner (?cashout=1): open the sheet once the
  // balance and cash-out info are in. No G$ to cash out → say what to do next.
  const [cashOutAsked, setCashOutAsked] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("cashout") === "1") setCashOutAsked(true);
  }, []);
  useEffect(() => {
    if (!cashOutAsked || !cashOut.enabled || !cashOut.inNigeria || isGdLoading || gdBalanceNum == null) return;
    setCashOutAsked(false);
    router.replace("/rewards", { scroll: false });
    if (gdDisplay >= 1) setCashOutOpen(true);
    else showAppToast("You need some G$ to cash out. Claim your free daily G$ first.");
  }, [cashOutAsked, cashOut.enabled, cashOut.inNigeria, isGdLoading, gdBalanceNum, gdDisplay, router]);

  // Drop optimistic spends once RPC balances have caught up (full drain),
  // or when the raw balance alone already reflects the spend.
  useEffect(() => {
    setOptimisticSpend((prev) => {
      if (
        prev.gdollar === 0 &&
        prev.cusd === 0 &&
        prev.usdt === 0 &&
        prev.celo === 0
      ) {
        return prev;
      }
      const next = { ...prev };
      let changed = false;
      // If chain balance is already at/under the optimistic remainder (≈0 after full send), clear.
      if (prev.gdollar > 0 && gdBalanceNum != null && gdBalanceNum <= 1e-9) {
        next.gdollar = 0;
        changed = true;
      }
      if (prev.cusd > 0 && cusdBalanceNum != null && cusdBalanceNum <= 1e-9) {
        next.cusd = 0;
        changed = true;
      }
      if (prev.usdt > 0 && usdtBalanceNum != null && usdtBalanceNum <= 1e-9) {
        next.usdt = 0;
        changed = true;
      }
      if (prev.celo > 0 && celoBalanceNum != null && celoBalanceNum <= 1e-9) {
        next.celo = 0;
        changed = true;
      }
      return changed ? next : prev;
    });
  }, [gdBalanceNum, cusdBalanceNum, usdtBalanceNum, celoBalanceNum]);

  useEffect(() => {
    if (!sessionHint || isConnected) {
      setRestoreTimedOut(false);
      return;
    }
    const id = window.setTimeout(() => setRestoreTimedOut(true), 3_000);
    return () => window.clearTimeout(id);
  }, [sessionHint, isConnected]);


  const awaitingAuth = !restoreTimedOut && (!isReady || (!isConnected && sessionHint));

  useEffect(() => {
    if (!awaitingAuth && !isConnected) router.replace("/sign-in");
  }, [awaitingAuth, isConnected, router]);

  if (awaitingAuth || !isConnected || !address) {
    return (
      <MainPage>
        <div className="mx-auto w-full max-w-3xl xl:max-w-3xl">
          <div className="sticky top-0 z-40 bg-background/95 backdrop-blur-sm border-b border-border px-4 py-3 flex items-center gap-3">
            <div className="h-9 w-9 animate-pulse rounded-full bg-muted/60" />
            <div className="h-5 w-20 animate-pulse rounded-md bg-muted/60" />
          </div>
          <div className="px-4 pt-5 space-y-6">
            <div className="h-48 w-full animate-pulse rounded-3xl bg-muted/40" />
            <div className="h-24 w-full animate-pulse rounded-2xl bg-muted/40" />
            <div className="h-40 w-full animate-pulse rounded-2xl bg-muted/40" />
          </div>
        </div>
      </MainPage>
    );
  }

  return (
    <>
      <MainPage>
        <div className="mx-auto w-full">
        <div className="mx-auto flex max-w-3xl flex-col gap-4 px-5 pb-10 pt-2.5 lg:pt-6 xl:max-w-3xl">
          <h1 className="m-0 animate-rise text-2xl font-bold leading-[1.2] tracking-[-0.02em]">Rewards</h1>

          {showUnverified ? (
            <>
              {/* Not verified yet (design: RewardsNew.dc.html) */}
              <GameCard className="flex animate-rise items-center gap-3.5 p-4">
                <span className="animate-bounce-in">
                  <Bolt size={52} />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-display text-[40px] font-extrabold uppercase leading-none tabular-nums">
                    {formatCompact(points ?? 0)} pts
                  </div>
                  <div className="label-mono mt-1 text-[10px] text-muted-foreground">Total points</div>
                </div>
              </GameCard>

              <div className="relative flex animate-rise items-center gap-3 rounded-[20px] border-2 border-blue-line bg-blue-soft py-3 pl-3.5 pr-3 shadow-edge-blue-line">
                <ShieldBadge size={44} />
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold">Unlock free money</div>
                  <div className="label-mono mt-[3px] text-[10px] text-blue">One quick face check</div>
                </div>
                <GameButton variant="blue" size="sm" onClick={openVerify}>
                  Verify
                </GameButton>
              </div>
              <GameButton variant="ink" full onClick={() => setBuyGdOpen(true)}>
                <ArrowLeftRight className="h-4 w-4" strokeWidth={2} />
                Swap
              </GameButton>

              <div className="flex flex-col gap-2.5 pt-2">
                <span className="label-mono text-muted-foreground">Unlocks with verification</span>
                {[
                  { art: <Chest size={44} grey />, title: "Daily G$", sub: "Free every day" },
                  { art: <Coin size={40} />, title: "Stake money", sub: "Put G$ on your contracts" },
                  { art: <Trophy size={42} />, title: "Mission prizes", sub: "Join pools with real G$" },
                ].map((row) => (
                  <button
                    key={row.title}
                    type="button"
                    onClick={openVerify}
                    className="flex animate-rise items-center gap-3 rounded-[20px] border-2 border-line bg-white px-3.5 py-3 text-left shadow-edge"
                  >
                    <span className="relative flex h-12 w-12 shrink-0 items-center justify-center">
                      {row.art}
                      <span className="absolute -bottom-1 -right-1 flex h-[22px] w-[22px] items-center justify-center rounded-full border-2 border-white bg-ink text-white">
                        <Lock className="h-3 w-3" strokeWidth={2.6} />
                      </span>
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold">{row.title}</div>
                      <div className="label-mono mt-0.5 text-[10px] text-muted-foreground">{row.sub}</div>
                    </div>
                    <span className={gameButtonClass({ variant: "blue", size: "sm" })}>Verify</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <>
              {/* Balance */}
              <GameCard className="animate-rise p-4">
                <div className="flex items-center gap-3.5">
                  <span className="animate-bounce-in">
                    <Coin size={52} />
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-display text-[40px] font-extrabold uppercase leading-none tabular-nums">
                      {isGdLoading || gdError ? "—" : `${gdDisplay.toLocaleString("en-US", { maximumFractionDigits: 0 })} G$`}
                    </div>
                    <div className="label-mono mt-1 truncate text-[10px] text-muted-foreground">
                      {otherBalancesLine ?? (hasAnyUsdValue && balancesLoaded ? `≈ $${totalUsd.toFixed(2)}` : "\u00a0")}
                    </div>
                    {canCashOut && cashOut.nairaPerG ? (
                      <div className="mt-1 text-[12px] font-extrabold tabular-nums text-green-edge">
                        ≈ {formatNaira(nairaFor(gdDisplay, cashOut.nairaPerG))} in your bank
                      </div>
                    ) : null}
                    {gdError ? (
                      <p className="mt-1 text-[11px] font-semibold text-orange">Couldn&apos;t load your balance. Try again.</p>
                    ) : null}
                  </div>
                </div>
                <div className="mt-4 grid grid-cols-4 gap-2">
                  <GameButton
                    variant="line"
                    size="sm"
                    disabled={balancesLoaded && !hasSendableBalance}
                    onClick={() => setSendOpen(true)}
                  >
                    <ArrowUpRight className="h-4 w-4" strokeWidth={2} />
                    Send
                  </GameButton>
                  <GameButton variant="line" size="sm" onClick={openClaimPanel}>
                    <ArrowDownLeft className="h-4 w-4" strokeWidth={2} />
                    Get
                  </GameButton>
                  <GameButton variant="line" size="sm" onClick={() => setBuyGdOpen(true)}>
                    <ArrowLeftRight className="h-4 w-4" strokeWidth={2} />
                    Swap
                  </GameButton>
                  <GameButton
                    variant="line"
                    size="sm"
                    onClick={() => {
                      void navigator.clipboard.writeText(address).then(() => {
                        setCopied(true);
                        window.setTimeout(() => setCopied(false), 1500);
                      });
                    }}
                  >
                    {copied ? <Check className="h-4 w-4" strokeWidth={2.4} /> : <Copy className="h-4 w-4" strokeWidth={2} />}
                    {copied ? "Copied" : "Copy"}
                  </GameButton>
                </div>
                {canCashOut ? (
                  <GameButton variant="green" size="sm" full className="mt-2" onClick={() => setCashOutOpen(true)}>
                    <Landmark className="h-4 w-4" strokeWidth={2.2} />
                    Cash out to a Nigerian bank
                  </GameButton>
                ) : null}
              </GameCard>

              {/* This week's pot — G$ Movement while the contest is live. */}
              {/* Wide screens: the Weekly Pot is in the right-hand column. */}
              <LeaderboardPrizeCard className="animate-rise xl:hidden" />

              {/* Free daily money (GoodDollar UBI) */}
              <RewardsDailyCard />

              {/* G$ earned through the Rewards Engine */}
              <RewardsEarnedCard
                summary={rewardsSummary}
                isLoading={isLoadingRewardsSummary}
                error={rewardsSummaryError}
                onRetry={() => void refetchRewardsSummary()}
              />

              {/* Rewards ready to claim */}
              <GameCard className="flex animate-rise items-center gap-3 px-3.5 py-3">
                <CoinStack className="h-10 w-11" />
                <div className="min-w-0 flex-1">
                  <div className="font-bold">
                    {primaryPending
                      ? `${primaryPending.amount.toLocaleString(undefined, { maximumFractionDigits: 2 })} ${primaryPending.symbol} reward`
                      : "Proof rewards"}
                  </div>
                  <div className="label-mono mt-0.5 truncate text-[10px] text-muted-foreground">
                    {isLoadingAdminRewards
                      ? "Checking…"
                      : primaryPending
                        ? secondaryPending.length > 0
                          ? `+ ${secondaryPending.map((r) => r.display).join(" + ")}`
                          : "Ready to claim"
                        : "Nothing yet"}
                  </div>
                </div>
                <GameButton
                  variant="green"
                  size="sm"
                  disabled={!REWARD_CLAIM_ENABLED || !hasAdminPending || isClaimingAdmin}
                  onClick={() => {
                    setSendOpen(false);
                    // Confetti fires inside claimAll on the first mined success.
                    void claimAllAdminRewards();
                  }}
                >
                  {isClaimingAdmin ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Claim
                </GameButton>
              </GameCard>
              {adminClaimError ? <p className="-mt-2 text-[11px] font-semibold text-orange">{adminClaimError}</p> : null}

              {/* Reward categories with live progress */}
              <RewardsHowYouEarnCard summary={rewardsSummary} />

            </>
          )}

          {/* Invite link while a referral campaign is live; past referrals otherwise */}
          <ReferralInviteCard address={address} />

          {/* Campaign prizes, stake reclaims, friend rewards: only when something is claimable */}
          <WalletClaimsTab address={address} onlyWhenClaimable />

          {/* Ledger */}
          <section className="pt-2">
            <span className="label-mono text-muted-foreground">Ledger</span>
            {isLoadingActivity && activityItems.length === 0 ? (
              <div>
                {Array.from({ length: 3 }).map((_, i) => (
                  <div key={i} className="flex items-center gap-3.5 border-b border-dashed border-line py-3">
                    <div className="h-6 w-5 shrink-0 animate-pulse rounded bg-line" />
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="h-3.5 w-28 animate-pulse rounded bg-line" />
                      <div className="h-2.5 w-20 animate-pulse rounded bg-line" />
                    </div>
                    <div className="h-3.5 w-14 animate-pulse rounded bg-line" />
                  </div>
                ))}
              </div>
            ) : activityError && activityItems.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">Couldn&apos;t load your ledger. Check your connection and try again.</p>
            ) : activityItems.length === 0 ? (
              <p className="py-6 text-sm text-muted-foreground">Stakes returned, forfeits and rewards will show up here.</p>
            ) : (
              <div>
                {ledgerPageItems.map((item) => (
                  <LedgerRow key={item.id} item={item} />
                ))}
                {activityItems.length > LEDGER_PAGE_SIZE ? (
                  <LeaderboardPagination
                    page={safeLedgerPage}
                    rangeStart={safeLedgerPage * LEDGER_PAGE_SIZE + 1}
                    rangeEnd={safeLedgerPage * LEDGER_PAGE_SIZE + ledgerPageItems.length}
                    total={activityItems.length}
                    hasNextPage={safeLedgerPage < ledgerPageCount - 1}
                    onPrev={() => setLedgerPage(Math.max(0, safeLedgerPage - 1))}
                    onNext={() => setLedgerPage(safeLedgerPage + 1)}
                  />
                ) : null}
              </div>
            )}
          </section>
        </div>
        </div>
      </MainPage>

      <BuyGdSheet
        open={buyGdOpen}
        onOpenChange={(o) => {
          setBuyGdOpen(o);
          if (!o) setSwapPreset(null);
        }}
        initialPay={swapPreset?.pay}
        initialGet={swapPreset?.get}
        onSend={() => {
          setBuyGdOpen(false);
          setSendOpen(true);
        }}
      />
      <TransferSheet
        open={sendOpen}
        onOpenChange={setSendOpen}
        onTransferBroadcast={({ tokenId, amount }) => {
          setOptimisticSpend((prev) => ({
            ...prev,
            [tokenId]: prev[tokenId] + amount,
          }));
        }}
        onTransferFailed={({ tokenId, amount }) => {
          setOptimisticSpend((prev) => ({
            ...prev,
            [tokenId]: Math.max(0, prev[tokenId] - amount),
          }));
        }}
        onTransferSuccess={() => {
          // Sheet already refetched shared wagmi balances; clear deltas before a
          // parent re-render can double-subtract against the new raw values.
          setOptimisticSpend({ gdollar: 0, celo: 0, cusd: 0, usdt: 0 });
          void Promise.all([refetchGd(), refetchCusd(), refetchUsdt(), refetchCelo()]);
        }}
      />

      <CashOutSheet
        open={cashOutOpen}
        onOpenChange={setCashOutOpen}
        inNigeria={cashOut.inNigeria}
        onSend={() => { setCashOutOpen(false); setSendOpen(true); }}
        onCashedOut={() => { void Promise.all([refetchGd(), refetchUsdt()]); }}
      />
    </>
  );
}

function LedgerRow({ item }: { item: ActivityItem }) {
  const out = item.kind === "forfeit_sent";
  // A reward that hasn't confirmed on-chain must never look earned.
  const unpaid = item.status === "pending" || item.status === "failed";
  const when = new Date(item.createdAt);
  const date = when.toLocaleDateString("en-GB", { day: "2-digit", month: "short" });
  const time = item.kind === "engine_reward" ? when.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : null;
  const amount = item.amountLabel.replace(/^-/, "−").replace(/ G\$$/, "");
  const tone = unpaid ? "text-muted-foreground" : out ? "text-orange" : "text-green-edge";
  const className = "flex animate-rise items-center gap-3.5 border-b border-dashed border-line py-3 text-ink no-underline";
  const body = (
    <>
      <span className={cn("w-5 font-display text-[28px] font-extrabold leading-none", tone)}>
        {out ? "−" : "+"}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate font-semibold">{item.title}</span>
          {item.status ? <RewardStatusPill status={item.status} /> : null}
        </div>
        <div className="label-mono mt-[3px] truncate text-[10px] text-muted-foreground">
          {[item.description, time ? `${date}, ${time}` : date].filter(Boolean).join(" · ")}
        </div>
      </div>
      <span
        className={cn(
          "label-mono shrink-0 text-[13px] font-semibold tracking-[0.06em]",
          tone,
          item.status === "failed" && "line-through",
        )}
      >
        {amount}
      </span>
    </>
  );
  if (!item.txHash) return <div className={className}>{body}</div>;
  return (
    <a href={`https://celoscan.io/tx/${item.txHash}`} target="_blank" rel="noopener noreferrer" className={className}>
      {body}
    </a>
  );
}
