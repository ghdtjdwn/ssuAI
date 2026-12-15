import { expect, it } from "vitest";

import { ApiError } from "./api/types";
import { busyRetryDelayMs, isBusyQueryRetry, isRetryableQueryError } from "./query";

it.each([400, 401, 403, 404, 429])("does not retry HTTP %i", (status) => {
  expect(isRetryableQueryError(new ApiError("HTTP_ERROR", "", "", status))).toBe(false);
});

it("allows transient failures but never validation errors", () => {
  expect(isRetryableQueryError(new Error("offline"))).toBe(true);
  expect(isRetryableQueryError(new ApiError("UPSTREAM", "", "", 503))).toBe(true);
  expect(isRetryableQueryError(new ApiError("VALIDATION_FAILED", "", "", 0))).toBe(false);
});

it("asks again by itself only after a busy answer, and only three times", () => {
  const busy = new ApiError("UPSTREAM_RATE_LIMITED", "", "", 429);
  expect(isBusyQueryRetry(0, busy)).toBe(true);
  expect(isBusyQueryRetry(2, busy)).toBe(true);
  expect(isBusyQueryRetry(3, busy)).toBe(false);
  // u-SAINT failures and an expired session still wait for the "다시 시도" button or a new login.
  expect(isBusyQueryRetry(0, new ApiError("CONNECTOR_UNAVAILABLE", "", "", 503))).toBe(false);
  expect(isBusyQueryRetry(0, new ApiError("SAINT_SESSION_EXPIRED", "", "", 401))).toBe(false);
  expect(isBusyQueryRetry(0, new Error("offline"))).toBe(false);
});

it("waits longer before each further try", () => {
  expect(busyRetryDelayMs(0)).toBeGreaterThanOrEqual(4000);
  expect(busyRetryDelayMs(0)).toBeLessThan(7000);
  expect(busyRetryDelayMs(2)).toBeGreaterThanOrEqual(12000);
});
