import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useLmsAssignments } from "@/hooks/useLmsAssignments";
import { useSaintAuth } from "@/hooks/useSaintAuth";
import { useSaintGraduation } from "@/hooks/useSaintGraduation";
import { ApiError } from "@/lib/api/types";

import { PriorityCards } from "./PriorityCards";
import { useLibraryZones } from "./useLibraryZones";

vi.mock("@/hooks/useSaintAuth", () => ({ useSaintAuth: vi.fn() }));
vi.mock("@/hooks/useLmsAssignments", () => ({ useLmsAssignments: vi.fn() }));
vi.mock("@/hooks/useSaintGraduation", () => ({ useSaintGraduation: vi.fn() }));
vi.mock("./useLibraryZones", () => ({ useLibraryZones: vi.fn() }));

const originalLocation = window.location;

function signIn(isAuthenticated: boolean) {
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
}

function lms(result: { data?: unknown; error?: unknown }, refetch = vi.fn()) {
  vi.mocked(useLmsAssignments).mockReturnValue({
    data: result.data,
    error: result.error ?? null,
    isLoading: false,
    refetch,
  } as unknown as ReturnType<typeof useLmsAssignments>);
}

function zone(available: number) {
  vi.mocked(useLibraryZones).mockReturnValue({
    bestZone: { label: "제1열람실", available, total: 100 },
    isLoading: false,
    needsAuth: false,
  } as unknown as ReturnType<typeof useLibraryZones>);
}

function deadlineCard() {
  return within(screen.getByRole("heading", { name: "마감 임박 과제" }).closest("article")!);
}

beforeEach(() => {
  Object.defineProperty(window, "location", {
    configurable: true,
    writable: true,
    value: { href: "" } as Location,
  });
  vi.mocked(useSaintGraduation).mockReturnValue({
    data: undefined,
    isLoading: false,
  } as unknown as ReturnType<typeof useSaintGraduation>);
  zone(12);
});

afterEach(() => {
  Object.defineProperty(window, "location", { configurable: true, writable: true, value: originalLocation });
});

describe("PriorityCards deadline card", () => {
  it("sends a signed-out visitor to the u-SAINT login, which also opens LMS", () => {
    signIn(false);
    lms({});
    render(<PriorityCards />);

    fireEvent.click(deadlineCard().getByRole("button", { name: "연결하기" }));

    expect(window.location.href).toBe("/auth/login");
  });

  it("offers the LMS-only login when a signed-in student's LMS session expired", () => {
    signIn(true);
    lms({ error: new ApiError("LMS_SESSION_EXPIRED", "expired", "trace", 401) });
    render(<PriorityCards />);

    fireEvent.click(deadlineCard().getByRole("button", { name: "연결하기" }));

    expect(window.location.href).toBe("/auth/login?provider=lms");
  });

  it("shows a retry instead of 'no deadlines' when the LMS query failed", () => {
    const refetch = vi.fn();
    signIn(true);
    lms({ error: new ApiError("HTTP_503", "busy", "trace", 503) }, refetch);
    render(<PriorityCards />);

    expect(screen.queryByText("다가오는 마감이 없어요")).not.toBeInTheDocument();
    fireEvent.click(deadlineCard().getByRole("button", { name: "다시 시도" }));
    expect(refetch).toHaveBeenCalledOnce();
  });
});

describe("PriorityCards with no upcoming deadline", () => {
  const item = { courseName: "자료구조", title: "과제 1", dueDate: null };

  it("mentions unsubmitted work that has no due date", () => {
    signIn(true);
    lms({ data: { items: [item] } });
    render(<PriorityCards />);

    expect(screen.getByText("다가오는 마감이 없어요")).toBeInTheDocument();
    expect(
      screen.getByText("마감일이 없거나 지난 미제출 과제가 1건 있어요."),
    ).toBeInTheDocument();
  });

  it("says nothing is unsubmitted only for an empty list", () => {
    signIn(true);
    lms({ data: { items: [] } });
    render(<PriorityCards />);

    expect(screen.getByText(/^미제출 과제가 없어요/)).toBeInTheDocument();
  });
});

describe("PriorityCards seat card", () => {
  it("does not pitch a reservation when no seat is free", () => {
    signIn(false);
    lms({});
    zone(0);
    render(<PriorityCards />);

    expect(screen.getByText("지금은 빈 좌석이 없어요")).toBeInTheDocument();
    expect(screen.queryByText(/집중하기 딱 좋은 타이밍/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "좌석 예약" })).not.toBeInTheDocument();
  });

  it("keeps the reserve button when a seat is free", () => {
    signIn(false);
    lms({});
    render(<PriorityCards />);

    expect(screen.getByRole("link", { name: "좌석 예약" })).toHaveAttribute("href", "/library");
  });
});
