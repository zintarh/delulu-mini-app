"use client";

import Link from "next/link";
import { ArrowLeftRight, Bell, Gift, Settings } from "lucide-react";
import { NavbarProfileMenu } from "@/components/navbar-profile-menu";
import { Wordmark } from "@/components/wordmark";
import { Flame, HudPill } from "@/components/ds";
import { BuyGdButton } from "@/components/wallet/buy-gd-sheet";
import { useAuth } from "@/hooks/use-auth";
import { useUserStreak } from "@/hooks/useUserStreak";
import { useUserTotalPoints } from "@/hooks/graph/useUserPoints";
import { useNotificationsPanel } from "@/contexts/right-panel-context";
import { useNotificationCount } from "@/contexts/notification-count-context";
import { getLevel } from "@/lib/levels";
import { useTokenBalance } from "@/hooks/use-token-balance";
import { GOODDOLLAR_ADDRESSES } from "@/lib/constant";
import { formatGAmount } from "@/lib/utils";
import { usePendingReward } from "@/hooks/use-reward-vault";

interface NavbarProps {
  onLogoutClick?: () => void;
}

/**
 * Mobile top HUD (redesign): avatar + level badge, streak, Rewards (gift +
 * G$ balance, dotted when a reward is waiting), alerts. Rewards lives here
 * rather than in the bottom nav; Leaderboard took its slot there.
 * Guests see the wordmark and the account menu (sign in).
 */
export function Navbar({ onLogoutClick }: NavbarProps) {
  const { authenticated, address } = useAuth();
  const { currentStreak } = useUserStreak(authenticated ? address : undefined);
  const { points } = useUserTotalPoints(authenticated ? address : undefined);
  const { toggle: toggleNotifications } = useNotificationsPanel();
  const { unreadCount } = useNotificationCount();
  const { level } = getLevel(points ?? 0);
  const { formatted: gBalance } = useTokenBalance(GOODDOLLAR_ADDRESSES.mainnet);
  const gNum = Number(gBalance ?? 0);
  const hasG = Number.isFinite(gNum) && gNum > 0;
  const { pending } = usePendingReward(
    authenticated ? (address as `0x${string}` | undefined) : undefined,
    GOODDOLLAR_ADDRESSES.mainnet,
  );
  const rewardWaiting = pending > 0n;

  return (
    // Wide screens: the sidebar (profile, notifications) and the right-hand column (streak, G$)
    // already show everything here, so the bar is hidden there.
    <header className="app-topbar fixed inset-x-0 top-0 z-50 w-full bg-paper lg:absolute xl:hidden">
      <nav className="mx-auto flex min-h-[66px] max-w-3xl items-center gap-2 px-5 pb-2 pt-[max(1rem,env(safe-area-inset-top,0px))] xl:max-w-3xl">
        {authenticated ? (
          <div className="relative shrink-0">
            <NavbarProfileMenu onLogoutClick={onLogoutClick} size="default" hideChevron align="left" />
            <span
              className="pointer-events-none absolute -bottom-1 -right-1.5 flex h-[22px] min-w-[22px] items-center justify-center rounded-[7px] border-2 border-white bg-blue px-1 text-[11px] font-extrabold text-white"
              aria-label={`Level ${level}`}
            >
              {level}
            </span>
          </div>
        ) : (
          // The sidebar already shows the logo on large screens: only phones and tablets show it here.
          <Link href="/" aria-label="Delulu" className="app-wordmark shrink-0 rounded outline-none focus-visible:ring-2 focus-visible:ring-ring lg:hidden">
            <Wordmark size={22} />
          </Link>
        )}

        <div className="flex-1" />

        {authenticated ? (
          <>
            {/* Streak and G$ move to the right-hand column on wide screens. */}
            <Link href="/streaks" aria-label={`${currentStreak} day streak`} className="xl:hidden">
              <HudPill>
                <Flame size={20} />
                {currentStreak}
              </HudPill>
            </Link>
            {hasG ? (
              <Link
                href="/rewards"
                className="xl:hidden"
                aria-label={`Rewards, ${formatGAmount(gNum)} G$${rewardWaiting ? ", reward waiting" : ""}`}
              >
                <HudPill>
                  <Gift className="h-5 w-5" strokeWidth={2.2} />
                  {formatGAmount(gNum)}
                  {rewardWaiting ? (
                    <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2 border-paper bg-green" aria-hidden />
                  ) : null}
                </HudPill>
              </Link>
            ) : (
              <BuyGdButton className="xl:hidden border-0 bg-transparent p-0" aria-label="Swap">
                <HudPill className="border-ink bg-ink text-white">
                  <ArrowLeftRight className="h-4 w-4" strokeWidth={2.2} />
                  Swap
                </HudPill>
              </BuyGdButton>
            )}
            <button type="button" onClick={toggleNotifications} aria-label="Notifications">
              <HudPill className="px-[9px]">
                <Bell className="h-5 w-5" strokeWidth={2} />
                {unreadCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full border-2 border-paper bg-orange px-1 text-[10px] font-extrabold text-white">
                    {unreadCount > 99 ? "99+" : unreadCount}
                  </span>
                )}
              </HudPill>
            </button>
            <Link href="/settings" aria-label="Settings">
              <HudPill className="px-[9px]">
                <Settings className="h-5 w-5" strokeWidth={2} />
              </HudPill>
            </Link>
          </>
        ) : (
          <NavbarProfileMenu onLogoutClick={onLogoutClick} size="compact" />
        )}
      </nav>
    </header>
  );
}

