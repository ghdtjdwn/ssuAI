import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { TimetableWidget } from "./TimetableWidget";

vi.mock("@/hooks/useSaintAuth", () => ({
  useSaintAuth: () => ({ accessToken: "token", isAuthenticated: true, isLoading: false }),
}));
vi.mock("@/hooks/useSaintSessionGuard", () => ({ useSaintSessionGuard: vi.fn() }));
vi.mock("@/hooks/useSaintSchedule", () => ({
  useSaintSchedule: () => ({
    data: {
      currentYear: 2026,
      currentTerm: 3,
      terms: [
        {
          year: 2026,
          term: 3,
          entries: [1, 2, 3, 4].map((period) => ({
            dayOfWeek: 1,
            period,
            timeRange: "09:00-10:15",
            course: `과목 ${period}`,
            room: "",
          })),
        },
      ],
    },
    error: null,
    isLoading: false,
    refetch: vi.fn(),
  }),
}));

it("labels the fall term as 2학기 and lists every class of the day", () => {
  render(<TimetableWidget />);

  expect(screen.getByText("2026-2학기 기준")).toBeInTheDocument();
  expect(screen.getByText("과목 4")).toBeInTheDocument();
});
