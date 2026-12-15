import { afterEach, describe, expect, it, vi } from "vitest";

import {
  AGENT_MAX_REQUEST_BYTES,
  deriveServerPrincipal,
  proxyToAgent,
  stripAndInjectPrincipal,
  validateAgentPayload,
  visitorGeo,
} from "./agentProxy";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("stripAndInjectPrincipal", () => {
  it("strips a client-sent principal when no server principal is available", () => {
    const raw = JSON.stringify({ message: "hi", thread_id: "t1", principal: "student:12345" });

    const result = JSON.parse(stripAndInjectPrincipal(raw, null)) as Record<string, unknown>;

    expect(result.principal).toBeUndefined();
    expect(result.message).toBe("hi");
    expect(result.thread_id).toBe("t1");
  });

  it("injects the server-derived principal, discarding any client-sent value", () => {
    const raw = JSON.stringify({ message: "hi", principal: "student:client-supplied" });

    const result = JSON.parse(stripAndInjectPrincipal(raw, "student:server-verified")) as Record<string, unknown>;

    expect(result.principal).toBe("student:server-verified");
  });

  it("forwards without a principal field when neither client nor server supplies one", () => {
    const raw = JSON.stringify({ message: "hi", thread_id: "t1", mcp_session_id: "s1" });

    const result = JSON.parse(stripAndInjectPrincipal(raw, null)) as Record<string, unknown>;

    expect("principal" in result).toBe(false);
    expect(result).toEqual({ message: "hi", thread_id: "t1", mcp_session_id: "s1" });
  });

  it("injects a server principal even when the client sent none at all", () => {
    const raw = JSON.stringify({ message: "hi" });

    const result = JSON.parse(stripAndInjectPrincipal(raw, "student:server-verified")) as Record<string, unknown>;

    expect(result.principal).toBe("student:server-verified");
  });

  it("returns malformed JSON bodies unchanged (ssuAgent rejects them itself)", () => {
    const raw = "not json";

    expect(stripAndInjectPrincipal(raw, "student:server-verified")).toBe(raw);
  });

  it("returns non-object JSON bodies (arrays, primitives) unchanged", () => {
    expect(stripAndInjectPrincipal("[1,2,3]", "student:x")).toBe("[1,2,3]");
    expect(stripAndInjectPrincipal("42", "student:x")).toBe("42");
  });
});

describe("deriveServerPrincipal", () => {
  it("returns null when the browser did not send an access token", async () => {
    const request = new Request("https://ssuai.example/api/agent/stream", { method: "POST" });

    await expect(deriveServerPrincipal(request)).resolves.toBeNull();
  });

  it("uses only the subject verified by ssuMCP", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: { studentId: "20201234" },
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { Authorization: "Bearer access-jwt" },
    });

    await expect(deriveServerPrincipal(request)).resolves.toBe("20201234");
    expect(fetchMock).toHaveBeenCalledWith(
      "http://localhost:8080/api/auth/me",
      expect.objectContaining({
        headers: { Authorization: "Bearer access-jwt", Accept: "application/json" },
        signal: expect.any(AbortSignal),
      }),
    );
  });

  it("fails closed when an access token is rejected", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 401 })));
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { Authorization: "Bearer expired-jwt" },
    });

    await expect(deriveServerPrincipal(request)).rejects.toMatchObject({ status: 401 });
  });

  it("fails closed when the verifier is unavailable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("network down")));
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { Authorization: "Bearer access-jwt" },
    });

    await expect(deriveServerPrincipal(request)).rejects.toMatchObject({ status: 503 });
  });
});

describe("proxyToAgent", () => {
  function stubFetchOnce(status = 200) {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response("data: {}\n\n", {
        status,
        headers: { "Content-Type": "text/event-stream" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("strips a client-sent principal before forwarding to ssuAgent", async () => {
    const fetchMock = stubFetchOnce();
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      body: JSON.stringify({ message: "hi", thread_id: "t1", principal: "student:client-supplied" }),
    });

    await proxyToAgent("/agent/stream", request);

    const forwardedBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as Record<string, unknown>;
    expect(forwardedBody.principal).toBeUndefined();
    expect(forwardedBody.message).toBe("hi");
  });

  it("injects only a principal verified by ssuMCP and never forwards the bearer token", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { studentId: "20201234" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response("data: {}\n\n", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { Authorization: "Bearer access-jwt" },
      body: JSON.stringify({ message: "hi", principal: "client-asserted" }),
    });

    await proxyToAgent("/agent/stream", request);

    const [, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toMatchObject({ message: "hi", principal: "20201234" });
    expect(init.headers).not.toHaveProperty("Authorization");
  });

  it("forwards without a principal field when the client sends none", async () => {
    const fetchMock = stubFetchOnce();
    const request = new Request("https://ssuai.example/api/agent/resume", {
      method: "POST",
      body: JSON.stringify({ thread_id: "t1", approved: true, action_id: 1, mcp_session_id: "s1" }),
    });

    await proxyToAgent("/agent/resume", request);

    const forwardedBody = JSON.parse(fetchMock.mock.calls[0]?.[1]?.body as string) as Record<string, unknown>;
    expect("principal" in forwardedBody).toBe(false);
    expect(forwardedBody).toEqual({ thread_id: "t1", approved: true, action_id: 1, mcp_session_id: "s1" });
  });

  it("does not call ssuAgent when bearer verification fails", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { Authorization: "Bearer expired-jwt" },
      body: JSON.stringify({ message: "hi", thread_id: "t1" }),
    });

    const response = await proxyToAgent("/agent/stream", request);

    expect(response.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("returns 503 without calling ssuAgent when principal verification is unavailable", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("network down"));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { Authorization: "Bearer access-jwt" },
      body: JSON.stringify({ message: "hi", thread_id: "t1" }),
    });

    const response = await proxyToAgent("/agent/stream", request);

    expect(response.status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("refuses an anonymous request with 401 login_required when login is required", async () => {
    vi.stubEnv("AGENT_REQUIRE_LOGIN", "true");
    const fetchMock = stubFetchOnce();
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      body: JSON.stringify({ message: "hi", thread_id: "t1" }),
    });

    const response = await proxyToAgent("/agent/stream", request);

    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "login_required" });
    expect(fetchMock).not.toHaveBeenCalled();
    vi.unstubAllEnvs();
  });

  it("still forwards a verified user when login is required", async () => {
    vi.stubEnv("AGENT_REQUIRE_LOGIN", "true");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: { studentId: "20201234" } }), { status: 200 }))
      .mockResolvedValueOnce(new Response("data: {}\n\n", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { Authorization: "Bearer access-jwt" },
      body: JSON.stringify({ message: "hi", thread_id: "t1" }),
    });

    const response = await proxyToAgent("/agent/stream", request);

    expect(response.status).toBe(200);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    vi.unstubAllEnvs();
  });

  it("forwards to the configured ssuAgent base URL and path", async () => {
    const fetchMock = stubFetchOnce();
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      body: JSON.stringify({ message: "hi" }),
    });

    await proxyToAgent("/agent/stream", request);

    const [url] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://ssuagent.duckdns.org/agent/stream");
  });

  it("cancels the upstream chat turn when the browser disconnects, but never an approval", async () => {
    const fetchMock = vi.fn().mockImplementation(
      async () => new Response("data: {}\n\n", { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    const init = { method: "POST", body: JSON.stringify({ message: "hi" }), signal: controller.signal };

    await proxyToAgent("/agent/stream", new Request("https://ssuai.example/api/agent/stream", init));
    await proxyToAgent("/agent/resume", new Request("https://ssuai.example/api/agent/resume", init));

    const streamSignal = (fetchMock.mock.calls[0]?.[1] as RequestInit).signal as AbortSignal;
    expect(streamSignal.aborted).toBe(false);
    controller.abort();
    expect(streamSignal.aborted).toBe(true);
    expect(((fetchMock.mock.calls[1]?.[1] as RequestInit).signal as AbortSignal).aborted).toBe(false);
  });

  it.each([
    ["/agent/stream", "POST"],
    ["/agent/resume", "POST"],
    ["/agent/threads/t1", "DELETE"],
  ])("answers 502 when %s sends no response headers within 15 s", async (path, method) => {
    vi.useFakeTimers();
    try {
      const fetchMock = vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => reject(init.signal?.reason));
          }),
      );
      vi.stubGlobal("fetch", fetchMock);
      const request = new Request(`https://ssuai.example/api${path}`, { method, body: "{}" });

      const pending = proxyToAgent(path, request);
      await vi.advanceTimersByTimeAsync(15_000);

      expect((await pending).status).toBe(502);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not limit the stream body once response headers have arrived", async () => {
    vi.useFakeTimers();
    try {
      const fetchMock = stubFetchOnce();
      const request = new Request("https://ssuai.example/api/agent/stream", { method: "POST", body: "{}" });

      await proxyToAgent("/agent/stream", request);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(((fetchMock.mock.calls[0]?.[1] as RequestInit).signal as AbortSignal).aborted).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("forwards only the platform's coarse geo headers, and only with the agent key", async () => {
    vi.stubEnv("AGENT_API_KEY", "shared-agent-key");
    const fetchMock = stubFetchOnce();
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: {
        "x-vercel-ip-country": "kr",
        "x-vercel-ip-city": encodeURIComponent("Seoul"),
        "x-forwarded-for": "203.0.113.9",
        "X-Agent-Geo-Country": "US",
      },
      body: JSON.stringify({ message: "hi", thread_id: "t1" }),
    });

    await proxyToAgent("/agent/stream", request);

    const sent = (fetchMock.mock.calls[0]?.[1] as RequestInit).headers as Record<string, string>;
    expect(sent["X-Agent-Geo-Country"]).toBe("KR");
    expect(sent["X-Agent-Geo-City"]).toBe("Seoul");
    expect(JSON.stringify(sent)).not.toContain("203.0.113.9");
  });

  it("drops malformed geo values", () => {
    const request = new Request("https://ssuai.example/", {
      headers: { "x-vercel-ip-country": "KOR", "x-vercel-ip-city": "%E0%A4%A<script>" },
    });

    expect(visitorGeo(request)).toEqual({ country: undefined, city: undefined });
  });

  it("fails closed before any upstream call when the production proxy key is missing", async () => {
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("AGENT_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const request = new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      body: JSON.stringify({ message: "hi", thread_id: "t1" }),
    });

    const response = await proxyToAgent("/agent/stream", request);

    expect(response.status).toBe(503);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects oversized and malformed identifiers before any upstream call", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const badThread = await proxyToAgent("/agent/stream", new Request(
      "https://ssuai.example/api/agent/stream",
      { method: "POST", body: JSON.stringify({ message: "hi", thread_id: "bad/thread" }) },
    ));
    const badSession = await proxyToAgent("/agent/stream", new Request(
      "https://ssuai.example/api/agent/stream",
      { method: "POST", body: JSON.stringify({ message: "hi", mcp_session_id: "x".repeat(129) }) },
    ));
    const oversized = await proxyToAgent("/agent/stream", new Request(
      "https://ssuai.example/api/agent/stream",
      { method: "POST", body: JSON.stringify({ message: "x".repeat(AGENT_MAX_REQUEST_BYTES) }) },
    ));

    expect([badThread.status, badSession.status, oversized.status]).toEqual([422, 422, 413]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("signs a stable client identity without forwarding the raw IP", async () => {
    vi.stubEnv("AGENT_API_KEY", "shared-agent-key");
    const fetchMock = stubFetchOnce();
    const makeRequest = () => new Request("https://ssuai.example/api/agent/stream", {
      method: "POST",
      headers: { "x-vercel-forwarded-for": "203.0.113.7" },
      body: JSON.stringify({ message: "hi", thread_id: "t1" }),
    });

    await proxyToAgent("/agent/stream", makeRequest());
    await proxyToAgent("/agent/stream", makeRequest());

    const firstHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    const secondHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(firstHeaders["X-Agent-Client-Id"]).toMatch(/^[0-9a-f]{64}$/);
    expect(firstHeaders["X-Agent-Client-Id"]).toBe(secondHeaders["X-Agent-Client-Id"]);
    expect(firstHeaders["X-Agent-Client-Signature"]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(firstHeaders)).not.toContain("203.0.113.7");
  });

  it("prefers the Vercel-owned IP when generic forwarding headers conflict", async () => {
    vi.stubEnv("AGENT_API_KEY", "shared-agent-key");
    const fetchMock = stubFetchOnce();
    const makeRequest = (forwardedFor: string) => new Request(
      "https://ssuai.example/api/agent/stream",
      {
        method: "POST",
        headers: {
          "x-vercel-forwarded-for": "203.0.113.7",
          "x-forwarded-for": forwardedFor,
        },
        body: JSON.stringify({ message: "hi", thread_id: "t1" }),
      },
    );

    await proxyToAgent("/agent/stream", makeRequest("198.51.100.1"));
    await proxyToAgent("/agent/stream", makeRequest("198.51.100.250"));

    const firstHeaders = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string>;
    const secondHeaders = fetchMock.mock.calls[1]?.[1]?.headers as Record<string, string>;
    expect(firstHeaders["X-Agent-Client-Id"]).toBe(secondHeaders["X-Agent-Client-Id"]);
  });
});

describe("validateAgentPayload", () => {
  it("accepts the deployed identifier alphabet and rejects non-object JSON", () => {
    expect(validateAgentPayload(JSON.stringify({ thread_id: "uuid-like_1:2.3", mcp_session_id: null }))).toBeNull();
    expect(validateAgentPayload("[]")?.status).toBe(422);
    expect(validateAgentPayload("{" )?.status).toBe(400);
  });
});

it("stops reading a chunked body once the byte budget is exceeded", async () => {
  const fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
  const cancel = vi.fn();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(new Uint8Array(AGENT_MAX_REQUEST_BYTES));
      controller.enqueue(new Uint8Array([1]));
      controller.enqueue(new Uint8Array([2]));
    },
    pull(controller) { controller.close(); },
    cancel,
  });
  const request = new Request("https://ssuai.example/api/agent/stream", {
    method: "POST", body: stream, duplex: "half",
  } as RequestInit);
  expect((await proxyToAgent("/agent/stream", request)).status).toBe(413);
  expect(cancel).toHaveBeenCalledOnce();
  expect(fetchMock).not.toHaveBeenCalled();
});
