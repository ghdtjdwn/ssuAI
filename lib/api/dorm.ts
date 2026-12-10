import { fetchPublicJson } from "./client";
import type { WeeklyMealResponse } from "./types";

export function getDormThisWeekMeal() {
  return fetchPublicJson<WeeklyMealResponse>("/api/dorm/meals/this-week");
}

// Backend error code when the dormitory site refuses requests from server networks.
// Retrying cannot help, so the UI points to the source page instead.
export const DORM_MEAL_BLOCKED_CODE = "SOURCE_ACCESS_BLOCKED";
// The connector also fails as CONNECTOR_UNAVAILABLE when the site is unreachable; same fallback.
export function isDormMealUnavailable(code: string | undefined) {
  return code === DORM_MEAL_BLOCKED_CODE || code === "CONNECTOR_UNAVAILABLE";
}
export const DORM_MEAL_SOURCE_URL =
  "https://ssudorm.ssu.ac.kr:444/SShostel/mall_main.php?viewform=B0001_foodboard_list&board_no=1";
