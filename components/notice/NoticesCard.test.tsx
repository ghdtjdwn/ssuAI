import { screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { getNotices } from "@/lib/api/notice";
import { renderWithProviders } from "@/test-utils/render-with-providers";

import { NoticesCard } from "./NoticesCard";

vi.mock("@/lib/api/notice", () => ({ getNotices: vi.fn() }));

const NOTE = "학교 홈페이지에 연결할 수 없어 저장해 둔 목록을 보여 드려요.";

it("shows the saved-copy note above the list and links to the current notice board", async () => {
  vi.mocked(getNotices).mockResolvedValue({
    items: [
      {
        title: "수강신청 안내",
        link: "https://scatch.ssu.ac.kr/1",
        date: "2026-12-28",
        category: "학사",
        department: "학사팀",
        status: "",
      },
    ],
    currentPage: 1,
    totalPages: 1,
    note: NOTE,
  });

  renderWithProviders(<NoticesCard />);

  const note = await screen.findByText(NOTE);
  const list = screen.getByRole("list");
  expect(note.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  expect(screen.getByRole("link", { name: "공지사항 더보기" })).toHaveAttribute(
    "href",
    "https://scatch.ssu.ac.kr/%ea%b3%b5%ec%a7%80%ec%82%ac%ed%95%ad/",
  );
});
