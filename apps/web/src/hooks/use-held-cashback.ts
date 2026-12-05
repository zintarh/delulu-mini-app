"use client";

import { useQuery } from "@tanstack/react-query";
import type { HeldCashbackDto } from "@/app/api/rewards/held/route";

/** Today's proof cashback waiting for a move (GET /api/rewards/held). */
export function useHeldCashback(address: `0x${string}` | undefined) {
  return useQuery<HeldCashbackDto>({
    queryKey: ["held-cashback", address?.toLowerCase()],
    enabled: !!address,
    staleTime: 15_000,
    refetchInterval: (q) => ((q.state.data?.total ?? 0) > 0 ? 20_000 : false),
    queryFn: async () => {
      const res = await fetch(`/api/rewards/held?address=${encodeURIComponent(address!)}`, { credentials: "include" });
      if (!res.ok) return { total: 0, cards: [] };
      return (await res.json()) as HeldCashbackDto;
    },
  });
}
