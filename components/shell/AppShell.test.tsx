import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSaintAuth } from "@/hooks/useSaintAuth";
import { AUTH_RETURN_PATH_KEY } from "@/lib/api/auth";

import { AppShell } from "./AppShell";

vi.mock("next/navigation", () => ({ usePathname: vi.fn(() => pathname) }));
vi.mock("@/hooks/useSaintAuth", () => ({ useSaintAuth: vi.fn() }));
vi.mock("@/components/chat/ChatWidget", () => ({ ChatWidget: () => null }));
vi.mock("./AppLaunchSplash", () => ({ AppLaunchSplash: () => null }));
vi.mock("./ConnectionsPanel", () => ({ ConnectionBadge: () => null }));
vi.mock("./ThemeToggle", () => ({ ThemeToggle: () => null }));

let pathname = "/";

function auth(isAuthenticated: boolean, isLoading = false) {
  vi.mocked(useSaintAuth).mockReturnValue({
    accessToken: isAuthenticated ? "token" : null,
    isAuthenticated,
    isLoading,
    isSessionUnknown: false,
    logout: vi.fn(),
    refresh: vi.fn(),
    getAccessToken: vi.fn(() => null),
    user: isAuthenticated
      ? { studentId: "1", name: "홍길동", major: null, enrollmentStatus: null }
      : null,
  });
}

beforeEach(() => {
  pathname = "/";
  sessionStorage.clear();
});

describe("AppShell header", () => {
  it("shows a sign-in button to a signed-out visitor", () => {
    auth(false);
    render(<AppShell>page</AppShell>);

    expect(screen.getByRole("link", { name: "로그인" })).toHaveAttribute("href", "/auth/login");
  });

  it.each([
    ["signed in", true, false],
    ["still checking", false, true],
  ])("shows no sign-in button while %s", (_label, isAuthenticated, isLoading) => {
    auth(isAuthenticated, isLoading);
    render(<AppShell>page</AppShell>);

    expect(screen.queryByRole("link", { name: "로그인" })).not.toBeInTheDocument();
  });
});

describe("AppShell return path", () => {
  it("remembers the app page so the SSO return can reopen it", () => {
    auth(false);
    pathname = "/academics";
    render(<AppShell>page</AppShell>);

    expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBe("/academics");
  });

  it("does not remember the auth pages themselves", () => {
    auth(false);
    pathname = "/auth/login";
    render(<AppShell>page</AppShell>);

    expect(sessionStorage.getItem(AUTH_RETURN_PATH_KEY)).toBeNull();
  });
});
