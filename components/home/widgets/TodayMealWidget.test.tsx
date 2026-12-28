import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getTodayMeal } from "@/lib/api/meal";
import type { MealResponse } from "@/lib/api/types";
import { renderWithProviders } from "@/test-utils/render-with-providers";

import { TodayMealWidget } from "./TodayMealWidget";

vi.mock("@/lib/api/meal", () => ({ getTodayMeal: vi.fn() }));

function meal(menu: string, closures: MealResponse["closures"] = []): MealResponse {
  return {
    date: "2026-12-28",
    meals: [{ restaurant: "학생식당", type: "LUNCH", corner: "한식", menu: [menu] }],
    closures,
  };
}

function returnToTab() {
  act(() => {
    window.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeEach(() => {
  vi.mocked(getTodayMeal).mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("TodayMealWidget", () => {
  it("counts only restaurants with no meals today as closed", async () => {
    vi.mocked(getTodayMeal).mockResolvedValue(
      meal("김치찌개", [
        { restaurant: "학생식당", reason: "석식 미운영" },
        { restaurant: "도담식당", reason: "방학 중 휴무" },
      ]),
    );

    renderWithProviders(<TodayMealWidget />);

    expect(await screen.findByText("휴무 1곳")).toBeInTheDocument();
  });

  describe("the day after the menu was loaded at 20:00", () => {
    // Focus refetch is off by default, as in app/providers.tsx.
    function openAt20() {
      vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-28T20:00:00+09:00") });
      vi.mocked(getTodayMeal).mockResolvedValue(meal("어제 메뉴"));
      const client = new QueryClient({
        defaultOptions: { queries: { retry: false, refetchOnWindowFocus: false } },
      });
      const widget = (
        <QueryClientProvider client={client}>
          <TodayMealWidget />
        </QueryClientProvider>
      );
      return { widget, ...render(widget) };
    }

    function nextMorning() {
      vi.mocked(getTodayMeal).mockResolvedValue(meal("오늘 메뉴"));
      vi.setSystemTime(new Date("2026-12-29T09:00:00+09:00"));
    }

    it("loads the new menu when the tab gets focus, but not on the same day", async () => {
      openAt20();
      await screen.findByText("어제 메뉴");

      vi.setSystemTime(new Date("2026-12-28T23:00:00+09:00"));
      returnToTab();
      expect(getTodayMeal).toHaveBeenCalledTimes(1);

      nextMorning();
      returnToTab();
      expect(await screen.findByText("오늘 메뉴")).toBeInTheDocument();
    });

    it("loads the new menu when the student comes back to the screen", async () => {
      const { widget, unmount } = openAt20();
      await screen.findByText("어제 메뉴");
      unmount();

      nextMorning();
      render(widget);
      expect(await screen.findByText("오늘 메뉴")).toBeInTheDocument();
    });
  });
});
