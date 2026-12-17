import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useSaintAuth } from "@/hooks/useSaintAuth";

import { WidgetConnect } from "./WidgetFrame";

vi.mock("@/hooks/useSaintAuth", () => ({ useSaintAuth: vi.fn() }));

const originalLocation = window.location;

beforeEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { href: "" } as Location,
  });
});

afterEach(() => {
  Object.defineProperty(window, "location", { configurable: true, writable: true, value: originalLocation });
});

describe("WidgetConnect", () => {
  it.each([
    ["lms", false, "/auth/login"],
    ["lms", true, "/auth/login?provider=lms"],
    ["saint", false, "/auth/login"],
  ] as const)("%s, signed in %s, goes to %s", (provider, isAuthenticated, href) => {
    vi.mocked(useSaintAuth).mockReturnValue({
      accessToken: isAuthenticated ? "token" : null,
      isAuthenticated,
      isLoading: false,
      isSessionUnknown: false,
      logout: vi.fn(),
      refresh: vi.fn(),
      getAccessToken: vi.fn(() => null),
      user: null,
    });
    render(<WidgetConnect provider={provider} />);

    fireEvent.click(screen.getByRole("button", { name: "연결하기" }));

    expect(window.location.href).toBe(href);
  });
});
