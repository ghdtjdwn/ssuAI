import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchJson } from "./client";
import { getCurrentWait } from "./library";
import { ApiError } from "./types";

vi.mock("./client", () => ({ fetchJson: vi.fn(), fetchPublicJson: vi.fn() }));

describe("getCurrentWait", () => {
  beforeEach(() => vi.mocked(fetchJson).mockReset());

  it("returns null when the backend says there is no wait, by 404 or by null data", async () => {
    vi.mocked(fetchJson).mockRejectedValueOnce(new ApiError("NOT_FOUND", "not found", "", 404));
    await expect(getCurrentWait()).resolves.toBeNull();

    vi.mocked(fetchJson).mockResolvedValueOnce(null);
    await expect(getCurrentWait()).resolves.toBeNull();
  });

  it("still throws a lost library session", async () => {
    const lost = new ApiError("LIBRARY_SESSION_REQUIRED", "login", "", 401);
    vi.mocked(fetchJson).mockRejectedValueOnce(lost);

    await expect(getCurrentWait()).rejects.toBe(lost);
  });
});
