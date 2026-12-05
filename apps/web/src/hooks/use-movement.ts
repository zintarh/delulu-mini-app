"use client";

import { useQuery } from "@tanstack/react-query";
import type { MovementView } from "@/lib/movement/report";
import { emptyMovementView } from "@/lib/movement/report";

export function useMovement(wallet: string | null | undefined) {
  return useQuery({
    queryKey: ["movement", wallet?.toLowerCase() ?? null],
    queryFn: async (): Promise<MovementView> => {
      const q = wallet ? `?wallet=${wallet}` : "";
      const res = await fetch(`/api/movement${q}`, { cache: "no-store" });
      const json = (await res.json()) as MovementView & { error?: string };
      if (!res.ok) throw new Error(json.error || "The board could not be loaded.");
      return json;
    },
    staleTime: 60_000,
    placeholderData: emptyMovementView(wallet ?? null),
  });
}
