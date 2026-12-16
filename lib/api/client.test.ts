import { afterEach, describe, expect, it, vi } from "vitest";

async function importClient(baseUrl: string | null = "http://localhost:8080") {
  vi.resetModules();

  if (baseUrl === null) {
    delete process.env.NEXT_PUBLIC_SSUAI_API_BASE;
  } else {
    process.env.NEXT_PUBLIC_SSUAI_API_BASE = baseUrl;
  }
  delete process.env.NEXT_PUBLIC_BACKEND_ORIGIN;

  return import("./client");
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
  delete process.env.NEXT_PUBLIC_BACKEND_ORIGIN;
  delete process.env.NEXT_PUBLIC_SSUAI_API_BASE;
});

describe("fetchJson", () => {
  it("returns data from a 200 response with a valid envelope", async () => {
    const { fetchJson } = await importClient();
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: { ok: true },
        error: null,
        traceId: "trace-1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchJson<{ ok: boolean }>("/api/meals/today")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/meals/today",
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );
    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Accept")).toBe("application/json");
    expect(headers.has("Content-Type")).toBe(false);
  });

  it("sets Content-Type only when a request body is present", async () => {
    const { fetchJson } = await importClient();
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: { ok: true },
        error: null,
        traceId: "trace-1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await fetchJson<{ ok: boolean }>("/api/meals/today", {
      method: "POST",
      body: JSON.stringify({ ok: true }),
    });

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Headers;
    expect(headers.get("Accept")).toBe("application/json");
    expect(headers.get("Content-Type")).toBe("application/json");
  });

  it("throws ApiError when a 200 envelope contains an error", async () => {
    const { fetchJson } = await importClient();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json({
          data: null,
          error: { code: "CONNECTOR_UNAVAILABLE", message: "Unavailable" },
          traceId: "trace-2",
        }),
      ),
    );

    await expect(fetchJson("/api/meals/today")).rejects.toMatchObject({
      code: "CONNECTOR_UNAVAILABLE",
      message: "Unavailable",
      traceId: "trace-2",
      httpStatus: 200,
    });
  });

  it("throws ApiError from the envelope on a 5xx response", async () => {
    const { fetchJson } = await importClient();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        Response.json(
          {
            data: null,
            error: { code: "CONNECTOR_TIMEOUT", message: "Timed out" },
            traceId: "trace-3",
          },
          { status: 504 },
        ),
      ),
    );

    await expect(fetchJson("/api/meals/today")).rejects.toMatchObject({
      code: "CONNECTOR_TIMEOUT",
      message: "Timed out",
      traceId: "trace-3",
      httpStatus: 504,
    });
  });

  it("throws HTTP status ApiError when a failed response is not a JSON envelope", async () => {
    const { fetchJson } = await importClient();
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response("Server exploded", { status: 500, statusText: "Server Error" })),
    );

    await expect(fetchJson("/api/meals/today")).rejects.toMatchObject({
      code: "HTTP_500",
      message: "Server Error",
      traceId: "",
      httpStatus: 500,
    });
  });

  it("propagates network failures as the original error (non-ApiError)", async () => {
    const { fetchJson } = await importClient();
    const networkError = new TypeError("Failed to fetch");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(networkError));

    await expect(fetchJson("/api/meals/today")).rejects.toBe(networkError);
  });

  it("gives up on a hung read after 20 s with an error the UI shows as a network failure", async () => {
    const { fetchJson } = await importClient();
    const { getErrorStateDetails } = await import("@/components/shared/error-state.utils");
    const timer = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(timer.signal);
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      ),
    );

    const request = fetchJson("/api/saint/grades").catch((error: unknown) => error);
    expect(timeout).toHaveBeenCalledWith(90_000);
    timeout.mockRestore();
    timer.abort(new DOMException("signal timed out", "TimeoutError"));
    const error = await request;

    expect(error).toBeInstanceOf(TypeError);
    expect(getErrorStateDetails(error)?.code).toBe("NETWORK_ERROR");
  });

  it("leaves writes and caller-owned signals without the read timeout", async () => {
    const { fetchJson } = await importClient();
    const fetchMock = vi.fn(async () => Response.json({ data: null, error: null, traceId: "trace-1" }));
    vi.stubGlobal("fetch", fetchMock);
    const callerSignal = new AbortController().signal;

    await fetchJson("/api/library/reservations/confirm", { method: "POST" });
    await fetchJson("/api/auth/refresh", { method: "post" });
    await fetchJson("/api/meals/today", { signal: callerSignal });

    const signals = (fetchMock.mock.calls as unknown as Array<[string, RequestInit]>).map(
      ([, init]) => init.signal,
    );
    expect(signals).toEqual([undefined, undefined, callerSignal]);
  });

  it("uses same-origin /api when NEXT_PUBLIC_SSUAI_API_BASE is missing in the browser", async () => {
    const { fetchJson } = await importClient(null);
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: { ok: true },
        error: null,
        traceId: "trace-1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchJson<{ ok: boolean }>("/api/meals/today")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/meals/today",
      expect.objectContaining({
        headers: expect.any(Headers),
      }),
    );
  });

  it("uses NEXT_PUBLIC_BACKEND_ORIGIN for explicit public-origin calls", async () => {
    const { fetchPublicJson } = await importClient(null);
    process.env.NEXT_PUBLIC_BACKEND_ORIGIN = "https://backend.example.com/";
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: { ok: true },
        error: null,
        traceId: "trace-1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicJson<{ ok: boolean }>("/api/meals/today")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://backend.example.com/api/meals/today",
      expect.objectContaining({
        credentials: "omit",
        headers: expect.any(Headers),
      }),
    );
  });

  it("uses NEXT_PUBLIC_SSUAI_API_BASE as the legacy public backend origin fallback", async () => {
    const { fetchPublicJson } = await importClient("https://legacy-backend.example.com/");
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: { ok: true },
        error: null,
        traceId: "trace-1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicJson<{ ok: boolean }>("/api/meals/today")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://legacy-backend.example.com/api/meals/today",
      expect.objectContaining({
        credentials: "omit",
        headers: expect.any(Headers),
      }),
    );
  });

  it("falls back to same-origin public calls when no backend origin env is set", async () => {
    const { fetchPublicJson } = await importClient(null);
    const fetchMock = vi.fn().mockResolvedValue(
      Response.json({
        data: { ok: true },
        error: null,
        traceId: "trace-1",
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(fetchPublicJson<{ ok: boolean }>("/api/meals/today")).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/meals/today",
      expect.objectContaining({
        credentials: "omit",
        headers: expect.any(Headers),
      }),
    );
  });
});
