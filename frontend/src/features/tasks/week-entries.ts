import type { TaskKind } from "@/graphql/graphql";
import { isWholePlanningDay, taskFinish } from "./planning-dates";

export type WeekEntry<Task, Projection> =
  { kind: "task"; task: Task } | { kind: "projection"; projection: Projection };

type WeekProjection = {
  sourceTask: { kind?: TaskKind };
  hasDueTime?: boolean;
  startAt?: string | null;
  endAt?: string | null;
  dueAt: string;
};

type WeekTaskSchedule = {
  kind?: TaskKind;
  timezone?: string;
  isOverdue?: boolean;
  hasDueTime?: boolean;
  startAt?: string | null;
  endAt?: string | null;
  dueAt: string | null;
};

export function mergeWeekEntries<Task extends WeekTaskSchedule, Projection extends WeekProjection>(
  tasks: Task[],
  projections: Projection[],
  date?: string,
): Array<WeekEntry<Task, Projection>> {
  return (
    [
      ...tasks.map((task): WeekEntry<Task, Projection> => ({ kind: "task", task })),
      ...projections.map(
        (projection): WeekEntry<Task, Projection> => ({ kind: "projection", projection }),
      ),
    ]
      .map((entry) => ({ entry, times: weekEntryTimes(entry, date) }))
      // Stable sorting keeps server ties intact and live rows before projections.
      .sort((left, right) => compareTimes(left.times, right.times))
      .map(({ entry }) => entry)
  );
}

function compareTimes(left: [number, number, number], right: [number, number, number]): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2] || 0;
}

function weekEntryTimes<Task extends WeekTaskSchedule, Projection extends WeekProjection>(
  entry: WeekEntry<Task, Projection>,
  date?: string,
): [number, number, number] {
  // Overdue rows already follow server priority and deadline order.
  if (entry.kind === "task" && entry.task.isOverdue) return [Number.MIN_SAFE_INTEGER, 0, 0];
  const slot = entry.kind === "projection" ? entry.projection : entry.task;
  const kind = entry.kind === "projection" ? entry.projection.sourceTask.kind : entry.task.kind;
  const { startAt, endAt, dueAt } = slot;
  const due = slot.hasDueTime === false ? Number.POSITIVE_INFINITY : timestamp(dueAt);
  if (kind === "JOB" && startAt && endAt) {
    const start = Date.parse(startAt);
    const end = Date.parse(endAt);
    if (end > start) return [start, end, due];
  }
  const finish = entry.kind === "task" ? listFinish(entry.task, date, due) : due;
  return [finish, finish, finish];
}

function listFinish(task: WeekTaskSchedule, date: string | undefined, due: number) {
  const { kind, endAt, dueAt, timezone } = task;
  if (kind !== "ONE_TIME" || !endAt || !timezone || !date) return due;
  const finish = taskFinish({ kind, endAt, dueAt, timezone }, { from: date, through: date });
  if (!finish?.planned) return due;
  return isWholePlanningDay(endAt, timezone) ? Number.POSITIVE_INFINITY : Date.parse(endAt);
}

function timestamp(value: string | null): number {
  return value ? Date.parse(value) : Number.POSITIVE_INFINITY;
}
