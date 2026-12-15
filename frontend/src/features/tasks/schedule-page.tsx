import { useLocation } from "@tanstack/react-router";
import { CalendarDays, ChevronLeft, ChevronRight, List } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { AppSelect } from "@/components/app-select";
import { LoadFailure } from "@/components/load-failure";
import { LoadingPlaceholder } from "@/components/loading-placeholder";
import { Button } from "@/components/ui/button";
import { IssueList, ListSettingsError } from "./list-state";
import { ScheduleGrid, ScheduleLegend } from "./schedule-grid";
import { ScheduleLoading } from "./schedule-loading";
import { localClock, scheduleDay } from "./schedule-model";
import { type WeekPageProps as Props, useWeekData } from "./use-week-data";
import { formatDayDate, formatDayName, formatWeekRange } from "./week-date-format";
import { shiftLocalDate } from "./week-search";

function useScheduleClock(timezone: string | undefined) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);
  const clock = useMemo(() => localClock(timezone ?? "UTC"), [timezone]);
  const current = timezone ? clock(new Date(now).toISOString()) : undefined;
  return { now, current, clock };
}

function ScheduleNavigation({
  search,
  setSearch,
  selected,
}: { selected: string | undefined } & Props) {
  const single = search.view === "day";
  const shift = (delta: number) =>
    selected && setSearch({ ...search, week: shiftLocalDate(selected, delta * (single ? 1 : 7)) });
  return (
    <nav className="sc-nav" aria-label="Schedule navigation">
      <div className="flex items-center gap-1">
        <Button
          size="icon"
          variant="outline"
          aria-label={single ? "Previous day" : "Previous week"}
          disabled={!selected}
          onClick={() => shift(-1)}
        >
          <ChevronLeft />
        </Button>
        <Button
          variant="outline"
          onClick={() => setSearch({ project: search.project, view: single ? "day" : "schedule" })}
        >
          Today
        </Button>
        <Button
          size="icon"
          variant="outline"
          aria-label={single ? "Next day" : "Next week"}
          disabled={!selected}
          onClick={() => shift(1)}
        >
          <ChevronRight />
        </Button>
      </div>
      <ScheduleViews search={search} setSearch={setSearch} />
    </nav>
  );
}

export function ScheduleViews({ search, setSearch }: Props) {
  return (
    <div className="flex gap-1 rounded-lg bg-muted p-1">
      {(["day", "schedule", "list"] as const).map((view) => (
        <Button
          key={view}
          size="sm"
          variant={search.view === view ? "secondary" : "ghost"}
          aria-pressed={search.view === view}
          onClick={() => setSearch({ ...search, view })}
        >
          {view === "schedule" && <CalendarDays />}
          {view === "list" && <List />}
          {view === "day" ? "Day" : view === "schedule" ? "Week" : "Week list"}
        </Button>
      ))}
    </div>
  );
}

export function SchedulePage({ search, setSearch }: Props) {
  const location = useLocation();
  const { week, timezone, projectOptions, loading, failed, projectError } = useWeekData(search);
  const { now, current, clock } = useScheduleClock(timezone);
  const showGrid =
    week?.isComplete || week?.issues.some((issue) => issue.code === "PROJECTION_UNAVAILABLE");
  const [regular, setRegular] = useState(false);
  const [hide, setHide] = useState(false);
  const [full, setFull] = useState(false);
  const single = search.view === "day";
  const selected = search.week ?? current?.date;
  const days = useMemo(
    () =>
      (timezone && week ? week.days : [])
        .filter((d) => !single || d.date === selected)
        .map((day) => scheduleDay(day, clock, now, regular, hide)),
    [week, timezone, single, selected, clock, now, regular, hide],
  );
  const range = week ? formatWeekRange(week.startsOn, week.endsOn) : "";
  const title =
    single && selected ? `${formatDayName(selected)}, ${formatDayDate(selected)}` : range;
  return (
    <section className="sc-page mx-auto w-full max-w-[96rem]" aria-labelledby="page-title">
      <header className="sc-header">
        <div className="sc-title" data-week={!single}>
          <h1 id="page-title">Schedule</h1>
          <div aria-live="polite">
            {title || (!failed && <LoadingPlaceholder className="h-3 w-28 max-w-full" />)}
          </div>
        </div>
        <ScheduleNavigation search={search} setSearch={setSearch} selected={selected} />
      </header>
      <div className="sc-tools">
        <AppSelect
          className="sc-project"
          aria-label="Project"
          value={search.project}
          options={projectOptions}
          onValueChange={(project) => setSearch({ ...search, project })}
        />
        <div className="flex gap-1 rounded-lg bg-muted p-1">
          <Button
            size="sm"
            variant={!regular ? "secondary" : "ghost"}
            aria-pressed={!regular}
            onClick={() => setRegular(false)}
          >
            All tasks
          </Button>
          <Button
            size="sm"
            variant={regular ? "secondary" : "ghost"}
            aria-pressed={regular}
            onClick={() => setRegular(true)}
          >
            Recurring only
          </Button>
        </div>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={hide}
            onChange={(e) => setHide(e.target.checked)}
          />
          Hide completed
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={full}
            onChange={(e) => setFull(e.target.checked)}
          />
          Full hours
        </label>
        <ScheduleLegend days={days} />
      </div>
      <ListSettingsError
        projectError={projectError}
        sessionError={undefined}
        taskError={failed}
        message="Projects could not be loaded."
      />
      <div aria-busy={loading}>
        {failed ? (
          <LoadFailure>Schedule could not be loaded. Refresh the page to try again.</LoadFailure>
        ) : !week || !timezone ? (
          <ScheduleLoading single={single} />
        ) : (
          <>
            {!week.isComplete && <IssueList issues={week.issues} />}
            {showGrid && (
              <ScheduleGrid
                full={full}
                days={days}
                current={current}
                selected={selected}
                dates={week.days.map((d) => d.date)}
                returnTo={location.pathname + location.searchStr}
                onDate={(week) => setSearch({ ...search, view: "day", week })}
              />
            )}
          </>
        )}
      </div>
    </section>
  );
}
