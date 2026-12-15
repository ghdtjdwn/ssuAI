import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DormMealWidget } from "@/components/home/widgets/DormMealWidget";
import { useDormWeeklyMeal } from "@/hooks/useDormWeeklyMeal";
import { DORM_MEAL_SOURCE_URL } from "@/lib/api/dorm";
import { ApiError } from "@/lib/api/types";

import { DormWeeklyCard } from "./DormWeeklyCard";

vi.mock("@/hooks/useDormWeeklyMeal", () => ({
  useDormWeeklyMeal: vi.fn(),
}));

function mockError(error: Error) {
  const refetch = vi.fn();
  vi.mocked(useDormWeeklyMeal).mockReturnValue({
    data: undefined,
    error,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useDormWeeklyMeal>);
  return refetch;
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

  it("offers both retry and a direct link when fetching the menu times out", () => {
    mockError(new ApiError("CONNECTOR_TIMEOUT", "slow", "trace-2", 504));

    render(<DormWeeklyCard />);

    expect(screen.getByRole("button", { name: /다시 시도/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "기숙사 홈페이지에서 식단 보기" })).toHaveAttribute("href", DORM_MEAL_SOURCE_URL);
  });
});

it("keeps a direct menu link and retry available on the home widget after a timeout", () => {
  const refetch = mockError(new ApiError("CONNECTOR_TIMEOUT", "slow", "trace", 504));
  render(<DormMealWidget />);
  expect(screen.getByRole("link", { name: "기숙사 홈페이지에서 식단 보기" })).toHaveAttribute(
    "href", DORM_MEAL_SOURCE_URL,
  );
  fireEvent.click(screen.getByRole("button", { name: /다시 시도/ }));
  expect(refetch).toHaveBeenCalledOnce();
});
