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
});
