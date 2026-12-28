import { describe, expect, it } from "vitest";

import { noUpcomingDeadlineText } from "./DeadlineWidget";

describe("noUpcomingDeadlineText", () => {
  it("reports unsubmitted work that has no upcoming deadline", () => {
    expect(noUpcomingDeadlineText(2)).toBe("마감일이 없거나 지난 미제출 과제가 2건 있어요");
    expect(noUpcomingDeadlineText(0)).toBe("미제출 과제가 없어요");
  });
});
