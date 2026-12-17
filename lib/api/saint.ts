import { fetchJson } from "./client";
import type {
  ChapelInfo,
  GradesResponse,
  GraduationStatus,
  ScheduleEntry,
  ScheduleResponse,
  ScholarshipEntry,
} from "./types";

function authHeader(token: string) {
  return { Authorization: `Bearer ${token}` };
}

/** Backend timetable row: one course grouped across its weekly meeting slots. */
interface CourseScheduleWire {
  course: string;
  professor: string;
  meetings: {
    dayOfWeek: number;
    dayLabel: string;
    period: number | null;
    timeRange: string;
    room: string | null;
  }[];
}

type ScheduleWire = Omit<ScheduleResponse, "terms"> & {
  terms: { year: number; term: number; entries: CourseScheduleWire[] }[];
};

/** Flattens grouped courses into one entry per weekly meeting, the shape every view renders. */
export function flattenSchedule(wire: ScheduleWire): ScheduleResponse {
  return {
    ...wire,
    terms: (wire.terms ?? []).map((term) => ({
      ...term,
      entries: (term.entries ?? []).flatMap((course) =>
        (course.meetings ?? []).map(
          (meeting): ScheduleEntry => ({
            dayOfWeek: meeting.dayOfWeek,
            dayLabel: meeting.dayLabel,
            // Unparseable time ranges have no period; sort them after the numbered ones.
            period: meeting.period ?? 99,
            timeRange: meeting.timeRange,
            course: course.course,
            professor: course.professor,
            room: meeting.room ?? "",
          }),
        ),
      ),
    })),
  };
}

export async function getSaintSchedule(accessToken: string) {
  const wire = await fetchJson<ScheduleWire>("/api/saint/schedule", {
    headers: authHeader(accessToken),
  });
  return flattenSchedule(wire);
}

export function getSaintGrades(accessToken: string) {
  return fetchJson<GradesResponse>("/api/saint/grades", {
    headers: authHeader(accessToken),
  });
}

/** True when the payload carries any chapel info; false for null or an empty "no data this semester" payload. */
export function hasChapelData(chapel: ChapelInfo | null | undefined): chapel is ChapelInfo {
  return (
    !!chapel &&
    chapel.available !== false &&
    ((chapel.attendances?.length ?? 0) > 0 ||
      !!chapel.chapelTime ||
      !!chapel.chapelRoom ||
      !!chapel.seatNumber ||
      (chapel.absenceApplications?.length ?? 0) > 0)
  );
}

export function getSaintChapel(accessToken: string, year?: number, semester?: string) {
  const params = new URLSearchParams();
  if (year) params.set("year", String(year));
  if (semester) params.set("semester", semester);
  // URLSearchParams.size is missing before Safari 17.
  const query = params.toString() ? `?${params}` : "";
  return fetchJson<ChapelInfo>(`/api/saint/chapel${query}`, {
    headers: authHeader(accessToken),
  });
}

export function getSaintGraduation(accessToken: string) {
  return fetchJson<GraduationStatus>("/api/saint/graduation", {
    headers: authHeader(accessToken),
  });
}

export function getSaintScholarships(accessToken: string, year?: number) {
  const query = year ? `?year=${year}` : "";
  return fetchJson<ScholarshipEntry[]>(`/api/saint/scholarships${query}`, {
    headers: authHeader(accessToken),
  });
}
