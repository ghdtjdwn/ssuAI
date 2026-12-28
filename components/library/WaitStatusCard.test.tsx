import { fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";

import { ToastProvider } from "@/components/ui/toast";
import { cancelWait, getCurrentWait, type LibraryReservationIntentView } from "@/lib/api/library";
import { renderWithProviders } from "@/test-utils/render-with-providers";

import { WaitStatusCard } from "./WaitStatusCard";

vi.mock("@/lib/api/library", () => ({
  cancelWait: vi.fn(),
  confirmReservation: vi.fn(),
  getCurrentWait: vi.fn(),
  registerWait: vi.fn(),
}));

function intent(overrides: Partial<LibraryReservationIntentView>): LibraryReservationIntentView {
  return {
    id: 1,
    status: "WAITING_FOR_SEAT",
    preferredFloor: null,
    preferredRoomIds: null,
    seatAttributes: null,
    targetSeatId: null,
    attemptCount: 1,
    nextAttemptAt: "2026-06-13T00:00:00Z",
    expiresAt: "2026-06-13T01:00:00Z",
    completedAt: null,
    outcomeCode: null,
    outcomeMessage: null,
    ...overrides,
  };
}

function renderCard() {
  renderWithProviders(
    <ToastProvider>
      <WaitStatusCard />
    </ToastProvider>,
  );
}

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

beforeEach(() => {
  vi.mocked(getCurrentWait).mockReset();
  vi.mocked(cancelWait).mockReset();
});

it.each([
  ["CANCELLED", /좌석 대기를 취소했어요/],
  ["RESERVING", /취소하지 못했어요/],
])("reports the real outcome when cancelling returns %s", async (status, message) => {
  vi.mocked(getCurrentWait).mockResolvedValue(intent({ status: "RESERVING" }));
  vi.mocked(cancelWait).mockResolvedValue(intent({ status }));
  renderCard();

  fireEvent.click(await screen.findByRole("button", { name: "대기 취소" }));

  expect(await screen.findByText(message)).toBeInTheDocument();
});

it("shows a just-finished reservation without an expiry time", async () => {
  vi.mocked(getCurrentWait).mockResolvedValue(
    intent({ status: "SUCCEEDED", completedAt: hoursAgo(1) }),
  );
  renderCard();

  expect(await screen.findByText("예약 완료")).toBeInTheDocument();
  expect(screen.queryByText(/만료/)).not.toBeInTheDocument();
});

it("hides a reservation that finished days ago", async () => {
  vi.mocked(getCurrentWait).mockResolvedValue(
    intent({ status: "SUCCEEDED", completedAt: hoursAgo(48) }),
  );
  renderCard();

  expect(screen.getByText("내 좌석 · 대기 상태")).toBeInTheDocument();
  await waitFor(() => expect(screen.queryByText("내 좌석 · 대기 상태")).not.toBeInTheDocument());
});
