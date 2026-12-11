"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Fuel, X } from "lucide-react";

const DISMISS_KEY = "gas-swap-banner-dismissed-v1";

/**
 * One slim line at the top of Home: low on gas? Swap G$ for CELO on Rewards
 * (opens Swap preset to G$ → CELO via ?swap=gas). Closing it hides it for good.
 */
export function GasSwapBanner() {
  // Hidden until we've read the dismissal, so it never flashes for someone who closed it.
  const [dismissed, setDismissed] = useState(true);
  useEffect(() => {
    try {
      setDismissed(localStorage.getItem(DISMISS_KEY) === "1");
    } catch {
      setDismissed(false);
    }
  }, []);
  if (dismissed) return null;

  const close = () => {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {
      /* hidden for this visit */
    }
  };

  return (
    <div className="mx-4 mt-3 flex items-center gap-2.5 rounded-2xl bg-ink py-1.5 pl-1.5 pr-1 text-white lg:mx-0 lg:mt-0">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-yellow text-ink" aria-hidden>
        <Fuel className="h-4 w-4" strokeWidth={2.4} />
      </span>
      <p className="m-0 min-w-0 flex-1 truncate text-[13px] font-bold">
        <span className="label-mono mr-1.5 text-[10px] text-yellow">Need gas?</span>
        Swap your G$ for CELO on Rewards
      </p>
      <Link
        href="/rewards?swap=gas"
        className="inline-flex h-8 shrink-0 items-center rounded-xl bg-yellow px-3 text-[12px] font-extrabold uppercase text-ink no-underline"
      >
        Swap
      </Link>
      <button type="button" onClick={close} aria-label="Hide" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-white/60 hover:text-white">
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
