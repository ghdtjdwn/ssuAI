import { describe, expect, it } from "vitest";

import { flattenSchedule } from "./saint";

describe("flattenSchedule", () => {
  it("expands each grouped course into one entry per weekly meeting", () => {
    const result = flattenSchedule({
      enrollmentYear: 2022,
      currentYear: 2026,
      currentTerm: 3,
      terms: [
        {
          year: 2026,
          term: 3,
          entries: [
            {
              course: "자료구조",
              professor: "김교수",
              meetings: [
                { dayOfWeek: 1, dayLabel: "월", period: 2, timeRange: "10:30-11:45", room: "정보관 201" },
                { dayOfWeek: 3, dayLabel: "수", period: null, timeRange: "", room: null },
              ],
            },
          ],
        },
      ],
    });

    expect(result.terms[0].entries).toEqual([
      { dayOfWeek: 1, dayLabel: "월", period: 2, timeRange: "10:30-11:45", course: "자료구조", professor: "김교수", room: "정보관 201" },
      { dayOfWeek: 3, dayLabel: "수", period: 99, timeRange: "", course: "자료구조", professor: "김교수", room: "" },
    ]);
  });

  it("orders a day by start time even when a class has no period number", () => {
    const meeting = (period: number | null, timeRange: string) => ({
      dayOfWeek: 1,
      dayLabel: "월",
      period,
      timeRange,
      room: null,
    });
    const result = flattenSchedule({
      enrollmentYear: 2022,
      currentYear: 2026,
      currentTerm: 3,
      terms: [
        {
          year: 2026,
          term: 3,
          entries: [
            { course: "미정", professor: "", meetings: [meeting(null, "")] },
            { course: "오후", professor: "", meetings: [meeting(7, "15:00-16:15")] },
            { course: "점심", professor: "", meetings: [meeting(null, "13:00-13:50")] },
          ],
        },
      ],
    });

    expect(result.terms[0].entries.map((e) => e.course)).toEqual(["점심", "오후", "미정"]);
  });
});
