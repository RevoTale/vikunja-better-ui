import { displayDate } from "@/lib/display-date";

const dayName = new Intl.DateTimeFormat("en-GB", { weekday: "long", timeZone: "UTC" });

export function formatWeekRange(start: string, end: string): string {
  return `${displayDate(start)} – ${displayDate(end)}`;
}

export function formatDayName(value: string): string {
  return dayName.format(new Date(`${value}T12:00:00Z`));
}

export function formatDayDate(value: string): string {
  return displayDate(value, "short");
}
