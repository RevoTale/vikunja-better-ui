import { startTransition, useEffect, useMemo, useOptimistic, useState } from "react";
import { IssueList } from "./list-state";
import { ScheduleGrid, ScheduleLegend } from "./schedule-grid";
import { ScheduleLoading } from "./schedule-loading";
import { localClock, scheduleDay } from "./schedule-model";
import { SegmentedControl } from "./segmented-control";
import type { WeekData, WeekPageProps } from "./use-week-data";
import { parseWeekSearch, type WeekSearch } from "./week-search";

type Grid = ReturnType<typeof useSchedule>;

export function useSchedule(search: WeekSearch, { week, timezone }: WeekData) {
  const [now, setNow] = useState(Date.now);
  const [full, setFull] = useState(false);
  const { recurringOnly = false, hideCompleted = false, view } = search;
  const list = view === "list";
  const single = view === "day";
  useEffect(() => {
    if (list) return;
    const updateClock = () => setNow(Date.now());
    updateClock();
    const timer = window.setInterval(updateClock, 30000);
    return () => window.clearInterval(timer);
  }, [list]);
  const clock = useMemo(() => localClock(timezone ?? "UTC"), [timezone]);
  const current = timezone ? clock(new Date(list ? Date.now() : now).toISOString()) : undefined;
  const selected = search.week ?? current?.date;
  const days = useMemo(() => {
    if (list || !timezone || !week) return [];
    return week.days
      .filter((day) => !single || day.date === selected)
      .map((day) => scheduleDay(day, clock, now, recurringOnly, hideCompleted));
  }, [list, timezone, week, single, selected, clock, now, recurringOnly, hideCompleted]);
  return { days, single, current, selected, full, setFull };
}

export function ScheduleOptions({ search, setSearch, grid }: WeekPageProps & { grid: Grid }) {
  const [hidden, setHidden] = useOptimistic(Boolean(search.hideCompleted));
  function toggleCompleted(checked: boolean) {
    startTransition(async () => {
      setHidden(checked);
      await setSearch(parseWeekSearch({ ...search, hideCompleted: checked }));
    });
  }
  return (
    <>
      <SegmentedControl<"all" | "recurring">
        compact
        label="Tasks on the schedule"
        options={[
          ["all", "All tasks"],
          ["recurring", "Recurring only"],
        ]}
        value={search.recurringOnly ? "recurring" : "all"}
        onChange={(value) =>
          setSearch(parseWeekSearch({ ...search, recurringOnly: value === "recurring" }))
        }
      />
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={hidden}
          onChange={(event) => toggleCompleted(event.target.checked)}
        />
        Hide completed
      </label>
      <label className="flex min-h-10 items-center gap-2 text-sm">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={grid.full}
          onChange={(event) => grid.setFull(event.target.checked)}
        />
        Full hours
      </label>
      <ScheduleLegend days={grid.days} />
    </>
  );
}

export function SchedulePage({
  data: { week, timezone },
  grid,
  returnTo,
  onDate,
}: {
  data: WeekData;
  grid: Grid;
  returnTo: string;
  onDate: (date: string) => void;
}) {
  if (!week || !timezone) return <ScheduleLoading single={grid.single} />;
  const showGrid =
    week.isComplete || week.issues.some((issue) => issue.code === "PROJECTION_UNAVAILABLE");
  return (
    <>
      {!week.isComplete && <IssueList issues={week.issues} />}
      {showGrid && (
        <ScheduleGrid
          full={grid.full}
          days={grid.days}
          current={grid.current}
          selected={grid.selected}
          dates={week.days.map((d) => d.date)}
          returnTo={returnTo}
          onDate={onDate}
        />
      )}
    </>
  );
}
