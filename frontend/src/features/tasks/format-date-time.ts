import { displayInstantDate } from "@/lib/display-date";
import { displayTime } from "@/lib/time-format";

export function formatDateTime(
  value: string,
  withTime: boolean,
  timeZone: string,
  use12HourTime = false,
): string {
  const instant = new Date(value);
  const date = displayInstantDate(instant, timeZone);
  return withTime ? `${date}, ${displayTime(instant, timeZone, use12HourTime)}` : date;
}
