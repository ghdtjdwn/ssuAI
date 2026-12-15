"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import {
  cancelWait,
  confirmReservation,
  getCurrentWait,
  registerWait,
  type LibraryWaitRequest,
} from "@/lib/api/library";
import { ApiError } from "@/lib/api/types";
import { isRetryableQueryError } from "@/lib/query";

const TERMINAL_WAIT_STATUSES = new Set([
  "SUCCEEDED",
  "FAILED_RACE",
  "FAILED_AUTH",
  "FAILED_UPSTREAM",
  "CANCELLED",
  "EXPIRED",
]);

export function isLibraryAuthError(error: unknown): boolean {
  return (
    error instanceof ApiError &&
    (error.httpStatus === 404 ||
      error.httpStatus === 401 ||
      error.code === "LIBRARY_SESSION_REQUIRED")
  );
}

export function useConfirmReservation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => confirmReservation(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["library", "seats"] });
      void queryClient.invalidateQueries({ queryKey: ["library", "wait"] });
    },
  });
}

export function useCurrentWait() {
  return useQuery({
    queryKey: ["library", "wait"],
    queryFn: () => getCurrentWait(),
    staleTime: 10_000,
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      if (status && TERMINAL_WAIT_STATUSES.has(status)) return false;
      // No wait yet: registering one invalidates this query, so only a slow poll is needed
      // to notice a wait created elsewhere (the chatbot).
      return status ? 5_000 : 30_000;
    },
    refetchIntervalInBackground: false,
    retry: (failureCount, error) => {
      if (isLibraryAuthError(error)) return false;
      return failureCount < 2 && isRetryableQueryError(error);
    },
  });
}

export function useRegisterWait() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (req: LibraryWaitRequest) => registerWait(req),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["library", "wait"] });
    },
  });
}

export function useCancelWait() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => cancelWait(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["library", "wait"] });
    },
  });
}
