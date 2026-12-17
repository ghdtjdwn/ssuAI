import { describe, expect, it } from "vitest";

import {
  formatCount,
  formatFixed,
  formatKoreanDate,
  formatSaintTermCode,
  formatSeoulAcademicTermLabel,
  formatTermName,
} from "@/lib/utils";

describe("formatSaintTermCode", () => {
  it("maps the u-SAINT term code to the term name", () => {
    expect([1, 2, 3, 4].map(formatSaintTermCode)).toEqual([
      "1학기",
      "여름학기",
      "2학기",
      "겨울학기",
    ]);
    expect(formatSaintTermCode(9)).toBe("9학기");
  });
});

describe("formatTermName", () => {
  it("never repeats 학기 whatever shape the term has", () => {
    expect(formatTermName("1학기")).toBe("1학기");
    expect(formatTermName("여름학기")).toBe("여름학기");
    expect(formatTermName("1")).toBe("1학기");
    expect(formatTermName(" 2학기 ")).toBe("2학기");
  });
});

describe("formatSeoulAcademicTermLabel", () => {
  it("uses Seoul time for the date and academic term", () => {
    expect(formatSeoulAcademicTermLabel(new Date("2026-06-30T15:30:00Z"))).toBe(
      "7월 1일 수요일 · 2026 여름학기",
    );
    expect(formatSeoulAcademicTermLabel(new Date("2026-12-31T15:30:00Z"))).toBe(
      "1월 1일 금요일 · 2026 겨울학기",
    );
  });

  // Instants are UTC; the label follows the Seoul (UTC+9) calendar date.
  it.each([
    ["2026-03-01T03:00:00Z", "2026 1학기"],
    ["2026-06-30T03:00:00Z", "2026 1학기"],
    ["2026-07-01T03:00:00Z", "2026 여름학기"],
    ["2026-08-31T03:00:00Z", "2026 여름학기"],
    ["2026-09-01T03:00:00Z", "2026 2학기"],
    ["2026-12-31T14:59:00Z", "2026 2학기"],
    ["2026-12-31T15:00:00Z", "2026 겨울학기"],
    ["2027-02-28T14:59:00Z", "2026 겨울학기"],
    ["2027-02-28T15:00:00Z", "2027 1학기"],
  ])("labels %s as %s", (instant, term) => {
    expect(formatSeoulAcademicTermLabel(new Date(instant)).split(" · ")[1]).toBe(term);
  });
});

describe("formatFixed", () => {
  it("formats a finite number to fixed digits", () => {
    expect(formatFixed(3.456)).toBe("3.46");
    expect(formatFixed(4, 1)).toBe("4.0");
  });

  it("renders a dash for null/undefined/NaN instead of throwing", () => {
    // The saint wire type says gpa is non-null, but u-SAINT can omit it
    // (P/F-only term). A raw .toFixed() on null throws and blanks the page.
    expect(formatFixed(null)).toBe("—");
    expect(formatFixed(undefined)).toBe("—");
    expect(formatFixed(Number.NaN)).toBe("—");
    expect(formatFixed(null, 2, "-")).toBe("-");
  });
});

describe("formatCount", () => {
  it("formats a finite number with thousands separators", () => {
    expect(formatCount(1234567)).toBe("1,234,567");
  });

  it("renders a dash for null/undefined instead of throwing", () => {
    expect(formatCount(null)).toBe("—");
    expect(formatCount(undefined)).toBe("—");
  });
});

describe("formatKoreanDate", () => {
  it("formats valid YYYY-MM-DD date string", () => {
    expect(formatKoreanDate("2026-05-15")).toContain("5월 15일");
  });

  it("returns fallback for invalid/null date inputs instead of throwing RangeError", () => {
    expect(formatKoreanDate(null)).toBe("—");
    expect(formatKoreanDate(undefined)).toBe("—");
    expect(formatKoreanDate("invalid-date")).toBe("—");
    expect(formatKoreanDate("", "N/A")).toBe("N/A");
  });
});
