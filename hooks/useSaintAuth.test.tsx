import { act, render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SaintAuthProvider, useSaintAuth } from "./useSaintAuth";
import { callLogout, fetchMe, refreshAccessToken } from "@/lib/api/auth";
import { ApiError } from "@/lib/api/types";

function renderWithClient(ui: ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

vi.mock("@/lib/api/auth", () => ({
  refreshAccessToken: vi.fn(),
  fetchMe: vi.fn(),
  callLogout: vi.fn(),
}));

function AuthHarness() {
  const { user, isAuthenticated, isLoading, isSessionUnknown, refresh, logout } = useSaintAuth();
  return (
    <div>
      <span data-testid="loading">{String(isLoading)}</span>
      <span data-testid="auth">{String(isAuthenticated)}</span>
      <span data-testid="unknown">{String(isSessionUnknown)}</span>
      <span data-testid="name">{user?.name ?? ""}</span>
      <button type="button" onClick={() => void refresh()}>
        refresh
      </button>
      <button type="button" onClick={() => void logout()}>
        logout
      </button>
    </div>
  );
}

beforeEach(() => {
  vi.mocked(refreshAccessToken).mockReset();
  vi.mocked(fetchMe).mockReset();
  vi.mocked(callLogout).mockReset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SaintAuthProvider", () => {
  it("hydrates a session on mount when the refresh cookie is valid", async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue({
      accessToken: "access.jwt",
      accessTtlSeconds: 900,
    });
    vi.mocked(fetchMe).mockResolvedValue({
      studentId: "20231234",
      name: "홍길동",
      major: "컴퓨터학부",
      enrollmentStatus: "재학",
    });

    renderWithClient(
      <SaintAuthProvider>
        <AuthHarness />
      </SaintAuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth").textContent).toBe("true");
    });
    expect(screen.getByTestId("name").textContent).toBe("홍길동");
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    expect(fetchMe).toHaveBeenCalledWith("access.jwt");
  });

  it("stays anonymous when refresh returns 401", async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(
      new ApiError("UNAUTHORIZED", "unauthorized", "trace-1", 401),
    );

    renderWithClient(
      <SaintAuthProvider>
        <AuthHarness />
      </SaintAuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("loading").textContent).toBe("false");
    });
    expect(screen.getByTestId("auth").textContent).toBe("false");
    expect(screen.getByTestId("name").textContent).toBe("");
    expect(fetchMe).not.toHaveBeenCalled();
  });

  it("logout calls callLogout and clears the in-memory user", async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue({
      accessToken: "access.jwt",
      accessTtlSeconds: 900,
    });
    vi.mocked(fetchMe).mockResolvedValue({
      studentId: "20231234",
      name: "홍길동",
      major: null,
      enrollmentStatus: null,
    });
    vi.mocked(callLogout).mockResolvedValue();
    // The agent thread is bound to the mcp session, which rotates on
    // re-login — logout must drop it even with the chat UI unmounted.
    localStorage.setItem("ssuagent_thread_id", "thread-before-logout");

    renderWithClient(
      <SaintAuthProvider>
        <AuthHarness />
      </SaintAuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth").textContent).toBe("true");
    });

    await act(async () => {
      screen.getByRole("button", { name: "logout" }).click();
    });

    expect(callLogout).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("auth").textContent).toBe("false");
    expect(screen.getByTestId("name").textContent).toBe("");
    expect(localStorage.getItem("ssuagent_thread_id")).toBeNull();
  });

  it("logout still clears state when the server call fails", async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue({
      accessToken: "access.jwt",
      accessTtlSeconds: 900,
    });
    vi.mocked(fetchMe).mockResolvedValue({
      studentId: "20231234",
      name: "홍길동",
      major: null,
      enrollmentStatus: null,
    });
    vi.mocked(callLogout).mockRejectedValue(
      new ApiError("HTTP_500", "boom", "trace-1", 500),
    );
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    localStorage.setItem("ssuagent_thread_id", "thread-before-logout");

    renderWithClient(
      <SaintAuthProvider>
        <AuthHarness />
      </SaintAuthProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth").textContent).toBe("true");
    });

    await act(async () => {
      screen.getByRole("button", { name: "logout" }).click();
    });

    expect(callLogout).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalled();
    expect(screen.getByTestId("auth").textContent).toBe("false");
    expect(screen.getByTestId("name").textContent).toBe("");
    expect(localStorage.getItem("ssuagent_thread_id")).toBeNull();
  });

  it("refresh() returns false when the refresh call throws", async () => {
    vi.mocked(refreshAccessToken).mockRejectedValue(
      new ApiError("UNAUTHORIZED", "unauthorized", "trace-1", 401),
    );

    let returned: boolean | undefined;
    function Caller() {
      const { refresh } = useSaintAuth();
      return (
        <button
          type="button"
          onClick={async () => {
            returned = await refresh();
          }}
        >
          go
        </button>
      );
    }

    renderWithClient(
      <SaintAuthProvider>
        <Caller />
      </SaintAuthProvider>,
    );

    // wait for the initial mount probe to settle
    await waitFor(() => {
      expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    });

    await act(async () => {
      screen.getByRole("button", { name: "go" }).click();
    });

    expect(returned).toBe(false);
  });

  it("coalesces concurrent refresh() calls into one request", async () => {
    // On the /auth/return full page load the provider hydration effect and the
    // return page effect both call refresh() at once. Without single-flighting,
    // the second POST /api/auth/refresh presents an already-rotated token and
    // 401s (backend denylist), which surfaced as a first-attempt login failure.
    let resolveRefresh: (v: { accessToken: string; accessTtlSeconds: number }) => void = () => {};
    vi.mocked(refreshAccessToken).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    vi.mocked(fetchMe).mockResolvedValue({
      studentId: "20231234",
      name: "홍길동",
      major: "컴퓨터학부",
      enrollmentStatus: "재학",
    });

    function Caller() {
      const { refresh } = useSaintAuth();
      return (
        <button type="button" onClick={() => void refresh()}>
          go
        </button>
      );
    }

    renderWithClient(
      <SaintAuthProvider>
        <Caller />
      </SaintAuthProvider>,
    );

    // The mount hydration refresh is already in flight (pending). Fire a second
    // refresh() concurrently — it must join the in-flight call, not start a new one.
    await act(async () => {
      screen.getByRole("button", { name: "go" }).click();
    });

    expect(refreshAccessToken).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveRefresh({ accessToken: "access.jwt", accessTtlSeconds: 900 });
    });

    // The single coalesced refresh completed (fetchMe ran once), and there was
    // still exactly one upstream refresh call for both concurrent callers.
    await waitFor(() => {
      expect(fetchMe).toHaveBeenCalledTimes(1);
    });
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
  });
});

it("ignores a profile response that arrives after logout", async () => {
  vi.mocked(refreshAccessToken).mockResolvedValue({ accessToken: "old", accessTtlSeconds: 900 });
  const profile = Promise.withResolvers<Awaited<ReturnType<typeof fetchMe>>>();
  vi.mocked(fetchMe).mockReturnValue(profile.promise);
  vi.mocked(callLogout).mockResolvedValue();
  renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
  await waitFor(() => expect(fetchMe).toHaveBeenCalledOnce());
  await act(async () => screen.getByRole("button", { name: "logout" }).click());
  await act(async () => profile.resolve({
    studentId: "old", name: "old", major: null, enrollmentStatus: null,
  }));
  expect(screen.getByTestId("auth").textContent).toBe("false");
  expect(screen.getByTestId("loading").textContent).toBe("false");
});

it("shows loading only until the first answer, not during a background refresh", async () => {
  const profile = { studentId: "A", name: "A", major: null, enrollmentStatus: null };
  vi.mocked(refreshAccessToken).mockResolvedValueOnce({ accessToken: "token-1", accessTtlSeconds: 900 });
  vi.mocked(fetchMe).mockResolvedValue(profile);
  renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
  expect(screen.getByTestId("loading").textContent).toBe("true");
  await waitFor(() => expect(screen.getByTestId("auth").textContent).toBe("true"));
  expect(screen.getByTestId("loading").textContent).toBe("false");

  const renewal = Promise.withResolvers<Awaited<ReturnType<typeof refreshAccessToken>>>();
  vi.mocked(refreshAccessToken).mockReturnValueOnce(renewal.promise);
  await act(async () => screen.getByRole("button", { name: "refresh" }).click());
  expect(screen.getByTestId("loading").textContent).toBe("false");
  expect(screen.getByTestId("name").textContent).toBe("A");
  await act(async () => renewal.resolve({ accessToken: "token-2", accessTtlSeconds: 900 }));
  expect(screen.getByTestId("loading").textContent).toBe("false");
  expect(screen.getByTestId("auth").textContent).toBe("true");
});

it.each(["switch", "expired"])("clears private state on %s", async (mode) => {
  const client = new QueryClient();
  const profile = { studentId: "A", name: "A", major: null, enrollmentStatus: null };
  vi.mocked(refreshAccessToken).mockResolvedValue({ accessToken: "token", accessTtlSeconds: 900 });
  vi.mocked(fetchMe).mockResolvedValueOnce(profile);
  render(
    <QueryClientProvider client={client}>
      <SaintAuthProvider><AuthHarness /></SaintAuthProvider>
    </QueryClientProvider>,
  );
  await waitFor(() => expect(screen.getByTestId("auth").textContent).toBe("true"));
  for (const key of ["saint", "lms", "library"]) client.setQueryData([key, "private"], "A");
  localStorage.setItem("ssuagent_thread_id", "thread-A");
  if (mode === "switch") {
    vi.mocked(fetchMe).mockResolvedValueOnce({ ...profile, studentId: "B", name: "B" });
  } else {
    vi.mocked(refreshAccessToken).mockRejectedValueOnce(new ApiError("UNAUTHORIZED", "", "", 401));
  }
  await act(async () => screen.getByRole("button", { name: "refresh" }).click());
  expect(screen.getByTestId("name").textContent).toBe(mode === "switch" ? "B" : "");
  for (const key of ["saint", "lms", "library"]) {
    expect(client.getQueryData([key, "private"])).toBeUndefined();
  }
  expect(localStorage.getItem("ssuagent_thread_id")).toBeNull();
});

it("defers a due refresh in a hidden tab and resumes exactly once", async () => {
  vi.useFakeTimers();
  const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
  try {
    vi.mocked(refreshAccessToken).mockResolvedValue({ accessToken: "token", accessTtlSeconds: 900 });
    vi.mocked(fetchMe).mockResolvedValue({
      studentId: "A", name: "A", major: null, enrollmentStatus: null,
    });
    await act(async () => {
      renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
    });
    await act(async () => vi.advanceTimersByTimeAsync(900_000).then(() => undefined));
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    hidden.mockReturnValue(false);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      document.dispatchEvent(new Event("visibilitychange"));
    });
    expect(refreshAccessToken).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});

it("lets the SSO return page exchange its code before starting a refresh", async () => {
  history.replaceState(null, "", "/auth/return?code=fake");
  try {
    renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
    expect(refreshAccessToken).not.toHaveBeenCalled();
    vi.mocked(refreshAccessToken).mockResolvedValue({ accessToken: "fresh", accessTtlSeconds: 900 });
    vi.mocked(fetchMe).mockResolvedValue({ studentId: "B", name: "B", major: null, enrollmentStatus: null });
    await act(async () => screen.getByRole("button", { name: "refresh" }).click());
    expect(screen.getByTestId("name").textContent).toBe("B");
  } finally {
    history.replaceState(null, "", "/");
  }
});

describe("transient refresh failures", () => {
  const profile = { studentId: "A", name: "A", major: null, enrollmentStatus: null };
  const busy = () => new ApiError("HTTP_503", "busy", "trace-1", 503);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("keeps the signed-in student through a 5xx and retries with backoff", async () => {
    vi.mocked(refreshAccessToken).mockResolvedValueOnce({ accessToken: "token-1", accessTtlSeconds: 900 });
    vi.mocked(fetchMe).mockResolvedValue(profile);
    await act(async () => {
      renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
    });
    expect(screen.getByTestId("auth").textContent).toBe("true");

    vi.mocked(refreshAccessToken).mockRejectedValueOnce(busy());
    await act(async () => screen.getByRole("button", { name: "refresh" }).click());
    expect(screen.getByTestId("auth").textContent).toBe("true");
    expect(screen.getByTestId("name").textContent).toBe("A");

    vi.mocked(refreshAccessToken).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    await act(async () => vi.advanceTimersByTimeAsync(30_000).then(() => undefined));
    expect(refreshAccessToken).toHaveBeenCalledTimes(3);
    expect(screen.getByTestId("auth").textContent).toBe("true");

    vi.mocked(refreshAccessToken).mockResolvedValueOnce({ accessToken: "token-2", accessTtlSeconds: 900 });
    await act(async () => vi.advanceTimersByTimeAsync(59_000).then(() => undefined));
    expect(refreshAccessToken).toHaveBeenCalledTimes(3);
    await act(async () => vi.advanceTimersByTimeAsync(1_000).then(() => undefined));
    expect(refreshAccessToken).toHaveBeenCalledTimes(4);
    expect(screen.getByTestId("auth").textContent).toBe("true");
  });

  it("still signs out on a 401 and stops retrying", async () => {
    vi.mocked(refreshAccessToken).mockResolvedValueOnce({ accessToken: "token-1", accessTtlSeconds: 900 });
    vi.mocked(fetchMe).mockResolvedValue(profile);
    await act(async () => {
      renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
    });
    vi.mocked(refreshAccessToken).mockRejectedValueOnce(busy());
    await act(async () => screen.getByRole("button", { name: "refresh" }).click());
    vi.mocked(refreshAccessToken).mockRejectedValue(new ApiError("UNAUTHORIZED", "", "", 401));
    await act(async () => vi.advanceTimersByTimeAsync(30_000).then(() => undefined));
    expect(screen.getByTestId("auth").textContent).toBe("false");
    await act(async () => vi.advanceTimersByTimeAsync(600_000).then(() => undefined));
    expect(refreshAccessToken).toHaveBeenCalledTimes(3);
  });

  it("retries a first-load failure instead of settling on signed out", async () => {
    vi.mocked(refreshAccessToken).mockRejectedValueOnce(busy());
    vi.mocked(fetchMe).mockResolvedValue(profile);
    await act(async () => {
      renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
    });
    expect(screen.getByTestId("auth").textContent).toBe("false");
    expect(screen.getByTestId("loading").textContent).toBe("false");
    // Not signed in, but not known to be signed out either.
    expect(screen.getByTestId("unknown").textContent).toBe("true");

    // Before any definite answer the retry comes within 3-5 s, not after 30 s.
    vi.mocked(refreshAccessToken).mockResolvedValueOnce({ accessToken: "token-1", accessTtlSeconds: 900 });
    await act(async () => vi.advanceTimersByTimeAsync(2_999).then(() => undefined));
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(2_001).then(() => undefined));
    expect(screen.getByTestId("auth").textContent).toBe("true");
    expect(screen.getByTestId("unknown").textContent).toBe("false");
  });

  it("refreshes at once when a tab is shown with a token near expiry", async () => {
    vi.mocked(refreshAccessToken).mockResolvedValue({ accessToken: "token-1", accessTtlSeconds: 900 });
    vi.mocked(fetchMe).mockResolvedValue(profile);
    await act(async () => {
      renderWithClient(<SaintAuthProvider><AuthHarness /></SaintAuthProvider>);
    });
    // A locked phone suspends timers but the wall clock moves on.
    vi.setSystemTime(Date.now() + 100_000);
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(refreshAccessToken).toHaveBeenCalledTimes(1);
    vi.setSystemTime(Date.now() + 700_000);
    await act(async () => document.dispatchEvent(new Event("visibilitychange")));
    expect(refreshAccessToken).toHaveBeenCalledTimes(2);
  });
});
