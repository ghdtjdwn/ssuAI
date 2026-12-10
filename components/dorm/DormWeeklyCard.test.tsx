import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { useDormWeeklyMeal } from "@/hooks/useDormWeeklyMeal";
import { DORM_MEAL_SOURCE_URL } from "@/lib/api/dorm";
import { ApiError } from "@/lib/api/types";

import { DormWeeklyCard } from "./DormWeeklyCard";

vi.mock("@/hooks/useDormWeeklyMeal", () => ({
  useDormWeeklyMeal: vi.fn(),
}));

function mockError(error: Error) {
  vi.mocked(useDormWeeklyMeal).mockReturnValue({
    data: undefined,
    error,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useDormWeeklyMeal>);
}

// jsdom has no ResizeObserver; report a width once so the embed lays out.
class ResizeObserverStub {
  constructor(private readonly callback: ResizeObserverCallback) {}
  observe() {
    this.callback(
      [{ contentRect: { width: 739 } } as ResizeObserverEntry],
      this as unknown as ResizeObserver,
    );
  }
  disconnect() {}
  unobserve() {}
}
vi.stubGlobal("ResizeObserver", ResizeObserverStub);

describe("DormWeeklyCard", () => {
  it("points to the dormitory site instead of offering a retry when the source blocks the server", () => {
    mockError(new ApiError("SOURCE_ACCESS_BLOCKED", "blocked", "trace-1", 503));

    render(<DormWeeklyCard />);

    // The visitor's browser is not blocked, so the card shows the source page itself.
    expect(screen.getByTitle("기숙사 홈페이지 주간 식단표")).toHaveAttribute("src", DORM_MEAL_SOURCE_URL);
    expect(screen.getByRole("link", { name: "기숙사 홈페이지에서 식단 보기" })).toHaveAttribute(
      "href",
      DORM_MEAL_SOURCE_URL,
    );
    expect(screen.queryByRole("button", { name: /다시 시도/ })).not.toBeInTheDocument();
  });

  it("also shows the notice when the connector is unavailable", () => {
    mockError(new ApiError("CONNECTOR_UNAVAILABLE", "down", "trace-3", 503));

    render(<DormWeeklyCard />);

    expect(screen.getByRole("link", { name: "기숙사 홈페이지에서 식단 보기" })).toBeInTheDocument();
  });

  it("keeps the retryable error state for other failures", () => {
    mockError(new ApiError("CONNECTOR_TIMEOUT", "slow", "trace-2", 504));

    render(<DormWeeklyCard />);

    expect(screen.getByRole("button", { name: /다시 시도/ })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "기숙사 홈페이지에서 식단 보기" })).not.toBeInTheDocument();
  });
});
