"use client";

import { useQuery } from "@tanstack/react-query";

import { getTodayMeal } from "@/lib/api/meal";
import * as utils from "@/lib/utils";

export function useTodayMeal() {
  return useQuery({
    queryKey: ["meal", "today"],
    queryFn: getTodayMeal,
    // Stale from the midnight after the fetch: a tab hidden at midnight skips the interval
    // refetch, so returning to it must load the new day's menu.
    staleTime: (query) =>
      utils.millisecondsUntilNextSeoulMidnight(new Date(query.state.dataUpdatedAt)),
    refetchOnWindowFocus: true,
    // Up to 2 minutes of random spread so open tabs do not all refetch at 00:00:00.
    refetchInterval: () => utils.millisecondsUntilNextSeoulMidnight() + Math.random() * 120_000,
  });
}
