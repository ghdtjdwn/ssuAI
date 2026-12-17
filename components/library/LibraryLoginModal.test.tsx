import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { loginLibrary } from "@/lib/api/library";
import { ApiError } from "@/lib/api/types";
import { renderWithProviders } from "@/test-utils/render-with-providers";

import { LibraryLoginModal } from "./LibraryLoginModal";

vi.mock("@/lib/api/library", () => ({ loginLibrary: vi.fn() }));
vi.mock("@/lib/crypto", () => ({ encryptLibraryPassword: vi.fn(async () => "encrypted") }));
vi.mock("@/contexts/LibraryAuthContext", () => ({
  useLibraryAuth: () => ({ markCredentialsRefreshed: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  document.body.style.overflow = "";
});

describe("LibraryLoginModal", () => {
  it("uses a body portal, mobile-sized inputs, and does not autofocus on touch devices", () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));

    const { unmount } = renderWithProviders(
      <div data-testid="modal-owner" style={{ transform: "translateY(0)" }}>
        <LibraryLoginModal onClose={vi.fn()} />
      </div>,
    );

    const dialog = screen.getByRole("dialog", { name: "도서관 연동" });
    const loginId = screen.getByLabelText("학번");

    expect(screen.getByTestId("modal-owner")).not.toContainElement(dialog);
    expect(dialog.parentElement).toBe(document.body);
    expect(loginId).toHaveClass("text-base", "sm:text-sm");
    expect(loginId).not.toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");

    unmount();
    expect(document.body.style.overflow).toBe("");
  });

  it.each([
    [400, "학번과 비밀번호를 확인해주세요"],
    [401, "학번과 비밀번호를 확인해주세요"],
    [429, "도서관 서비스가 응답하지 않습니다"],
    [503, "도서관 서비스가 응답하지 않습니다"],
  ])("explains HTTP %i failures accurately", async (status, expected) => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    vi.mocked(loginLibrary).mockRejectedValueOnce(new ApiError("X", "x", "", status));
    renderWithProviders(<LibraryLoginModal onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("학번"), { target: { value: "20240001" } });
    fireEvent.change(screen.getByLabelText(/^비밀번호/), { target: { value: "pw" } });
    fireEvent.submit(screen.getByLabelText("학번").closest("form")!);

    expect(await screen.findByText(new RegExp(expected))).toBeInTheDocument();
  });

  it("says the service is not responding for a network failure", async () => {
    vi.stubGlobal("matchMedia", vi.fn(() => ({ matches: true })));
    vi.mocked(loginLibrary).mockRejectedValueOnce(new TypeError("Failed to fetch"));
    renderWithProviders(<LibraryLoginModal onClose={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("학번"), { target: { value: "20240001" } });
    fireEvent.change(screen.getByLabelText(/^비밀번호/), { target: { value: "pw" } });
    fireEvent.submit(screen.getByLabelText("학번").closest("form")!);

    await waitFor(() => expect(screen.getByText(/도서관 서비스가 응답하지 않습니다/)).toBeInTheDocument());
  });
});
