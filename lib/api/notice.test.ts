import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchPublicJson } from "./client";
import { getNotices } from "./notice";

vi.mock("./client", () => ({ fetchPublicJson: vi.fn() }));

describe("getNotices", () => {
  beforeEach(() => vi.mocked(fetchPublicJson).mockReset());

  it("sends the category and page, and no query string without params", async () => {
    await getNotices({ category: "학사", page: 2 });
    expect(fetchPublicJson).toHaveBeenLastCalledWith(`/api/notices?${new URLSearchParams({ category: "학사", page: "2" })}`);

    await getNotices();
    expect(fetchPublicJson).toHaveBeenLastCalledWith("/api/notices");
  });

  it("does not rely on URLSearchParams.size (missing before Safari 17)", async () => {
    const size = Object.getOwnPropertyDescriptor(URLSearchParams.prototype, "size");
    Object.defineProperty(URLSearchParams.prototype, "size", { get: () => undefined, configurable: true });
    try {
      await getNotices({ category: "학사" });
      expect(fetchPublicJson).toHaveBeenLastCalledWith(expect.stringContaining("?category="));
    } finally {
      if (size) Object.defineProperty(URLSearchParams.prototype, "size", size);
    }
  });
});
