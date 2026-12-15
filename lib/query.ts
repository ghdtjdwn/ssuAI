import { ApiError } from "@/lib/api/types";

export function isRetryableQueryError(error: unknown) {
  if (!(error instanceof ApiError)) return true;
  return error.code !== "VALIDATION_FAILED" && !(error.httpStatus >= 400 && error.httpStatus < 500);
}

export const THIRTY_SECONDS_MS = 30 * 1000;
export const FIVE_MINUTES_MS = 5 * 60 * 1000;
export const ONE_HOUR_MS = 60 * 60 * 1000;

const BUSY_RETRIES = 3;

// 429: the backend refused the request because it is busy, before it asked the school system.
export function isBusyQueryRetry(failureCount: number, error: unknown) {
  return failureCount < BUSY_RETRIES && error instanceof ApiError && error.httpStatus === 429;
}

// About 5, 10 and 15 seconds, spread so students refused together do not all return together.
export function busyRetryDelayMs(attemptIndex: number) {
  return 4000 * (attemptIndex + 1) + Math.random() * 3000;
}

// Failed requests (e.g. u-SAINT 5xx) must not be re-fired by retries or by every
// remount of a card; the user retries with the "다시 시도" button instead.
// A busy answer (429) is the exception: asking again later costs the school system nothing,
// and during a rush the card would otherwise show an error for a wait of a few seconds.
export const NO_AUTO_RETRY_QUERY_OPTIONS = {
  retry: isBusyQueryRetry,
  retryDelay: busyRetryDelayMs,
  refetchOnMount: (query: { state: { status: string } }) => query.state.status !== "error",
} as const;
