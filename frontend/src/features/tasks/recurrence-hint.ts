import type { TaskKind } from "@/graphql/graphql";
import { displayTime } from "@/lib/time-format";

type RecurrenceUnit = "DAY" | "WEEK" | "MONTH";

type RecurrenceHintTask = {
  kind: TaskKind;
  startAt: string | null;
  dueAt: string | null;
  hasDueTime: boolean;
  timezone: string;
  recurrenceRule: {
    interval: number;
    unit: RecurrenceUnit;
    mode: "FROM_COMPLETION" | "SCHEDULED_CYCLE";
    keepDueTime: boolean;
  } | null;
};

export function recurrenceHint(task: RecurrenceHintTask, use12HourTime = false): string | null {
  const rule = task.recurrenceRule;
  if (rule?.mode !== "FROM_COMPLETION") return null;

  const session = task.kind === "JOB";
  const next = session ? "Next start" : "Next due";
  const anchor = session ? task.startAt : task.dueAt;
  const timed = session || task.hasDueTime;
  if (timed && rule.keepDueTime) {
    if (!anchor) return null;
    return `${next}: ${quantity(rule.interval, `calendar ${unitName(rule.unit)}`)} after completion at ${displayTime(new Date(anchor), task.timezone, use12HourTime)}.`;
  }
  if (timed) {
    const hours = rule.interval * (rule.unit === "WEEK" ? 168 : 24);
    return `${next}: exactly ${quantity(hours, "hour")} after completion.`;
  }
  return `${next}: ${quantity(rule.interval, unitName(rule.unit))} after completion.`;
}

function unitName(unit: RecurrenceUnit): string {
  if (unit === "DAY") return "day";
  if (unit === "WEEK") return "week";
  return "month";
}

function quantity(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}
