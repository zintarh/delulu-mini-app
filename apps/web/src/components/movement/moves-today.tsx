"use client";

import { useAuth } from "@/hooks/use-auth";
import { useMovement } from "@/hooks/use-movement";
import { MOVEMENT, movementPhase } from "@/lib/movement/config";
import { cn } from "@/lib/utils";

/** "3 of 5 moves today", with a dot for each. Only while G$ Movement is live and they're signed in. */
export function MovesToday({ className }: { className?: string }) {
  const { address } = useAuth();
  const live = movementPhase() === "live";
  const { data, isPlaceholderData, isFetching } = useMovement(live ? address : null);
  if (!live || !address || !data || isPlaceholderData) return null;
  const goal = MOVEMENT.movesPerDay;
  const n = data.movesToday ?? 0;
  const done = n >= goal;
  return (
    <span className={cn("flex items-center gap-2 text-[13px] font-extrabold text-ink transition-opacity", isFetching && "opacity-60", className)}>
      <span className="flex gap-1" aria-hidden>
        {Array.from({ length: goal }, (_, i) => (
          <span key={i} className={cn("h-3 w-3 rounded-full border-2 border-ink", i < n ? (done ? "bg-green" : "bg-yellow") : "bg-white")} />
        ))}
      </span>
      {done ? `${n} moves today 🎉` : `${n} of ${goal} moves today`}
    </span>
  );
}
