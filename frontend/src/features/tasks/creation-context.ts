import { creationDate, creationProjectID } from "@/app/route-search";
import { parseTaskPriority } from "./task-priority";

export function creationContext(pathname: string, search: string) {
  if (!/^\/(today|week|active|plan|recurring|jobs|unscheduled|history)$/.test(pathname)) return {};
  const parameters = new URLSearchParams(search);
  const project = creationProjectID(parameters.get("project"));
  const label = ["/today", "/unscheduled", "/active", "/plan", "/recurring"].includes(pathname)
    ? creationProjectID(parameters.get("label"))
    : undefined;
  const date = selectedDay(pathname, parameters);
  const priority = ["/today", "/unscheduled", "/jobs", "/active", "/plan", "/recurring"].includes(
    pathname,
  )
    ? parseTaskPriority(parameters.get("priority"))
    : undefined;
  return {
    ...(project ? { project } : {}),
    ...(label ? { label } : {}),
    ...(date ? { date } : {}),
    ...(priority ? { priority } : {}),
  };
}

function selectedDay(pathname: string, parameters: URLSearchParams) {
  if (pathname === "/today") return creationDate(parameters.get("date"));
  if (pathname === "/week" && parameters.get("view") === "day")
    return creationDate(parameters.get("week"));
  return undefined;
}

export function creationContextFromReturnTo(returnTo: string) {
  const url = new URL(returnTo, "https://app.invalid");
  return creationContext(url.pathname, url.search);
}
