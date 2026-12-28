"use client";

import { useQuery } from "@tanstack/react-query";

import { getAcademicCalendar } from "@/lib/api/calendar";
import { getSeoulDateString } from "@/lib/utils";

/** The backend answers one calendar year, so around New Year the neighbouring year is added. */
async function getCurrentAcademicCalendar() {
  const [year, month] = getSeoulDateString().split("-").map(Number);
  const neighbourYear = month === 12 ? year + 1 : month === 1 ? year - 1 : null;
  const [current, neighbour] = await Promise.all([
    getAcademicCalendar(),
    neighbourYear ? getAcademicCalendar(neighbourYear).catch(() => null) : null,
  ]);
  return neighbour ? { ...current, events: [...current.events, ...neighbour.events] } : current;
}

/**
 * Public academic calendar. Changes rarely (published once per year), so it is
 * cached aggressively. `year` omitted → the backend uses the current KST year,
 * plus the next year in December and the previous year in January.
 */
export function useAcademicCalendar(year?: number) {
  return useQuery({
    queryKey: ["academic-calendar", year ?? "current"],
    queryFn: () => (year ? getAcademicCalendar(year) : getCurrentAcademicCalendar()),
    staleTime: 12 * 60 * 60 * 1000,
  });
}
