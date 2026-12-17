import { render, screen, waitFor } from "@testing-library/react";
import { StrictMode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import AuthReturnPage from "./page";

vi.mock("next/navigation", () => ({
  useSearchParams: vi.fn(),
  useRouter: vi.fn(),
}));

vi.mock("@/hooks/useSaintAuth", () => ({
  useSaintAuth: vi.fn(),
}));

vi.mock("@/lib/api/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/auth")>()),
  exchangeAuthCode: vi.fn(),
}));

import { useRouter, useSearchParams } from "next/navigation";
import { useSaintAuth } from "@/hooks/useSaintAuth";
import { AUTH_RETURN_PATH_KEY, exchangeAuthCode } from "@/lib/api/auth";

const mockUseSearchParams = vi.mocked(useSearchParams);
const mockUseRouter = vi.mocked(useRouter);
const mockUseSaintAuth = vi.mocked(useSaintAuth);
const mockExchange = vi.mocked(exchangeAuthCode);

function makeParams(entries: Record<string, string>) {
  return {
    get: (key: string) => entries[key] ?? null,
  } as ReturnType<typeof useSearchParams>;
}

describe("AuthReturnPage", () => {
  const replace = vi.fn();
  let refresh: ReturnType<typeof vi.fn<() => Promise<boolean>>>;

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    refresh = vi.fn<() => Promise<boolean>>();
    mockUseRouter.mockReturnValue({ replace } as unknown as ReturnType<typeof useRouter>);
    mockUseSaintAuth.mockReturnValue({
      user: null,
      accessToken: null,
      isLoading: false,
      isSessionUnknown: false,
      isAuthenticated: false,
      refresh,
      getAccessToken: vi.fn(() => null),
      logout: vi.fn(),
    });
  });

  it("exchanges the code once, then refreshes and redirects home", async () => {
    mockUseSearchParams.mockReturnValue(makeParams({ code: "one-time-code" }));
    mockExchange.mockResolvedValue({ accessToken: "a", accessTtlSeconds: 900 });
    refresh.mockResolvedValue(true);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/");
    });
    expect(mockExchange).toHaveBeenCalledTimes(1);
    expect(mockExchange).toHaveBeenCalledWith("one-time-code");
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("retries refresh once after a successful exchange when the first refresh joined a cold one", async () => {
    // First login: the provider's mount-time refresh() is in flight without a cookie when the
    // exchange finishes, so the page's refresh() joins it and gets false. A second call succeeds.
    mockUseSearchParams.mockReturnValue(makeParams({ code: "fresh-code" }));
    mockExchange.mockResolvedValue({ accessToken: "a", accessTtlSeconds: 900 });
    refresh.mockResolvedValueOnce(false).mockResolvedValueOnce(true);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/");
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("recovers via the refresh fallback when the exchange fails but the cookie is already set", async () => {
    // Reloading /auth/return?code=<already-consumed> 401s on the exchange,
    // but the first exchange already set the refresh cookie — the user must
    // still land signed-in on "/".
    mockUseSearchParams.mockReturnValue(makeParams({ code: "consumed-code" }));
    mockExchange.mockRejectedValue(new Error("exchange failed"));
    refresh.mockResolvedValue(true);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/");
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("세션을 만들지 못했어요")).not.toBeInTheDocument();
  });

  it("shows the failure UI when both the exchange and the fallback refresh fail", async () => {
    mockUseSearchParams.mockReturnValue(makeParams({ code: "bad-code" }));
    mockExchange.mockRejectedValue(new Error("exchange failed"));
    refresh.mockResolvedValue(false);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(screen.getByText("세션을 만들지 못했어요")).toBeInTheDocument();
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
  });

  it("exchanges the code exactly once under React StrictMode's duplicated effects", async () => {
    mockUseSearchParams.mockReturnValue(makeParams({ code: "one-time-code" }));
    mockExchange.mockResolvedValue({ accessToken: "a", accessTtlSeconds: 900 });
    refresh.mockResolvedValue(true);

    render(
      <StrictMode>
        <AuthReturnPage />
      </StrictMode>,
    );

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/");
    });
    expect(mockExchange).toHaveBeenCalledTimes(1);
  });

  it("shows the failure UI when the exchange succeeds but refresh fails", async () => {
    mockUseSearchParams.mockReturnValue(makeParams({ code: "one-time-code" }));
    mockExchange.mockResolvedValue({ accessToken: "a", accessTtlSeconds: 900 });
    refresh.mockResolvedValue(false);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(screen.getByText("세션을 만들지 못했어요")).toBeInTheDocument();
    });
    expect(replace).not.toHaveBeenCalled();
  });

  it("legacy ok=1 path still calls refresh directly without exchanging a code", async () => {
    mockUseSearchParams.mockReturnValue(makeParams({ ok: "1" }));
    refresh.mockResolvedValue(true);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/");
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it("legacy lms_ok=1 path still calls refresh directly without exchanging a code", async () => {
    mockUseSearchParams.mockReturnValue(makeParams({ lms_ok: "1" }));
    refresh.mockResolvedValue(true);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/");
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(mockExchange).not.toHaveBeenCalled();
  });

  it("does not render the code value into the DOM", async () => {
    mockUseSearchParams.mockReturnValue(makeParams({ code: "super-secret-code" }));
    mockExchange.mockResolvedValue({ accessToken: "a", accessTtlSeconds: 900 });
    refresh.mockResolvedValue(true);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith("/");
    });
    expect(document.body.innerHTML).not.toContain("super-secret-code");
  });

  it.each([
    ["/academics?tab=lms", "/academics?tab=lms"],
    ["//evil.example", "/"],
    ["/\\evil.example", "/"],
    ["https://evil.example/", "/"],
    ["/auth/return?code=old", "/"],
  ])("returns to the remembered page %s as %s and forgets it", async (stored, target) => {
    sessionStorage.setItem(AUTH_RETURN_PATH_KEY, stored);
    mockUseSearchParams.mockReturnValue(makeParams({ code: "one-time-code" }));
    mockExchange.mockResolvedValue({ accessToken: "a", accessTtlSeconds: 900 });
    refresh.mockResolvedValue(true);

    render(<AuthReturnPage />);

    await waitFor(() => {
      expect(replace).toHaveBeenCalledWith(target);
    });
    expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBeNull();
  });

  it("shows the generic failure message when no ok/lms_ok/code param is present", () => {
    mockUseSearchParams.mockReturnValue(makeParams({}));

    render(<AuthReturnPage />);

    expect(screen.getByText("로그인 실패")).toBeInTheDocument();
    expect(mockExchange).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });
});
