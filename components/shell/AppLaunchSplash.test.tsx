import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AppLaunchSplash } from "./AppLaunchSplash";

const authState = vi.hoisted(() => ({ isLoading: true }));

vi.mock("@/hooks/useSaintAuth", () => ({
  useSaintAuth: () => authState,
}));

function mockViewport(matches: boolean) {
  vi.stubGlobal("matchMedia", vi.fn(() => ({
    matches,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })));
}

beforeEach(() => {
  mockViewport(true);
});

afterEach(() => {
  cleanup();
  authState.isLoading = true;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("AppLaunchSplash", () => {
  it("shows the brand without an image request and exits as soon as auth settles", () => {
    vi.useFakeTimers();
    authState.isLoading = false;

    render(<AppLaunchSplash />);

    expect(screen.getByRole("status")).toHaveTextContent("ssuAI를 준비하고 있어요.");
    expect(screen.getByText("ssuAI")).toBeVisible();
    expect(screen.getByRole("status").querySelector("img")).toBeNull();
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-phase", "visible");

    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-phase", "leaving");

    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId("app-launch-splash")).not.toBeInTheDocument();
  });

  it("releases the UI after the maximum wait even when loading does not settle", () => {
    vi.useFakeTimers();

    render(<AppLaunchSplash />);

    act(() => vi.advanceTimersByTime(2_600));
    expect(screen.getByTestId("app-launch-splash")).toHaveAttribute("data-phase", "leaving");

    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId("app-launch-splash")).not.toBeInTheDocument();
  });

  it("does not return for a later background auth refresh", () => {
    vi.useFakeTimers();
    authState.isLoading = false;

    const view = render(<AppLaunchSplash />);
    act(() => vi.advanceTimersByTime(0));
    act(() => vi.advanceTimersByTime(200));
    expect(screen.queryByTestId("app-launch-splash")).not.toBeInTheDocument();

    authState.isLoading = true;
    view.rerender(<AppLaunchSplash />);
    expect(screen.queryByTestId("app-launch-splash")).not.toBeInTheDocument();
  });

  it("keeps the desktop accessible without a launch cover", () => {
    mockViewport(false);

    render(
      <>
        <AppLaunchSplash />
        <main data-app-shell-region />
      </>,
    );

    expect(screen.getByTestId("app-launch-splash")).toHaveClass("lg:hidden");
    expect(screen.getByRole("main")).not.toHaveAttribute("inert");
  });

  it("temporarily removes the covered app from keyboard and assistive-tech navigation", () => {
    vi.useFakeTimers();

    const shell = () => (
      <>
        <AppLaunchSplash />
        <main data-app-shell-region data-testid="app-region">
          앱 화면
        </main>
      </>
    );
    const view = render(shell());

    expect(screen.getByTestId("app-region")).toHaveAttribute("inert");
    expect(screen.getByTestId("app-region")).toHaveAttribute("aria-busy", "true");

    act(() => vi.advanceTimersByTime(500));
    authState.isLoading = false;
    expect(screen.getByTestId("app-region")).toHaveAttribute("inert");
    view.rerender(shell());
    act(() => vi.advanceTimersByTime(0));
    expect(screen.getByTestId("app-region")).not.toHaveAttribute("inert");
    expect(screen.getByTestId("app-region")).not.toHaveAttribute("aria-busy");
  });
});
