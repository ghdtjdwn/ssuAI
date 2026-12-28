import { expect, it } from "vitest";

import { latestTwo } from "./ScholarshipWidget";

it("orders awards of one year by when the term runs, not by its name", () => {
  const award = (semester: string, name: string) => ({
    year: 2025,
    semester,
    name,
    receivedAmount: 1,
    receiveType: "",
    status: "",
  });
  const summer = award("여름학기", "여름");
  const fallA = award("2학기", "가을 A");
  const fallB = award("2학기", "가을 B");

  expect(latestTwo([summer, fallA, fallB])).toEqual([fallA, fallB]);
});
