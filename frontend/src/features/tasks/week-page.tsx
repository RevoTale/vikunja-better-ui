import { useLocation } from "@tanstack/react-router";
import { Circle, CircleDashed } from "lucide-react";
import { useState } from "react";
import { AppSelect } from "@/components/app-select";
import { LoadFailure } from "@/components/load-failure";
import { ListSettingsError } from "./list-state";
import { ScheduleNavigation } from "./schedule-navigation";
import { ScheduleOptions, SchedulePage, useSchedule } from "./schedule-page";
import { TaskActionFeedback } from "./task-action-feedback";
import { useTaskListActions } from "./use-task-list-actions";
import { useWeekData, type WeekData, type WeekPageProps } from "./use-week-data";
import { WeekContent } from "./week-content";

export function WeekPage({ search: locationSearch, setSearch }: WeekPageProps) {
  const [initial] = useState<"day" | "schedule">(() =>
    window.matchMedia("(max-width: 767px)").matches ? "day" : "schedule",
  );
  const search = { ...locationSearch, view: locationSearch.view ?? initial };
  const list = search.view === "list";
  const data = useWeekData(search);
  const { week, failed, loading, retry } = data;
  const grid = useSchedule(search, data);
  const today = grid.current?.date;
  const location = useLocation();
  const returnTo = location.pathname + location.searchStr;
  return (
    <section className="sc-page mx-auto w-full" aria-labelledby="page-title">
      <ScheduleNavigation
        search={search}
        setSearch={setSearch}
        week={week}
        today={today}
        failed={Boolean(failed)}
      />
      <div className="sc-tools">
        <AppSelect
          className="sc-project"
          aria-label="Project"
          value={search.project}
          options={data.projectOptions}
          onValueChange={(project) => setSearch({ ...search, project })}
        />
        {list ? (
          <WeekLegend />
        ) : (
          <ScheduleOptions search={search} setSearch={setSearch} grid={grid} />
        )}
      </div>
      <ListSettingsError
        projectError={data.projectError}
        sessionError={data.sessionError}
        taskError={failed}
        message="Schedule settings could not be loaded."
        onRetry={retry}
      />
      <div aria-busy={loading}>
        {failed ? (
          <LoadFailure onRetry={retry} retryDisabled={loading}>
            {list ? "Week tasks could not be loaded." : "Schedule could not be loaded."}
          </LoadFailure>
        ) : list ? (
          <WeekList data={data} today={today} project={search.project} returnTo={returnTo} />
        ) : (
          <SchedulePage
            data={data}
            grid={grid}
            returnTo={returnTo}
            onDate={(week) => setSearch({ ...search, view: "day", week })}
          />
        )}
      </div>
    </section>
  );
}

function WeekLegend() {
  return (
    <div className="sc-list-legend flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <Circle className="size-3.5" aria-hidden="true" /> Active task
      </span>
      <span className="inline-flex items-center gap-1.5">
        <CircleDashed className="size-3.5" aria-hidden="true" /> Computed cycle
      </span>
    </div>
  );
}

function WeekList({
  data,
  today,
  project,
  returnTo,
}: {
  data: WeekData;
  today: string | undefined;
  project: string;
  returnTo: string;
}) {
  const { week, session, loading, refetch } = data;
  const actions = useTaskListActions(session?.csrfToken ?? undefined, refetch);
  return (
    <>
      <WeekContent
        dataLoaded={Boolean(week && session)}
        loading={loading}
        week={week}
        returnTo={returnTo}
        completingTaskID={actions.completingTaskID}
        onComplete={actions.markDone}
        today={today}
        createProjectID={project === "all" ? undefined : project}
      />
      <TaskActionFeedback actions={actions} />
    </>
  );
}
