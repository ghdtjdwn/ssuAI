import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { MessageBubble } from "@/components/chat/MessageBubble";

describe("MessageBubble emphasis", () => {
  it("shows **bold** answer text as emphasis without the asterisks", () => {
    render(<MessageBubble role="assistant" content="지금 **스터디존(B1)**에 149석 남았어요." />);

    expect(screen.getByText("스터디존(B1)").tagName).toBe("STRONG");
    expect(screen.queryByText(/\*\*/)).not.toBeInTheDocument();
  });
});

describe("MessageBubble links", () => {
  const downloadUrl =
    "https://ssumcp.duckdns.org/api/lms/exports/job-1/download?token=test-token";

  it("renders an assistant Markdown download link as a clickable action", () => {
    render(
      <MessageBubble
        role="assistant"
        content={`준비됐어요.\n\n[강의 파일 다운로드](${downloadUrl})`}
      />,
    );

    const link = screen.getByRole("link", {
      name: "강의 파일 다운로드 (새 탭에서 열림)",
    });
    expect(link).toHaveAttribute("href", downloadUrl);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
    expect(link).toHaveAttribute("data-download-action", "lms-export");
    expect(screen.queryByText(downloadUrl)).not.toBeInTheDocument();
  });

  it("turns a bare LMS export URL into the same download action", () => {
    render(<MessageBubble role="assistant" content={`여기에서 받으세요: ${downloadUrl}`} />);

    expect(
      screen.getByRole("link", {
        name: "강의 파일 다운로드 (새 탭에서 열림)",
      }),
    ).toHaveAttribute("href", downloadUrl);
  });

  it.each([
    ["https://scatch.ssu.ac.kr/foo에서 확인하세요", "https://scatch.ssu.ac.kr/foo", "에서 확인하세요"],
    ["https://lib.ssu.ac.kr입니다.", "https://lib.ssu.ac.kr/", "입니다."],
    ["**https://lib.ssu.ac.kr/a**", "https://lib.ssu.ac.kr/a", "**"],
    ["**https://lib.ssu.ac.kr/a**에서", "https://lib.ssu.ac.kr/a", "**에서"],
    ["(https://lib.ssu.ac.kr/a)에서는", "https://lib.ssu.ac.kr/a", ")에서는"],
    ["https://lib.ssu.ac.kr/a와", "https://lib.ssu.ac.kr/a", "와"],
    // Soongsil pages have raw Hangul paths; those must stay whole.
    ["https://ssu.ac.kr/학사/학사일정/", encodeURI("https://ssu.ac.kr/학사/학사일정/"), ""],
    ["https://ssu.ac.kr/학사/2026-1학기", encodeURI("https://ssu.ac.kr/학사/2026-1학기"), ""],
  ])("links only the address in %s", (content, href, textAfter) => {
    const { container } = render(<MessageBubble role="assistant" content={content} />);

    expect(screen.getByRole("link")).toHaveAttribute("href", href);
    expect(container.textContent).toContain(`열기${textAfter}`);
  });

  it("does not activate unsafe or user-authored links", () => {
    const { rerender } = render(
      <MessageBubble role="assistant" content="[열기](javascript:alert(1))" />,
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();

    rerender(
      <MessageBubble role="user" content={`[강의 파일 다운로드](${downloadUrl})`} />,
    );
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("does not brand a lookalike origin as an LMS download action", () => {
    const lookalikeUrl =
      "https://evil.example/api/lms/exports/job-1/download?token=test-token";
    const { rerender } = render(
      <MessageBubble
        role="assistant"
        content={`[강의 파일 다운로드](${lookalikeUrl})`}
      />,
    );

    const link = screen.getByRole("link", {
      name: "강의 파일 다운로드 (evil.example) (새 탭에서 열림)",
    });
    expect(link).toHaveAttribute("href", lookalikeUrl);
    expect(link).not.toHaveAttribute("data-download-action");

    const insecureUrl =
      "http://ssumcp.duckdns.org/api/lms/exports/job-1/download?token=test-token";
    rerender(<MessageBubble role="assistant" content={`[다운로드](${insecureUrl})`} />);
    const insecureLink = screen.getByRole("link", {
      name: "다운로드 (ssumcp.duckdns.org) (새 탭에서 열림)",
    });
    expect(insecureLink).not.toHaveAttribute("data-download-action");
  });
});

describe("MessageBubble tables", () => {
  const table = [
    "남은 요건이에요.",
    "",
    "| 항목 | 현재 / 기준 | 남은 것 |",
    "|---|---|---|",
    "| 졸업학점 | 123 / 133 | **10학점** |",
    "| 안내 | [학사 공지](https://ssu.ac.kr/notice) | - |",
    "",
    "더 궁금한 점이 있나요?",
  ].join("\n");

  it("renders a Markdown table as a real table with inline formatting in its cells", () => {
    render(<MessageBubble role="assistant" content={table} />);

    expect(
      screen.getAllByRole("columnheader").map((header) => header.textContent),
    ).toEqual(["항목", "현재 / 기준", "남은 것"]);
    const rows = screen.getAllByRole("row");
    expect(rows).toHaveLength(3);
    expect(within(rows[1]).getByText("10학점").tagName).toBe("STRONG");
    expect(within(rows[2]).getByRole("link")).toHaveAttribute("href", "https://ssu.ac.kr/notice");
    expect(screen.getByRole("region", { name: "표" })).toHaveAttribute("tabindex", "0");
    expect(screen.getByText("남은 요건이에요.").tagName).toBe("P");
    expect(screen.getByText("더 궁금한 점이 있나요?").tagName).toBe("P");
    expect(screen.queryByText(/\|/)).not.toBeInTheDocument();
  });

  it("keeps a streaming header as text until its separator line arrives", () => {
    const { rerender } = render(<MessageBubble role="assistant" content="| 항목 | 현재" />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getByText("| 항목 | 현재")).toBeInTheDocument();

    rerender(
      <MessageBubble role="assistant" content={"| 항목 | 현재 |\n|---|---|\n| 졸업학점 | 12"} />,
    );
    expect(screen.getAllByRole("columnheader")).toHaveLength(2);
    // The half-received row fills only the cells it has; the missing one stays empty.
    expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["졸업학점", "12"]);

    rerender(
      <MessageBubble role="assistant" content={"| 항목 | 현재 |\n|---|---|\n| 졸업학점 |"} />,
    );
    expect(screen.getAllByRole("cell").map((cell) => cell.textContent)).toEqual(["졸업학점", ""]);
  });

  it("shows a Markdown heading as a bold line without the hash marks", () => {
    render(<MessageBubble role="assistant" content={"## 성적 **장학금** 조건\n본문 #1 그대로"} />);

    expect(screen.getByText("성적 장학금 조건").tagName).toBe("STRONG");
    expect(screen.getByText(/본문 #1 그대로/)).toBeInTheDocument();
  });

  it("leaves a user message with pipes as plain text", () => {
    render(<MessageBubble role="user" content={"| a |\n|---|\n| b |"} />);

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});
