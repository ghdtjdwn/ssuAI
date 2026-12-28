import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import PrivacyPage from "./page";

describe("PrivacyPage", () => {
  it("records the actual academic cache change without implying advance notice", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/2026년 12월 17일.*10분에서 약 1시간/)).toBeInTheDocument();
    expect(screen.getByText(/시행 7일 전에/)).toBeInTheDocument();
  });

  it("announces the chat history kept in the browser seven days ahead", () => {
    render(<PrivacyPage />);
    expect(screen.getByText(/공고일: 2026년 12월 28일 · 시행일: 2027년 1월 4일/)).toBeInTheDocument();
    expect(screen.getByText(/이용자의 브라우저에도 저장합니다/)).toBeInTheDocument();
  });

  it("states retention, overseas transfer and what is never stored", () => {
    render(<PrivacyPage />);

    expect(screen.getByRole("heading", { level: 1, name: "개인정보 처리방침" })).toBeInTheDocument();
    expect(screen.getAllByRole("cell", { name: "접속 기록" })).toHaveLength(2);
    expect(screen.getByRole("cell", { name: /u-SAINT·LMS는 마지막으로 갱신된 뒤 7일/ })).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "180일" })).toBeInTheDocument();
    expect(screen.getByText("Google LLC (Gemini API)")).toBeInTheDocument();
    expect(screen.getByRole("cell", { name: "1년" })).toBeInTheDocument();
    expect(screen.getByText(/질문 문장만 남고, 조회 결과와 답변은 남기지 않습니다/)).toBeInTheDocument();
    expect(screen.getByText("Grafana Labs (Grafana Cloud)")).toBeInTheDocument();
    expect(screen.getByText(/학번·이름이 포함된 접속 기록은 국내 서버에만 보관/)).toBeInTheDocument();
    expect(screen.getByText(/학교 시스템 비밀번호/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "seongjuice999@gmail.com" })).toHaveAttribute(
      "href",
      "mailto:seongjuice999@gmail.com",
    );
  });
});
