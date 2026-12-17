import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/** crypto.randomUUID when available, with a non-crypto fallback for older/SSR contexts. */
export function safeRandomId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const seoulDatePartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Seoul",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const koreanLongDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  weekday: "short",
});

const koreanShortDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
  weekday: "short",
});

const koreanHeaderDateFormatter = new Intl.DateTimeFormat("ko-KR", {
  timeZone: "Asia/Seoul",
  month: "long",
  day: "numeric",
  weekday: "long",
});

export function millisecondsUntilNextSeoulMidnight(now = new Date()) {
  const parts = seoulDatePartsFormatter.formatToParts(now);
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  const nextSeoulMidnightUtc = Date.UTC(year, month - 1, day + 1, -9, 0, 0);

  return Math.max(nextSeoulMidnightUtc - now.getTime(), 60_000);
}

export function formatKoreanDate(date: string | null | undefined, fallback = "—") {
  if (!date || typeof date !== "string") return fallback;
  const d = new Date(`${date}T00:00:00+09:00`);
  return Number.isNaN(d.getTime()) ? fallback : koreanLongDateFormatter.format(d);
}

export function formatShortKoreanDate(date: string | null | undefined, fallback = "—") {
  if (!date || typeof date !== "string") return fallback;
  const d = new Date(`${date}T00:00:00+09:00`);
  return Number.isNaN(d.getTime()) ? fallback : koreanShortDateFormatter.format(d);
}

export function getSeoulDateString(now = new Date()) {
  return seoulDatePartsFormatter.format(now);
}

/** Format the app-shell date using Seoul time, independent of server/browser timezone. */
export function formatSeoulAcademicTermLabel(now = new Date()) {
  const [yearPart, monthPart] = getSeoulDateString(now).split("-");
  const year = Number(yearPart);
  const month = Number(monthPart);
  const term =
    month >= 3 && month <= 6
      ? "1학기"
      : month >= 7 && month <= 8
        ? "여름학기"
        : month >= 9 && month <= 12
          ? "2학기"
          : "겨울학기";

  // January–February is the winter session of the academic year that began the previous March.
  const academicYear = month <= 2 ? year - 1 : year;
  return `${koreanHeaderDateFormatter.format(now)} · ${academicYear} ${term}`;
}

const SAINT_TERM_NAMES = ["1학기", "여름학기", "2학기", "겨울학기"];

/** u-SAINT schedule term code (1 봄, 2 여름, 3 가을, 4 겨울) → the term's Korean name. */
export function formatSaintTermCode(term: number) {
  return SAINT_TERM_NAMES[term - 1] ?? `${term}학기`;
}

/** Grade-history terms already arrive named ("1학기", "여름학기"); add 학기 only when it is missing. */
export function formatTermName(term: string) {
  const name = term.trim();
  return name.endsWith("학기") ? name : `${name}학기`;
}

export function normalizeSearchQuery(query: string) {
  return query.trim().toLowerCase();
}

/**
 * Format a numeric field defensively. The saint/scholarship wire types declare
 * these fields non-null, but u-SAINT occasionally omits one (e.g. a P/F-only
 * term with no GPA, an awarded-but-undisbursed scholarship). A raw
 * `value.toFixed()` / `value.toLocaleString()` on the resulting null throws and,
 * without a boundary, blanks the whole page — so render a dash instead.
 */
export function formatFixed(value: number | null | undefined, digits = 2, fallback = "—") {
  return typeof value === "number" && Number.isFinite(value) ? value.toFixed(digits) : fallback;
}

export function formatCount(value: number | null | undefined, fallback = "—") {
  return typeof value === "number" && Number.isFinite(value)
    ? value.toLocaleString()
    : fallback;
}

export function mealTypeLabel(type: string) {
  switch (type) {
    case "ALL_DAY":
      return "상시";
    case "BREAKFAST":
      return "아침";
    case "LUNCH":
      return "점심";
    case "DINNER":
      return "저녁";
    default:
      return type;
  }
}
