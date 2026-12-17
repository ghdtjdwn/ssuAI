import { afterEach, describe, expect, it, vi } from "vitest";

import { exchangeAuthCode, saintSsoInitUrl } from "./auth";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("exchangeAuthCode", () => {
  it("POSTs the one-time code to /api/auth/exchange with credentials included", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: { accessToken: "access.jwt", accessTtlSeconds: 900 },
        error: null,
        traceId: "trace-1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(exchangeAuthCode("one-time-code")).resolves.toEqual({
      accessToken: "access.jwt",
      accessTtlSeconds: 900,
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("/api/auth/exchange");
    expect(init.method).toBe("POST");
    expect(init.credentials).toBe("include");
    expect(JSON.parse(init.body as string)).toEqual({ code: "one-time-code" });
    const headers = init.headers as Headers;
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("propagates the ApiError on an invalid/expired/reused code (401)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            data: null,
            error: { code: "UNAUTHORIZED", message: "invalid or expired code" },
            traceId: "trace-2",
          },
          { status: 401 },
        ),
      ),
    );

    await expect(exchangeAuthCode("bad-code")).rejects.toMatchObject({
      code: "UNAUTHORIZED",
      httpStatus: 401,
    });
  });
});

describe("saintSsoInitUrl", () => {
  it("keeps a nonce in a cookie, sends only its SHA-256, and the exchange presents the nonce once", async () => {
    // The cookie is scoped to the page that redeems it.
    window.history.pushState({}, "", "/auth/return");
    const url = await saintSsoInitUrl();
    const nonce = document.cookie.match(/ssuai_login_nonce=([^;]+)/)![1];
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(nonce));

    expect(nonce).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(url).toBe(
      "/api/auth/saint/sso-init?state=" + Buffer.from(digest).toString("base64url"),
    );

    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({ data: { accessToken: "a", accessTtlSeconds: 900 }, error: null, traceId: "t" }),
    );
    vi.stubGlobal("fetch", fetchMock);
    await exchangeAuthCode("one-time-code");

    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ code: "one-time-code", nonce });
    expect(document.cookie).not.toContain("ssuai_login_nonce");
  });
});
