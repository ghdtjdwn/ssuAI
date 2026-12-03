import { describe, expect, it } from "vitest";

import { followUpSuggestions } from "./followUps";

describe("followUpSuggestions", () => {
  it("leads with the topic of the last question and skips questions already asked", () => {
    const result = followUpSuggestions(
      "도서관 5층 빈 자리 있어?",
      "숭실멀티라운지에 96석 남았어요.",
      ["창가 자리로 추천해줘"],
    );

    expect(result).toHaveLength(4);
    expect(result[0]).toBe("지금 가장 여유 있는 열람실은 어디야?");
    expect(result).not.toContain("창가 자리로 추천해줘");
  });

  it("falls back to general questions when the topic is unknown", () => {
    expect(followUpSuggestions("안녕", "안녕하세요!", [])).toEqual([
      "오늘 학식 뭐야?",
      "도서관 빈 자리 있어?",
      "이번 주 마감인 과제 있어?",
      "오늘 수업 뭐 있어?",
    ]);
  });
});
