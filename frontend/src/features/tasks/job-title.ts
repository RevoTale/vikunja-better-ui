import { displayLocalTime } from "@/lib/time-format";
import { composeLocalDateTime, type LocalDateTimeParts } from "./local-date-time";

export function defaultJobStart(date: string): LocalDateTimeParts {
  return { date, time: "09:00" };
}

export function jobTitlePlaceholder(parts: LocalDateTimeParts, use12Hours: boolean): string {
  const start = composeLocalDateTime(parts);
  return start ? `Timed session · ${displayLocalTime(start, use12Hours)}` : "";
}

// Preview the exact title Vikunja will receive when the optional title is blank.
export function generatedJobTitle(parts: LocalDateTimeParts): string {
  const startLocal = composeLocalDateTime(parts);
  return startLocal
    ? `Job ${parts.date.slice(8, 10)}-${parts.date.slice(5, 7)}-${parts.date.slice(0, 4)} - ${parts.time}`
    : "";
}
