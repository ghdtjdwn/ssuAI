import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { ChatWidget, fitRect } from "./ChatWidget";

vi.mock("@/components/chat/ChatPanel", () => ({
  ChatPanel: () => <p>chat panel</p>,
}));

describe("fitRect", () => {
  it("keeps the window inside the viewport and at least its minimum size", () => {
    expect(fitRect({ x: 1200, y: -40, w: 200, h: 2000 }, 1280, 800)).toEqual({
      x: 952,
      y: 8,
      w: 320,
      h: 784,
    });
  });
});

describe("ChatWidget", () => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

  it("opens from the launcher and closes with Escape", () => {
    render(<ChatWidget />);

    fireEvent.click(screen.getByRole("button", { name: "챗봇 열기" }));
    expect(screen.getByRole("dialog", { name: "ssuAI 챗봇 창" })).toBeVisible();
    expect(screen.getByText("chat panel")).toBeInTheDocument();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "ssuAI 챗봇 창" })).not.toBeInTheDocument();
    // The conversation stays mounted so an answer in progress keeps streaming.
    expect(screen.getByText("chat panel")).toBeInTheDocument();
  });

  it("on phones focuses the close button, inerts the shell, and refocuses the launcher on close", () => {
    const matchMedia = (query: string) => ({
      matches: query !== "(min-width: 640px)",
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    });
    vi.stubGlobal("matchMedia", matchMedia);
    render(
      <main data-app-shell-region data-testid="shell">
        <ChatWidget />
      </main>,
    );

    fireEvent.click(screen.getByRole("button", { name: "챗봇 열기" }));
    expect(screen.getByRole("button", { name: "챗봇 닫기" })).toHaveFocus();
    expect(screen.getByTestId("shell")).toHaveAttribute("inert");
    expect(screen.getByRole("dialog", { name: "ssuAI 챗봇 창" })).not.toHaveAttribute("inert");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("shell")).not.toHaveAttribute("inert");
    expect(screen.getByRole("button", { name: "챗봇 열기" })).toHaveFocus();
  });
});
