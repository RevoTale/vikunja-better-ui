type DateStyle = "short" | "full";

function formatter(style: DateStyle, timeZone?: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    ...(style === "full" ? { year: "numeric" } : {}),
    timeZone,
  });
}

const calendar = { short: formatter("short", "UTC"), full: formatter("full", "UTC") };

// A calendar day has no offset. Never shift it through the browser's timezone.
export function displayDate(date: string, style: DateStyle = "full"): string {
  return calendar[style].format(new Date(`${date}T00:00:00Z`));
}

export function displayInstantDate(
  value: Date,
  timeZone?: string,
  style: DateStyle = "full",
): string {
  return formatter(style, timeZone).format(value);
}
