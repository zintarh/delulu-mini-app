"use client";

import { useEffect, useMemo, useState } from "react";
import { parseUnits } from "viem";
import { useChainId } from "wagmi";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Coins, Lock, RotateCcw } from "lucide-react";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { LowBalancePanel } from "@/components/low-balance-panel";
import { PhotoPrivacySwitch } from "@/components/bingo/photo-privacy-switch";
import { Coin, GameButton, GameLink } from "@/components/ds";
import { useAuth } from "@/hooks/use-auth";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { useTokenApproval } from "@/hooks/use-token-approval";
import { useCommunityCampaignTokenApproval } from "@/hooks/use-community-campaign-token-approval";
import { useJoinCommunityCampaignOnChain } from "@/hooks/use-community-campaign-onchain";
import { ForfeitCadence, ForfeitDestinationType, useCreateForfeitCommitment } from "@/hooks/use-create-forfeit-commitment";
import { joinCommunityCampaignWithWallet } from "@/lib/community/join-campaign-client";
import { celebrateCampaignJoin } from "@/lib/celebrate";
import { CELO_MAINNET_ID, GOODDOLLAR_ADDRESSES, getForfeitMarketAddress, getRewardVaultAddress } from "@/lib/constant";
import type { BingoView } from "@/lib/bingo/view";
import { finishRollingStart } from "@/lib/bingo/rolling-client";
import { rollingFirstDeadline, rollingStartsTomorrow } from "@/lib/bingo/types";
import { fmtDay, fmtG } from "@/lib/bingo/format";
import { cn } from "@/lib/utils";
import { useStakeRules } from "@/hooks/use-stake-rules";
import { bingoStakeLocked, lockedStakeReason } from "@/lib/bingo/stake-gate";
import { useVaultFunds, useVaultStake } from "@/hooks/use-vault-stake";
import { ticketsFor } from "@/lib/pool/tickets";

const DAY_S = 86_400;

/**
 * Pick a stake and join. Everything that can cost money is spelled out
 * before the stake moves: what a miss costs, where it goes, when the stake
 * comes back, and the real reward amounts.
 *
 * Weekly Bingos join a tier's CommunityMarket campaign; 3-day Bingos open the
 * player's own daily Forfeit goal (personal clock, starts now).
 */
export function BingoJoinSheet({
  bingo,
  open,
  onOpenChange,
  onJoined,
  initialTierKey,
}: {
  bingo: BingoView;
  open: boolean;
  /** Pre-pick a tier (the welcome gift opens on Starter). */
  initialTierKey?: string;
  onOpenChange: (open: boolean) => void;
  onJoined: () => void | Promise<void>;
}) {
  const { address } = useAuth();
  const chainId = useChainId();
  const rolling = bingo.enrollment === "rolling";
  const tiers = bingo.tiers.filter((t) => t.ready && (rolling || t.campaignId));
  const [tierKey, setTierKey] = useState((initialTierKey && tiers.some((t) => t.key === initialTierKey) ? initialTierKey : tiers[0]?.key) ?? "");
  // Season 2: tiers under this wallet's minimum stake are locked.
  const { rules: stakeRules, loading: rulesLoading } = useStakeRules(address);
  // The Season 2 minimum is for 7-day Bingos: First Week is gated on eligibility instead,
  // and 3-day Bingos are the light way in. Starter 100 G$ cards are newcomer-only.
  const isLocked = (stake: number) => bingoStakeLocked(bingo, stake, stakeRules);
  const firstOpen = tiers.find((t) => !isLocked(t.stake));
  useEffect(() => {
    if (rulesLoading) return;
    const cur = tiers.find((t) => t.key === tierKey);
    // Mixed cards: land on a stake they can actually pay. Starter-only cards stay
    // on 100 G$ so we can say why that card is closed.
    if (cur && isLocked(cur.stake) && firstOpen) setTierKey(firstOpen.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rulesLoading, stakeRules.minStake, stakeRules.live, firstOpen?.key]);
  const tier = tiers.find((t) => t.key === tierKey) ?? tiers[0];
  const tierLocked = !!tier && isLocked(tier.stake);
  const lockReason = tier && tierLocked ? lockedStakeReason(bingo, tier.stake, stakeRules) : null;
  // Photo-reward spots: joining is never limited, but only a few cards pay per photo (biggest stakes first).
  const { data: spots } = useQuery({
    queryKey: ["bingo-spots", address?.toLowerCase()],
    enabled: open && !!address && rolling,
    staleTime: 60_000,
    queryFn: async () => {
      const r = await fetch(`/api/bingo/spots?address=${address}`);
      return r.ok ? ((await r.json()) as { max: number | null; used: number; bingoStakes: number[] }) : null;
    },
  });
  const spotsFull = !!spots?.max && spots.used >= spots.max;
  const smaller = spotsFull && tier ? spots!.bingoStakes.filter((n) => n < tier.stake).sort((a, b) => a - b)[0] : undefined;
  const { formatted, refetch } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const balance = Number(formatted) || 0;
  // G$ already in the player's Delulu rewards (stake credit + unclaimed rewards) can pay a
  // rolling card's stake straight from the vault — a rollover, no wallet G$ or approval.
  const vault = useVaultFunds(address);
  const { stakeFromVaultAndWait } = useVaultStake();
  const [useWallet, setUseWallet] = useState(false);

  // Weekly: CommunityMarket. Rolling: ForfeitMarket.
  const weeklyApproval = useCommunityCampaignTokenApproval("G$");
  const forfeitMarket = useMemo(() => {
    try {
      return getForfeitMarketAddress(chainId);
    } catch {
      return undefined;
    }
  }, [chainId]);
  const rollingApproval = useTokenApproval(GOODDOLLAR_ADDRESSES.mainnet, forfeitMarket);
  const rewardVaultAddr = useMemo(() => {
    try {
      return getRewardVaultAddress(CELO_MAINNET_ID);
    } catch {
      return undefined;
    }
  }, []);
  const vaultApproval = useTokenApproval(GOODDOLLAR_ADDRESSES.mainnet, rewardVaultAddr);
  const { joinCommunityCampaignAndWait } = useJoinCommunityCampaignOnChain();
  const { createCommitmentAndWait } = useCreateForfeitCommitment();

  const [step, setStep] = useState<"idle" | "approving" | "joining" | "saving">("idle");
  const [error, setError] = useState<string | null>(null);

  const required = bingo.missions.filter((m) => !m.bonus).length;
  const perMiss = tier ? (tier.stake * tier.forfeitPct) / 100 : 0;
  // Rolling cards can take part of the stake from the vault (credit, then rewards) and the rest from the wallet.
  const vaultPart = rolling && vault.live && tier ? Math.min(vault.total, tier.stake) : 0;
  const vaultCovers = vaultPart > 0;
  const payFromVault = vaultCovers && !useWallet;
  const walletPart = tier ? (payFromVault ? Math.max(0, tier.stake - vaultPart) : tier.stake) : 0;
  const short = tier ? Math.max(0, walletPart - balance) : 0;
  const lastDay = bingo.cycle ? fmtDay(Date.parse(bingo.cycle.endsAt) - 1) : "";

  const planLine = (t: (typeof tiers)[number]) => {
    const extra = typeof t.completionReward === "number" && t.completionReward > 0 ? t.completionReward : 0;
    const tickets = ticketsFor(t.stake, stakeRules.tier === "newcomer");
    const back = extra > 0 ? `Stake back, plus ${fmtG(extra)} G$` : "Stake back when you finish";
    return tickets > 0 ? `${back} · ${tickets} pot tickets` : back;
  };
  const howItWorks = !tier
    ? ""
    : rolling
      ? `${rollingStartsTomorrow() ? "Starts tomorrow." : "Day 1 is today."} One photo a day for ${required} days. Miss a day and the stake goes to the pot.`
      : perMiss > 0
        ? `One photo a day for ${required} days. Miss a day and you lose ${fmtG(perMiss)} G$. Stake comes back after ${lastDay}.`
        : `One photo a day for ${required} days. A missed day costs nothing. Stake comes back after ${lastDay}.`;

  const joinWeekly = async () => {
    if (!address || !tier?.campaignId) return;
    if (weeklyApproval.needsApproval(tier.stake)) {
      setStep("approving");
      await weeklyApproval.approve(tier.stake);
    }
    setStep("joining");
    await joinCommunityCampaignWithWallet(tier.campaignId, address, joinCommunityCampaignAndWait, { campaignTitle: bingo.title });
  };

  const joinRolling = async () => {
    if (!address || !tier) return;
    if (payFromVault) {
      if (walletPart > 0 && vaultApproval.needsApproval(walletPart)) {
        setStep("approving");
        await vaultApproval.approve(walletPart);
      }
      setStep("joining");
      const verifier = await fetch("/api/bingo/verifier")
        .then((r) => r.json())
        .then((j: { address?: string | null }) => (j.address && /^0x[0-9a-f]{40}$/i.test(j.address) ? (j.address as `0x${string}`) : undefined))
        .catch(() => undefined);
      const txHash = await stakeFromVaultAndWait({
        stakeAmountWei: parseUnits(String(tier.stake), 18),
        useRewards: true,
        destinationType: ForfeitDestinationType.CommunityPool,
        cadence: ForfeitCadence.Daily,
        totalPeriods: required,
        periodSeconds: DAY_S,
        firstDeadline: rollingFirstDeadline(),
        verifier,
      });
      setStep("saving");
      await finishRollingStart(bingo.slug, address, {
        txHash,
        title: `${bingo.title} Bingo`,
        description: bingo.missions.map((m, i) => `Day ${i + 1}: ${m.title}`).join(" · "),
      });
      void vault.refetch();
      await celebrateCampaignJoin(bingo.title);
      return;
    }
    if (rollingApproval.needsApproval(tier.stake)) {
      setStep("approving");
      await rollingApproval.approve(tier.stake);
    }
    setStep("joining");
    // The player signs each day themselves. The server address is no longer attached as verifier.
    const verifier = await fetch("/api/bingo/verifier")
      .then((r) => r.json())
      .then((j: { address?: string | null }) => (j.address && /^0x[0-9a-f]{40}$/i.test(j.address) ? (j.address as `0x${string}`) : undefined))
      .catch(() => undefined);
    const txHash = await createCommitmentAndWait({
      verifier,
      token: GOODDOLLAR_ADDRESSES.mainnet as `0x${string}`,
      stakeAmountWei: parseUnits(String(tier.stake), 18),
      destinationType: ForfeitDestinationType.CommunityPool,
      cadence: ForfeitCadence.Daily,
      totalPeriods: required,
      periodSeconds: DAY_S,
      // Days follow the calendar: day 1 closes at midnight (Lagos), not 24h from now.
      firstDeadline: rollingFirstDeadline(),
    });
    setStep("saving");
    await finishRollingStart(bingo.slug, address, {
      txHash,
      title: `${bingo.title} Bingo`,
      description: bingo.missions.map((m, i) => `Day ${i + 1}: ${m.title}`).join(" · "),
    });
    await celebrateCampaignJoin(bingo.title);
  };

  const join = async () => {
    setError(null);
    if (tierLocked) {
      setError(lockReason ?? `This card is for new players in their first week. After that you need ${fmtG(stakeRules.minStake)} G$.`);
      return;
    }
    try {
      await (rolling ? joinRolling() : joinWeekly());
      void refetch();
      await onJoined();
      onOpenChange(false);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setError(/user (rejected|denied)|rejected the request|cancel/i.test(msg) ? "Cancelled." : msg || "Couldn't join. Try again.");
    } finally {
      setStep("idle");
    }
  };

  const busy = step !== "idle";
  const label =
    step === "approving" ? "Approving…" : step === "joining" ? "Staking…" : step === "saving" ? "Opening your card…" : `Stake ${fmtG(tier?.stake ?? 0)} G$ & ${rolling ? "start" : "join"}`;

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(o) => !busy && onOpenChange(o)}
      title={rolling ? `Start ${bingo.title}` : `Join ${bingo.title}`}
      sheetClassName="rounded-t-3xl pb-10"
      modalClassName="max-w-xl"
    >
      <div className="flex flex-col gap-4 px-5 pt-1">
        {!rolling && bingo.cycle?.phase === "upcoming" ? (
          <p className="label-mono flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <CalendarDays className="h-3.5 w-3.5" /> Starts {fmtDay(bingo.cycle.startsAt)}
          </p>
        ) : null}

        {tiers.length > 1 ? (
          <div className="flex flex-col gap-2" role="radiogroup" aria-label="Stake">
            {tiers.map((t) => {
              const selected = t.key === tier?.key;
              const locked = isLocked(t.stake);
              return (
                <button
                  key={t.key}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => setTierKey(t.key)}
                  disabled={busy}
                  className={cn(
                    "flex items-center gap-3 rounded-2xl border bg-white px-4 py-3 text-left",
                    locked && "opacity-70",
                    selected ? "border-[#1f9a5b]" : "border-line",
                  )}
                >
                  <span className={cn("flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2", selected ? "border-[#1f9a5b]" : "border-line")} aria-hidden>
                    {selected ? <span className="h-2.5 w-2.5 rounded-full bg-[#1f9a5b]" /> : locked ? <Lock className="h-3 w-3 text-muted-foreground" /> : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] font-bold leading-tight">{t.label}</span>
                    <span className={cn("mt-0.5 block text-[13px] font-medium leading-snug", locked ? "font-bold text-orange" : "text-muted-foreground")}>
                      {locked ? `After your first week · from ${fmtG(stakeRules.minStake)} G$` : planLine(t)}
                    </span>
                  </span>
                  <span className="shrink-0 text-[16px] font-bold">{fmtG(t.stake)} G$</span>
                </button>
              );
            })}
          </div>
        ) : tier ? (
          <div className={cn("rounded-2xl border bg-white px-4 py-3", tierLocked ? "border-orange" : "border-line")}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-[15px] font-bold">{tier.label}</span>
              <span className="text-[18px] font-bold">{fmtG(tier.stake)} G$</span>
            </div>
            <p className={cn("m-0 mt-1 text-[13px] font-medium leading-snug", tierLocked ? "font-bold text-orange" : "text-muted-foreground")}>
              {tierLocked ? `After your first week · from ${fmtG(stakeRules.minStake)} G$` : planLine(tier)}
            </p>
          </div>
        ) : null}

        {!tierLocked && howItWorks ? <p className="m-0 text-[14px] font-medium leading-snug text-muted-foreground">{howItWorks}</p> : null}

        {/* Photos are public unless you say so — decided before you play, changeable any time. */}
        {!tierLocked ? <PhotoPrivacySwitch /> : null}

        {!tierLocked && spotsFull ? (
          <p className="m-0 flex items-start gap-2 rounded-xl bg-green-soft px-3 py-2 text-[12px] font-bold leading-snug text-green-edge">
            <Coins className="mt-px h-4 w-4 shrink-0" />
            {smaller != null
              ? `Earns photo G$ in place of your ${fmtG(smaller)} G$ card — bigger stakes earn first`
              : `Your ${spots!.max} photo-reward spots are full · this card earns cashback when you finish`}
          </p>
        ) : null}

        {!tierLocked && vaultCovers ? (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-green-soft px-3 py-2.5 text-[13px]">
            <span className="flex min-w-0 items-center gap-2 font-bold text-green-edge">
              <RotateCcw className="h-4 w-4 shrink-0" />
              {payFromVault
                ? walletPart > 0
                  ? `${fmtG(vaultPart)} G$ from your rewards + ${fmtG(walletPart)} from wallet`
                  : vault.credit + 1e-9 >= (tier?.stake ?? 0)
                    ? `Paid from your ${fmtG(vault.credit)} G$ stake credit`
                    : `Paid from your Delulu rewards`
                : "Paying from your wallet"}
            </span>
            <button type="button" onClick={() => setUseWallet((v) => !v)} disabled={busy} className="shrink-0 text-[12px] font-extrabold underline">
              {payFromVault ? "Use wallet" : "Use rewards"}
            </button>
          </div>
        ) : null}

        {!tierLocked && !payFromVault ? (
          <div className="flex items-center justify-between text-[13px]">
            <span className="text-muted-foreground">Your balance</span>
            <span className={cn("inline-flex items-center gap-1 font-bold", short > 0 && "text-orange")}>
              <Coin size={16} /> {fmtG(balance)} G$
            </span>
          </div>
        ) : null}

        {error ? <p className="rounded-xl bg-orange-soft px-3 py-2 text-[13px] font-semibold text-orange">{error}</p> : null}

        {rulesLoading ? (
          <p className="m-0 rounded-xl bg-muted px-3 py-2.5 text-center text-[13px] font-semibold text-muted-foreground">Checking if you can join this card…</p>
        ) : tierLocked ? (
          <div className="flex flex-col gap-2">
            <p className="m-0 flex items-start gap-2 rounded-xl bg-orange-soft px-3 py-2.5 text-[13px] font-semibold leading-snug text-orange">
              <Lock className="mt-0.5 h-4 w-4 shrink-0" />
              {lockReason ?? `After your first week you need at least ${fmtG(stakeRules.minStake)} G$ to start a Bingo. This ${fmtG(tier?.stake ?? 0)} G$ card is for new players.`}
            </p>
            {firstOpen ? (
              <GameButton variant="yellow" full onClick={() => setTierKey(firstOpen.key)} disabled={busy}>
                Stake {fmtG(firstOpen.stake)} G$ instead
              </GameButton>
            ) : (
              <GameLink href="/explore" variant="ink" full onClick={() => onOpenChange(false)}>
                See Bingos from {fmtG(stakeRules.minStake)} G$
              </GameLink>
            )}
          </div>
        ) : short > 0 ? (
          <LowBalancePanel need={walletPart} have={balance} />
        ) : (
          <GameButton variant="yellow" full onClick={() => void join()} disabled={busy || !tier || !address}>
            {label}
          </GameButton>
        )}
      </div>
    </ResponsiveSheet>
  );
}
