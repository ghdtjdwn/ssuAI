import { afterEach, describe, expect, it, vi } from "vitest";

import { useTodayMeal } from "./useTodayMeal";

vi.mock("@tanstack/react-query", () => ({ useQuery: (options: unknown) => options }));
vi.mock("@/lib/utils", () => ({ millisecondsUntilNextSeoulMidnight: () => 1_000 }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe("useTodayMeal", () => {
  it("spreads the midnight refetch over up to two minutes", () => {
    const options = useTodayMeal() as unknown as { refetchInterval: () => number };

    vi.spyOn(Math, "random").mockReturnValue(0);
    expect(options.refetchInterval()).toBe(1_000);
    vi.spyOn(Math, "random").mockReturnValue(0.999);
    expect(options.refetchInterval()).toBeCloseTo(1_000 + 119_880);
  });
});
