const fullDate = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});
const dayName = new Intl.DateTimeFormat(undefined, { weekday: "long", timeZone: "UTC" });
const dayDate = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

export function formatWeekRange(start: string, end: string): string {
  return `${fullDate.format(noon(start))} – ${fullDate.format(noon(end))}`;
}

export function formatDayName(value: string): string {
  return dayName.format(noon(value));
}
export function formatDayDate(value: string): string {
  return dayDate.format(noon(value));
}

function noon(value: string) {
  return new Date(`${value}T12:00:00Z`);
}
