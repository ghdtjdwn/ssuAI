import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/toast";
import { ApiError } from "@/lib/api/types";

import LibraryPage from "./page";

const { registerWait } = vi.hoisted(() => ({ registerWait: vi.fn() }));

vi.mock("@/contexts/LibraryAuthContext", () => ({
  useLibraryAuth: () => ({ isConnected: true }),
}));
vi.mock("@/hooks/useLibraryReservation", () => ({
  isLibraryAuthError: () => false,
  useRegisterWait: () => ({ mutateAsync: registerWait, isPending: false }),
}));
vi.mock("@/hooks/useLibrarySeatSse", () => ({ useLibrarySeatSse: vi.fn() }));
vi.mock("@/hooks/useLibrarySeatStatus", () => ({
  useLibrarySeatStatus: (floor: number) => ({
    data: {
      floor,
      floorLabel: `${floor}층`,
      zones: [{ label: `열람실 ${floor}`, total: 10, available: 0, seatIds: [], seats: [] }],
    },
    error: null,
    isLoading: false,
    refetch: vi.fn(),
  }),
}));
vi.mock("@/components/library/LibraryBookSearchCard", () => ({ LibraryBookSearchCard: () => null }));
vi.mock("@/components/library/LibraryLoansCard", () => ({ LibraryLoansCard: () => null }));
vi.mock("@/components/library/SeatRecommendationPanel", () => ({
  SeatRecommendationPanel: () => null,
}));
vi.mock("@/components/library/WaitStatusCard", () => ({ WaitStatusCard: () => null }));

it("tells the student to cancel the active wait instead of trying again later", async () => {
  registerWait.mockRejectedValue(new ApiError("ACTIVE_WAIT_EXISTS", "exists", "trace", 409));
  render(
    <ToastProvider>
      <LibraryPage />
    </ToastProvider>,
  );

  fireEvent.click(screen.getByRole("button", { name: /열람실 5/ }));
  fireEvent.click(screen.getByRole("button", { name: /좌석 대기 등록/ }));

  expect(
    await screen.findByText("이미 등록한 좌석 대기가 있어요. 아래에서 취소한 뒤 다시 등록해 주세요."),
  ).toBeInTheDocument();
});
