"use client";

import { useEffect } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import type { CampaignExploreCardData } from "@/components/community/campaign-explore-card";

export type ExploreCampaignsSort = "participants" | "recent";

export type ExploreCampaignsFilters = {
  durationDays?: 7 | 14 | 30 | 60;
  endingSoon?: boolean;
  ended?: boolean;
};

export const exploreCampaignKeys = {
  active: (
    address?: string,
    sort: ExploreCampaignsSort = "participants",
    filters?: ExploreCampaignsFilters,
    limit = 20,
  ) =>
    [
      "explore",
      "campaigns",
      "active",
      address ?? "",
      sort,
      limit,
      filters?.durationDays ?? null,
      filters?.endingSoon ?? false,
      filters?.ended ?? false,
    ] as const,
  all: ["explore", "campaigns"] as const,
};

async function fetchActivePage(
  address?: string,
  sort: ExploreCampaignsSort = "participants",
  filters?: ExploreCampaignsFilters,
  cursor?: string,
  limit = 20,
): Promise<{ campaigns: CampaignExploreCardData[]; nextCursor: string | null }> {
  const params = new URLSearchParams({ limit: String(limit), sort });
  if (cursor) params.set("cursor", cursor);
  if (address) params.set("address", address);
  if (filters?.durationDays) params.set("durationDays", String(filters.durationDays));
  if (filters?.endingSoon) params.set("endingSoon", "true");
  if (filters?.ended) params.set("status", "ended");

  const res = await fetch(`/api/community/campaigns/active?${params}`);
  if (!res.ok) throw new Error("Failed to load missions");
  return res.json();
}

export function useExploreCampaigns(
  address?: string,
  sort: ExploreCampaignsSort = "participants",
  filters?: ExploreCampaignsFilters,
  enabled = true,
  limit = 20,
) {
  const queryClient = useQueryClient();

  useEffect(() => {
    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: exploreCampaignKeys.all });
    };
    window.addEventListener("delulu:campaign-deleted", invalidate);
    window.addEventListener("delulu:campaign-created", invalidate);
    return () => {
      window.removeEventListener("delulu:campaign-deleted", invalidate);
      window.removeEventListener("delulu:campaign-created", invalidate);
    };
  }, [queryClient]);

  return useInfiniteQuery({
    queryKey: exploreCampaignKeys.active(address, sort, filters, limit),
    queryFn: ({ pageParam }) =>
      fetchActivePage(address, sort, filters, pageParam as string | undefined, limit),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled,
    staleTime: 60 * 1000,
    refetchOnMount: true,
  });
}
