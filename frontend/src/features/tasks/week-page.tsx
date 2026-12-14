import { useLocation } from "@tanstack/react-router";
import { ChevronLeft, ChevronRight, CircleDashed } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { AppSelect } from "@/components/app-select";
import { Button } from "@/components/ui/button";
import type { WeekQuery } from "@/graphql/graphql";
import { ListSettingsError } from "./list-state";
import { currentDateInTimeZone } from "./local-date-time";
import { SchedulePage, ScheduleViews } from "./schedule-page";
import { TaskActionFeedback } from "./task-action-feedback";
import { useTaskListActions } from "./use-task-list-actions";
import { useWeekData, type WeekPageProps } from "./use-week-data";
import { WeekContent } from "./week-content";
import { formatWeekRange } from "./week-date-format";
import { shiftLocalDate } from "./week-search";

export function WeekPage({ search, setSearch }: WeekPageProps) {
  const [initial] = useState(scheduleView);
  return search.view !== "list" ? (
    <SchedulePage search={{ ...search, view: search.view ?? initial }} setSearch={setSearch} />
  ) : (
    <WeekList search={search} setSearch={setSearch} />
  );
}

function scheduleView(): "day" | "schedule" {
  return window.matchMedia("(max-width: 767px)").matches ? "day" : "schedule";
}

function WeekList({ search, setSearch }: WeekPageProps) {
  const location = useLocation();
  const {
    week,
    timezone,
    session,
    projectOptions,
    sessionError,
    projectError,
    error,
    refetch,
    loading: contentLoading,
  } = useWeekData(search);
  const actions = useTaskListActions(session?.csrfToken ?? undefined, refetch);
  const today = timezone ? currentDateInTimeZone(timezone) : undefined;
  const returnTo = `${location.pathname}${location.searchStr}`;
  const scrollRequested = useRequestedTodayScroll(today, week);

  const navigateToWeek = (week?: string) => {
    scrollRequested.current = false;
    setSearch({ project: search.project, view: "list", ...(week && { week }) });
  };

  const showToday = () => {
    if (!today) return;
    if (week?.days.some((day) => day.date === today)) {
      scrollToToday();
      return;
    }
    scrollRequested.current = true;
    setSearch({ project: search.project, view: "list" });
  };

  return (
    <section className="mx-auto w-full max-w-5xl" aria-labelledby="page-title">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
        <div>
          <h1 id="page-title" className="text-3xl font-semibold tracking-tight">
            {search.week ? "Week" : "This week"}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {week
              ? formatWeekRange(week.startsOn, week.endsOn)
              : "Active and computed recurring work."}
          </p>
        </div>
        <AppSelect
          aria-label="Project"
          className="sm:w-64"
          value={search.project}
          options={projectOptions}
          onValueChange={(project) => setSearch({ ...search, project })}
        />
      </div>

      <WeekNavigation
        search={search}
        setSearch={setSearch}
        week={week}
        todayDisabled={!today}
        onNavigate={navigateToWeek}
        onToday={showToday}
      />

      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-muted-foreground">
        <span>Solid card: active task</span>
        <span className="inline-flex items-center gap-1.5">
          <CircleDashed className="size-3.5" aria-hidden="true" /> Computed scheduled cycle
        </span>
      </div>

      <div className="mt-5" aria-busy={contentLoading}>
        <ListSettingsError
          taskError={error}
          sessionError={sessionError}
          projectError={projectError}
          message="Week settings could not be loaded. Refresh the page and try again."
        />
        <WeekContent
          dataLoaded={Boolean(week && session)}
          error={error}
          loading={contentLoading}
          week={week}
          returnTo={returnTo}
          completingTaskID={actions.completingTaskID}
          onComplete={actions.markDone}
          today={today}
          createProjectID={search.project === "all" ? undefined : search.project}
        />
      </div>
      <TaskActionFeedback actions={actions} />
    </section>
  );
}

function WeekNavigation({
  search,
  setSearch,
  week,
  todayDisabled,
  onNavigate,
  onToday,
}: {
  week: WeekQuery["week"] | undefined;
  todayDisabled: boolean;
  search: WeekPageProps["search"];
  setSearch: WeekPageProps["setSearch"];
  onNavigate: (week?: string) => void;
  onToday: () => void;
}) {
  return (
    <nav className="mt-4 flex flex-wrap gap-2" aria-label="Week navigation">
      <Button
        variant="outline"
        disabled={!week}
        onClick={() => week && onNavigate(shiftLocalDate(week.startsOn, -7))}
      >
        <ChevronLeft /> Previous
      </Button>
      <Button variant="outline" disabled={todayDisabled} onClick={onToday}>
        Today
      </Button>
      <Button
        variant="outline"
        disabled={!week}
        onClick={() => week && onNavigate(shiftLocalDate(week.startsOn, 7))}
      >
        Next <ChevronRight />
      </Button>
      <ScheduleViews search={search} setSearch={setSearch} />
    </nav>
  );
}

function scrollToToday(): void {
  document.getElementById("week-today")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function useRequestedTodayScroll(today: string | undefined, week: WeekQuery["week"] | undefined) {
  const requested = useRef(false);
  useEffect(() => {
    if (!requested.current || !today || !week?.days.some((day) => day.date === today)) return;
    const frame = requestAnimationFrame(() => {
      requested.current = false;
      scrollToToday();
    });
    return () => cancelAnimationFrame(frame);
  }, [today, week]);
  return requested;
}
