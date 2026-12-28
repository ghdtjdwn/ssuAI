import { screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { getAcademicCalendar } from "@/lib/api/calendar";
import { renderWithProviders } from "@/test-utils/render-with-providers";

import { useAcademicCalendar } from "./useAcademicCalendar";

vi.mock("@/lib/api/calendar", () => ({ getAcademicCalendar: vi.fn() }));

function Events() {
  const { data } = useAcademicCalendar();
  return <p>{data ? data.events.map((e) => e.event).join(",") : "loading"}</p>;
}

function openOn(date: string) {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date(`${date}T12:00:00+09:00`) });
  renderWithProviders(<Events />);
}

beforeEach(() => {
  vi.mocked(getAcademicCalendar).mockReset();
  vi.mocked(getAcademicCalendar).mockImplementation(async (year) => ({
    year: year ?? 0,
    events: [{ date: "2026-12-28", event: String(year ?? "current"), category: "" }],
  }));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("useAcademicCalendar", () => {
  it.each([
    ["2026-12-28", "current,2027"],
    ["2027-01-01", "current,2026"],
    ["2026-11-30", "current"],
  ])("on %s loads %s", async (date, expected) => {
    openOn(date);
    expect(await screen.findByText(expected)).toBeInTheDocument();
  });

  it("keeps the current year when the neighbouring year fails", async () => {
    vi.mocked(getAcademicCalendar).mockImplementation(async (year) => {
      if (year) throw new Error("not published");
      return { year: 2026, events: [{ date: "2026-12-28", event: "current", category: "" }] };
    });
    openOn("2026-12-28");
    expect(await screen.findByText("current")).toBeInTheDocument();
  });
});
