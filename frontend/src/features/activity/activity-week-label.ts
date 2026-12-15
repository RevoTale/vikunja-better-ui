import { displayDate } from "@/lib/display-date";

export function activityWeekLabel(start: string) {
  const last = new Date(`${start}T00:00:00Z`);
  last.setUTCDate(last.getUTCDate() + 6);
  const end = last.toISOString().slice(0, 10);
  return {
    start: displayDate(start, "short"),
    end: displayDate(end, "short"),
    endDate: end,
    range: `${displayDate(start)} – ${displayDate(end)}`,
  };
}
