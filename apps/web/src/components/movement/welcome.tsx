"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Coin, Lulu } from "@/components/ds";
import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { MOVEMENT, movementDates, movementMinLabel, movementPhase } from "@/lib/movement/config";
import { ACTIVE_POT } from "@/lib/pool/tickets";

const k = (n: number) => (n >= 1000 ? `${n / 1000}k` : String(n));

function onTheBoard(count: number, rank: number | null | undefined) {
  return count > 0 || rank != null;
}

/**
 * Login popup for G$ Movement Week. Stays until this wallet has a ranking
 * top-up or cheer (they're on the board). Closing it only hides it for this visit.
 */
export function MovementWelcome() {
  const { address, authenticated } = useAuth();
  const { data, isFetched, isPlaceholderData, isError } = useMovement(address);
  const [open, setOpen] = useState(false);
  const skipped = useRef(false);
  const live = movementPhase() === "live";
  const joined = onTheBoard(data?.me?.overall.count ?? 0, data?.me?.overall.rank);
  const ready = live && authenticated && !!address && isFetched && !isPlaceholderData && !isError;
  const offer = ready && !joined;

  useEffect(() => {
    skipped.current = false;
  }, [address]);

  useEffect(() => {
    if (!offer) {
      setOpen(false);
      return;
    }
    if (skipped.current) return;
    setOpen(true);
  }, [offer]);

  const close = () => {
    skipped.current = true;
    setOpen(false);
  };

  if (!live || !authenticated) return null;

  const dates = movementDates();
  const min = movementMinLabel();
  const potG = ACTIVE_POT.weeklyG.toLocaleString("en-US");
  const capUsd = MOVEMENT.capUsd;

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      title="G$ Movement Week"
      hideTitleVisually
      sheetClassName="rounded-t-3xl pb-10"
      modalClassName="max-w-md"
    >
      <div className="relative flex flex-col gap-3 px-4 pb-1 pt-1">
        <div className="absolute -right-1 -top-1">
          <Lulu size={72} mood="kept" wave />
        </div>
        <p className="label-mono m-0 text-[11px] text-muted-foreground">{dates.range}</p>
        <p className="m-0 max-w-[78%] font-display text-[28px] font-extrabold uppercase leading-none">G$ Movement Week</p>
        <p className="m-0 max-w-[90%] text-[13px] font-semibold leading-snug text-muted-foreground">
          Rank by the G$ you top up and cheer — a {min} counts, and it adds up. Come back every day so your streak stays on. Then you can share in this week&apos;s {potG} G$ pot (≈ ${ACTIVE_POT.weeklyUsd}).
        </p>

        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          <li className="rounded-2xl border-2 border-line bg-white px-3 py-2.5">
            <p className="label-mono m-0 text-[10px] text-muted-foreground">01 · Support</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Top up a card you joined</p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-muted-foreground">
              A {min}. First {MOVEMENT.dailyBoostCap} today on each card rank you on Daily Boosts.
            </p>
            <p className="m-0 mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] font-extrabold">
              {[MOVEMENT.minG, 1_000, 2_500].map((n) => (
                <span key={n} className="inline-flex items-center gap-0.5 rounded-full bg-yellow-soft px-2 py-0.5">
                  <Coin size={12} /> {k(n)}
                </span>
              ))}
            </p>
          </li>
          <li className="rounded-2xl border-2 border-line bg-white px-3 py-2.5">
            <p className="label-mono m-0 text-[10px] text-muted-foreground">02 · Cheer</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Cheer someone else&apos;s card</p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-muted-foreground">
              A {min} ranks you on Cheers. You can cheer as many cards as you want. They get the G$.
            </p>
            <p className="m-0 mt-1.5 flex flex-wrap items-center gap-1.5 text-[12px] font-extrabold">
              {[MOVEMENT.minG, 1_000].map((n) => (
                <span key={n} className="inline-flex items-center gap-0.5 rounded-full bg-yellow-soft px-2 py-0.5">
                  <Coin size={12} /> {k(n)}
                </span>
              ))}
            </p>
          </li>
          <li className="rounded-2xl border-2 border-ink bg-ink px-3 py-2.5 text-white">
            <p className="label-mono m-0 text-[10px] text-yellow">03 · The {potG} G$ pot</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">This week&apos;s {potG} G$ · ≈ ${ACTIVE_POT.weeklyUsd}</p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-white/80">
              Paid by hand from how you rank — more G$ ranks higher. Nobody is paid more than ${capUsd}.
            </p>
          </li>
        </ol>

        <Link
          href="/home#top-up"
          onClick={close}
          className="press-edge flex h-12 items-center justify-center rounded-2xl bg-ink text-[14px] font-extrabold uppercase text-white no-underline shadow-[0_3px_0_#000]"
        >
          Top up
        </Link>
        <Link
          href="/explore"
          onClick={close}
          className="press-edge flex h-12 items-center justify-center rounded-2xl bg-yellow text-[14px] font-extrabold uppercase text-ink no-underline shadow-edge-yellow"
        >
          Cheer someone
        </Link>
        <button type="button" onClick={close} className="h-10 text-[13px] font-bold text-muted-foreground">
          Not now
        </button>
      </div>
    </ResponsiveSheet>
  );
}
