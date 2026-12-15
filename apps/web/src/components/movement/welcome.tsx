"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ResponsiveSheet } from "@/components/ui/responsive-sheet";
import { Coin, Lulu } from "@/components/ds";
import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { MOVEMENT, movementDates, movementMinLabel, movementPhase } from "@/lib/movement/config";

const k = (n: number) => (n >= 1000 ? `${n / 1000}k` : String(n));

function onTheBoard(count: number, rank: number | null | undefined) {
  return count > 0 || rank != null;
}

/**
 * Login popup for G$ Movement. Stays until this wallet is on the board
 * (a kept day or a top-up this round). Closing it only hides it for this visit.
 */
export function MovementWelcome() {
  const { address, authenticated } = useAuth();
  const { data, isFetched, isPlaceholderData, isError } = useMovement(address);
  const [open, setOpen] = useState(false);
  const skipped = useRef(false);
  const live = movementPhase() === "live";
  // On the board = has points or a top-up this round (points-board.ts).
  const joined = !!data?.points?.me || onTheBoard(data?.me?.overall.count ?? 0, data?.me?.overall.rank);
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
  const capUsd = MOVEMENT.capUsd;

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => (next ? setOpen(true) : close())}
      title={MOVEMENT.name}
      hideTitleVisually
      sheetClassName="rounded-t-3xl pb-10"
      modalClassName="max-w-md"
    >
      <div className="relative flex flex-col gap-3 px-4 pb-1 pt-1">
        <div className="absolute -right-1 -top-1">
          <Lulu size={72} mood="kept" wave />
        </div>
        <p className="label-mono m-0 text-[11px] text-muted-foreground">{dates.range}</p>
        <p className="m-0 max-w-[78%] font-display text-[28px] font-extrabold uppercase leading-none">{MOVEMENT.name}</p>
        <p className="m-0 max-w-[90%] text-[13px] font-semibold leading-snug text-muted-foreground">
          You rank by a score out of 100, made of three parts: top ups {MOVEMENT.weights.topUps}%, points {MOVEMENT.weights.points}% and flame {MOVEMENT.weights.flame}%.
        </p>

        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          <li className="rounded-2xl border-2 border-line bg-white px-3 py-2.5">
            <p className="label-mono m-0 text-[10px] text-muted-foreground">01 · Top ups · {MOVEMENT.weights.topUps}%</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Top up a card you joined</p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-muted-foreground">
              The G$ you top up this round. Whoever tops up most gets the full {MOVEMENT.weights.topUps}. Top up {min} or more.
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
            <p className="label-mono m-0 text-[10px] text-muted-foreground">02 · Points · {MOVEMENT.weights.points}%</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Keep your days</p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-muted-foreground">
              Every day you keep earns points, and a bigger stake earns more. Most points gets the full {MOVEMENT.weights.points}.
            </p>
          </li>
          <li className="rounded-2xl border-2 border-line bg-white px-3 py-2.5">
            <p className="label-mono m-0 text-[10px] text-muted-foreground">03 · Flame · {MOVEMENT.weights.flame}%</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Post every day since Monday</p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-muted-foreground">
              Days in a row this round. Miss none and you get the full {MOVEMENT.weights.flame}. Miss one and it starts again.
            </p>
          </li>
          <li className="rounded-2xl border-2 border-ink bg-ink px-3 py-2.5 text-white">
            <p className="label-mono m-0 text-[10px] text-yellow">04 · The prizes</p>
            <p className="m-0 mt-0.5 text-[14px] font-extrabold leading-snug">Paid when {MOVEMENT.name} ends</p>
            <p className="m-0 mt-0.5 text-[12px] font-semibold leading-snug text-white/80">
              Paid by hand from your score. Nobody is paid more than ${capUsd}.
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
