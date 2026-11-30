"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";

/** Quiet link beside the greeting. The full explanation lives on How to earn. */
export function HowToEarnLink({ className }: { className?: string }) {
  return (
    <Link href="/how-to-earn" className={cn("mt-2 shrink-0 text-[13px] font-bold text-muted-foreground no-underline hover:text-ink", className)}>
      How to earn
    </Link>
  );
}
