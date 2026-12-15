import { Link, useLocation } from "@tanstack/react-router";
import {
  BriefcaseBusiness,
  CalendarDays,
  ChartNoAxesColumnIncreasing,
  ChartSpline,
  ChevronRight,
  History,
  Repeat2,
  TimerOff,
} from "lucide-react";

const sections = [
  {
    title: "Planning",
    items: [
      {
        to: "/plan",
        search: { period: "month", project: "all", page: 1 },
        label: "This month",
        description: "Planned finishes and deadlines by the end of this month.",
        icon: CalendarDays,
      },
      {
        to: "/plan",
        search: { period: "year", project: "all", page: 1 },
        label: "This year",
        description: "Keep longer plans and yearly commitments in view.",
        icon: CalendarDays,
      },
      {
        to: "/plan",
        search: { period: "custom", project: "all", page: 1 },
        label: "Custom period",
        description: "Choose any date range, with project, label, and priority filters.",
        icon: CalendarDays,
      },
    ],
  },
  {
    title: "Task views",
    items: [
      {
        to: "/recurring",
        label: "Recurring",
        description: "Your daily, weekly, and monthly routines in one place.",
        icon: Repeat2,
      },
      {
        to: "/jobs",
        label: "Timed sessions",
        description: "Timed work with a start, duration, and extra time to finish.",
        icon: BriefcaseBusiness,
      },
      {
        to: "/unscheduled",
        label: "Long term",
        description: "Tasks due more than seven days from now or with no deadline.",
        icon: TimerOff,
      },
    ],
  },
  {
    title: "History & activity",
    items: [
      {
        to: "/history",
        label: "History",
        description: "Recently completed tasks and recurrence snapshots.",
        icon: History,
      },
      {
        to: "/activity",
        label: "Last 14 days",
        description: "Daily completions, priority mix, and on-time performance.",
        icon: ChartNoAxesColumnIncreasing,
      },
      {
        to: "/all-time-activity",
        label: "All-time activity",
        description: "Weekly completion and on-time trends across available history.",
        icon: ChartSpline,
      },
    ],
  },
] as const;

export function MorePage() {
  return (
    <section className="mx-auto max-w-3xl space-y-5">
      <header>
        <h1 className="page-title">More</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Focused task views and activity insights.
        </p>
      </header>
      <MoreViews />
    </section>
  );
}

// The cached public HTML lacks the private document's CSP nonce and media rules.
export function needsPrivateDocument() {
  return typeof document !== "undefined" && !!document.getElementById("public-page-config");
}

export function MoreViews({ sidebar = false }: { sidebar?: boolean }) {
  const { pathname, searchStr } = useLocation();
  const period = new URLSearchParams(searchStr).get("period");
  return (
    <nav aria-label="More views" className="space-y-4">
      {sections.map((group) => (
        <div key={group.title}>
          <h2 className="mb-1.5 px-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {group.title}
          </h2>
          <div className={sidebar ? "grid gap-0.5" : "overflow-hidden rounded-lg border bg-card"}>
            {group.items.map(({ to, label, description, icon: Icon, ...view }) => {
              const active =
                to === pathname && (!("search" in view) || view.search.period === period);
              return (
                <Link
                  key={label}
                  to={to}
                  reloadDocument={
                    to !== "/activity" && to !== "/all-time-activity" && needsPrivateDocument()
                  }
                  {...view}
                  aria-current={active ? "page" : undefined}
                  className={
                    sidebar
                      ? "flex min-h-9 items-center gap-3 rounded-md px-3 text-sm text-muted-foreground hover:bg-sidebar-accent aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
                      : "flex min-h-14 items-center gap-3 border-b px-3 py-2 last:border-b-0 hover:bg-muted/60"
                  }
                >
                  <Icon className="size-4 shrink-0" aria-hidden="true" />
                  <span className="min-w-0">
                    {label}
                    {!sidebar && (
                      <span className="block text-xs text-muted-foreground">{description}</span>
                    )}
                  </span>
                  {!sidebar && (
                    <ChevronRight className="ml-auto size-4 shrink-0" aria-hidden="true" />
                  )}
                </Link>
              );
            })}
          </div>
        </div>
      ))}
    </nav>
  );
}
