import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useSaintAuth } from "@/hooks/useSaintAuth";
import { useSaintChapel } from "@/hooks/useSaintChapel";
import { ApiError, type ChapelInfo } from "@/lib/api/types";

import { ChapelCard } from "./ChapelCard";

vi.mock("@/hooks/useSaintAuth", () => ({
  useSaintAuth: vi.fn(),
}));

vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ toast: vi.fn() }),
}));

vi.mock("@/hooks/useSaintChapel", () => ({
  useSaintChapel: vi.fn(),
}));

const chapel: ChapelInfo = {
  year: 2026,
  semester: "1학기",
  chapelTime: "목 10:30-11:20",
  chapelRoom: "한경직기념관 대예배실",
  seatNumber: "J-5-5",
  absenceAllowedCount: null,
  absenceUsedCount: 1,
  result: "진행중",
  attendances: [],
  absenceApplications: [
    {
      category: "병무관계",
      startDate: "2026.05.14",
      endDate: "2026.05.20",
      reason: "예비군",
      status: "승인",
    },
  ],
};

beforeEach(() => {
  vi.mocked(useSaintAuth).mockReturnValue({
    accessToken: "access-token",
    isAuthenticated: true,
    isLoading: false,
  } as ReturnType<typeof useSaintAuth>);
  vi.mocked(useSaintChapel).mockReturnValue({
    data: chapel,
    error: null,
    isLoading: false,
    refetch: vi.fn(),
  } as unknown as ReturnType<typeof useSaintChapel>);
});

describe("ChapelCard", () => {
  it("renders the rusaint seat number and absence count as occurrences", () => {
    render(<ChapelCard />);

    expect(screen.getByText("좌석번호")).toBeInTheDocument();
    expect(screen.getByText("J-5-5")).toBeInTheDocument();
    expect(screen.getByText("1회")).toBeInTheDocument();
    expect(screen.queryByText("1분")).not.toBeInTheDocument();
    expect(screen.queryByText(/번 더 가능/)).not.toBeInTheDocument();
  });

  it("shows remaining absences only when an allowed count is provided", () => {
    vi.mocked(useSaintChapel).mockReturnValue({
      data: { ...chapel, absenceAllowedCount: 2 },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useSaintChapel>);

    render(<ChapelCard />);

    expect(screen.getByText("1회 / 최대 2회")).toBeInTheDocument();
    expect(screen.getByText("결석 1번 더 가능")).toBeInTheDocument();
  });

  it("renders approved absence applications returned by rusaint", () => {
    render(<ChapelCard />);

    expect(screen.getByText("결석 신청 이력")).toBeInTheDocument();
    expect(screen.getByText("예비군")).toBeInTheDocument();
    expect(screen.getByText("2026.05.14 ~ 2026.05.20 · 병무관계")).toBeInTheDocument();
    expect(screen.getByText("승인")).toBeInTheDocument();
  });

  it("shows a friendly empty state when the semester has no chapel data", () => {
    vi.mocked(useSaintChapel).mockReturnValue({
      data: { ...chapel, chapelTime: "", chapelRoom: "", seatNumber: null, result: "", attendances: [], absenceApplications: [] },
      error: null,
      isLoading: false,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useSaintChapel>);

    render(<ChapelCard />);

    expect(screen.getByText("이번 학기 채플 정보가 없습니다")).toBeInTheDocument();
    expect(screen.queryByText("채플 시간")).not.toBeInTheDocument();
  });

  it("shows a retry button on a server error", () => {
    vi.mocked(useSaintChapel).mockReturnValue({
      data: undefined,
      error: new ApiError("HTTP_502", "Bad Gateway", "", 502),
      isLoading: false,
      refetch: vi.fn(),
    } as unknown as ReturnType<typeof useSaintChapel>);

    render(<ChapelCard />);

    expect(screen.getByRole("button", { name: /다시 시도/ })).toBeInTheDocument();
    expect(screen.getByText(/서버가 일시적으로 응답하지 않습니다/)).toBeInTheDocument();
  });
});
