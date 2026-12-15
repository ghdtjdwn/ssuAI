"use client";

import { useQuery } from "@tanstack/react-query";

import { getLmsAssignments } from "@/lib/api/lms";
import { FIVE_MINUTES_MS, NO_AUTO_RETRY_QUERY_OPTIONS } from "@/lib/query";

export function useLmsAssignments(accessToken: string | null) {
  return useQuery({
    ...NO_AUTO_RETRY_QUERY_OPTIONS,
    queryKey: ["lms", "assignments"],
    queryFn: () => getLmsAssignments(accessToken!),
    enabled: !!accessToken,
    staleTime: FIVE_MINUTES_MS,
  });
}
