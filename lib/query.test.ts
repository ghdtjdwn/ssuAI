import { expect, it } from "vitest";

import { ApiError } from "./api/types";
import { isRetryableQueryError } from "./query";

it.each([400, 401, 403, 404, 429])("does not retry HTTP %i", (status) => {
  expect(isRetryableQueryError(new ApiError("HTTP_ERROR", "", "", status))).toBe(false);
});

it("allows transient failures but never validation errors", () => {
  expect(isRetryableQueryError(new Error("offline"))).toBe(true);
  expect(isRetryableQueryError(new ApiError("UPSTREAM", "", "", 503))).toBe(true);
  expect(isRetryableQueryError(new ApiError("VALIDATION_FAILED", "", "", 0))).toBe(false);
});
