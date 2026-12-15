"use client";

import { useQuery } from "@tanstack/react-query";

import { getTodayMeal } from "@/lib/api/meal";
import * as utils from "@/lib/utils";

export function useTodayMeal() {
  return useQuery({
    queryKey: ["meal", "today"],
    queryFn: getTodayMeal,
    staleTime: utils.millisecondsUntilNextSeoulMidnight(),
    // Up to 2 minutes of random spread so open tabs do not all refetch at 00:00:00.
    refetchInterval: () => utils.millisecondsUntilNextSeoulMidnight() + Math.random() * 120_000,
  });
}
