import { ApiError } from "@/lib/api/types";

export function isRetryableQueryError(error: unknown) {
  if (!(error instanceof ApiError)) return true;
  return error.code !== "VALIDATION_FAILED" && !(error.httpStatus >= 400 && error.httpStatus < 500);
}

export const THIRTY_SECONDS_MS = 30 * 1000;
export const FIVE_MINUTES_MS = 5 * 60 * 1000;
export const ONE_HOUR_MS = 60 * 60 * 1000;

// Failed requests (e.g. u-SAINT 5xx) must not be re-fired by retries or by every
// remount of a card; the user retries with the "다시 시도" button instead.
export const NO_AUTO_RETRY_QUERY_OPTIONS = {
  retry: false,
  refetchOnMount: (query: { state: { status: string } }) => query.state.status !== "error",
} as const;
