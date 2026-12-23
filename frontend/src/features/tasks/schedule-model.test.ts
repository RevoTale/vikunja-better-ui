import { describe, expect, it } from "vitest";
import type { WeekTaskFragment } from "@/graphql/graphql";
import { colorFor, localClock, scheduleDay } from "./schedule-model";
import { parseWeekSearch } from "./week-search";

const date = "2026-12-18";
const now = Date.parse("2026-12-17T08:00:00Z");
const task: WeekTaskFragment = {
  id: "1",
  title: "Gift",
  project: { id: "9", title: "Home", isDefault: true },
  kind: "ONE_TIME",
  dueAt: "2026-12-18T12:00:00Z",
  hasDueTime: true,
  startAt: null,
  endAt: null,
  priority: "HIGH",
  commentCount: null,
  isOverdue: false,
  isDone: false,
  doneAt: null,
  completionOutcome: null,
  recurrenceRule: null,
  labels: [],
  timezone: "Europe/Kyiv",
};
const clock = localClock(task.timezone);

describe("Schedule", () => {
  it("keeps only supported views and local dates", () => {
    expect(parseWeekSearch({ view: "day", week: date })).toEqual({
      view: "day",
      week: date,
      project: "all",
    });
    expect(parseWeekSearch({ view: "other", week: "2026-02-31" })).toEqual({ project: "all" });
  });
  it("selects an ordinary color by normalized name, then ID, or uses the project", () => {
    const labels = [
      { id: "2", title: "vbu:job", hexColor: "000000" },
      { id: "1", title: "A", hexColor: "invalid" },
    ];
    expect(colorFor({ ...task, labels })).toEqual(colorFor(task));
    labels.push(
      { id: "8", title: " Beta", hexColor: "321abc" },
      { id: "15", title: " alpha ", hexColor: "789abc" },
      { id: "3", title: "ALPHA", hexColor: "#123abc" },
    );
    expect(colorFor({ ...task, labels })).toEqual({ name: "ALPHA", color: "#123abc" });
  });
  it("keeps the deadline visible even beyond the first four flexible tasks", () => {
    const tasks = [5, 4, 3, 2, 1].map((id) => ({
      ...task,
      id: String(id),
      startAt: "2026-12-14T07:00:00Z",
      endAt: `2026-12-16T0${id}:00:00Z`,
      hasDueTime: id === 5,
    }));
    const day = { date, tasks, projections: [] };
    const result = scheduleDay(day, clock, now, false, false);
    expect(result.flexible.map((b) => b.task.id)).toEqual(["1", "2", "3", "4", "5"]);
    expect(result.hours).toMatchObject([
      { kind: "deadline", start: 840, end: 840, status: "Missed plan" },
    ]);
    expect(
      scheduleDay(day, clock, Date.parse("2026-12-18T13:00Z"), false, false).hours[0]?.status,
    ).toBe("Overdue");
    expect(scheduleDay(day, clock, now, true, false).hours).toEqual([]);
  });
  it("separates overlapping sessions and splits a session at local midnight", () => {
    const job = {
      ...task,
      kind: "JOB" as const,
      startAt: "2026-12-17T21:00:00Z",
      endAt: "2026-12-17T23:00:00Z",
    };
    const day = { date, tasks: [job, { ...job, id: "2" }, task], projections: [] };
    expect(scheduleDay(day, clock, now, false, false).hours).toMatchObject([
      { caption: "00:00–01:00", lane: 0, lanes: 2 },
      { lane: 1, lanes: 2 },
      { lanes: 1 },
    ]);
    expect(
      scheduleDay({ ...day, date: "2026-12-17", tasks: [job] }, clock, now, false, false).hours[0]
        ?.caption,
    ).toBe("23:00–24:00");
  });
  it("hides completed work without removing a saved skip or inventing a deadline time", () => {
    const saved = {
      ...task,
      isDone: true,
      hasDueTime: false,
      labels: [{ id: "9", title: "vbu:recurrence-history", hexColor: null }],
    };
    const tasks: WeekTaskFragment[] = [
      { ...saved, completionOutcome: "COMPLETED" },
      { ...saved, id: "2", completionOutcome: "SKIPPED" },
    ];
    const day = { date, tasks, projections: [] };
    expect(scheduleDay(day, clock, now, true, false).anytime.map((b) => b.symbol)).toEqual([
      "✓",
      "↷",
    ]);
    expect(scheduleDay(day, clock, now, true, true).anytime).toMatchObject([
      { status: "Skipped", caption: "" },
    ]);
  });
});
describe("Flexible work", () => {
  const open = { ...task, startAt: "2026-12-14T07:00:00Z" };
  const done = { ...open, id: "2", isDone: true };
  const completed: WeekTaskFragment = { ...done, id: "3", completionOutcome: "COMPLETED" };

  it("shows only unfinished tasks on every covered day, even before the outcome refreshes", () => {
    for (const day of ["2026-12-14", "2026-12-16", date]) {
      const input = { date: day, tasks: [open, done, completed], projections: [] };
      for (const hide of [false, true]) {
        const result = scheduleDay(input, clock, now, false, hide);
        expect(result.flexible.map((block) => block.task.id)).toEqual([open.id]);
        expect(result.anytime).toEqual([]);
      }
    }
  });
  it("keeps the timed marker until Hide completed is on", () => {
    const day = { date, tasks: [completed], projections: [] };
    const result = scheduleDay(day, clock, now, false, false);
    expect(result.flexible).toEqual([]);
    expect(result.hours).toMatchObject([{ kind: "deadline", status: "Completed" }]);
    expect(scheduleDay(day, clock, now, false, true).hours).toEqual([]);
  });
});
describe("Schedule overlaps", () => {
  it("layers sessions, separates simultaneous labels and leaves touching sessions free", () => {
    const session = (id: string, start: string, end: string) => ({
      ...task,
      id,
      kind: "JOB" as const,
      startAt: `${date}T${start}:00+02:00`,
      endAt: `${date}T${end}:00+02:00`,
    });
    const hours = (...tasks: WeekTaskFragment[]) =>
      scheduleDay({ date, tasks, projections: [] }, clock, now, false, false).hours;
    const long = session("2", "09:00", "12:00");
    const call = session("3", "10:00", "10:30");
    const partial = session("4", "11:00", "13:00");
    expect(hours(long, call, partial).map((b) => b.layer)).toEqual([
      { inset: 0, contained: false, shift: 0 },
      { inset: 1, contained: true, shift: 0 },
      { inset: 1, contained: false, shift: 0 },
    ]);
    expect(hours(long, session("5", "09:00", "10:00"))[1]).toMatchObject({
      caption: "09:00–10:00",
      layer: { shift: 30 },
    });
    expect(hours(long, session("6", "12:00", "13:00")).map((b) => b.lanes)).toEqual([1, 1]);
    expect(hours(call, call).every((b) => !b.layer && b.lanes === 2)).toBe(true);
    const deadline = { ...task, dueAt: call.startAt };
    expect(hours(deadline, long)).toMatchObject([{ lanes: 1 }, { marker: { inset: 1, count: 1 } }]);
    const meeting = session("5", "09:30", "11:00");
    const nested = hours(long, meeting, call, deadline, {
      ...deadline,
      id: "6",
      dueAt: long.endAt,
    });
    expect(nested.map((b) => b.layer?.inset ?? b.marker?.inset)).toEqual([0, 1, 2, 3, 0]);
    expect(hours(long, meeting, call, session("6", "10:05", "10:25")).every((b) => !b.layer)).toBe(
      true,
    );
  });
  it("groups only equal deadline minutes, even at the placement limit", () => {
    const tasks = Array.from({ length: 9999 }, (_, id) => ({ ...task, id: String(id + 2) }));
    tasks.push({ ...task, dueAt: "2026-12-18T12:01:00Z" });
    const { hours } = scheduleDay({ date, tasks, projections: [] }, clock, now, false, false);
    expect(hours).toHaveLength(10000);
    expect(hours[9998]).toMatchObject({ lanes: 1, marker: { index: 9998, count: 9999, inset: 0 } });
    expect(hours[9999]?.marker).toEqual({ index: 0, count: 1, inset: 0 });
  });
});

describe("planned finish markers", () => {
  const ticket = {
    ...task,
    title: "Ticket",
    startAt: "2026-12-18T07:00Z",
    endAt: "2026-12-18T09:00Z",
    dueAt: "2026-12-18T14:00Z",
  };
  function show(overrides: Partial<WeekTaskFragment> = {}, at = now) {
    return scheduleDay(
      { date, tasks: [{ ...ticket, ...overrides }], projections: [] },
      clock,
      at,
      false,
      false,
    );
  }
  it("keeps the ticket at 11:00 while only its deadline at 16:00 controls overdue", () => {
    for (const [time, status] of [
      ["09:00", "Scheduled"],
      ["11:00", "Scheduled"],
      ["11:01", "Missed plan"],
      ["12:00", "Missed plan"],
      ["16:00", "Missed plan"],
      ["16:01", "Overdue"],
    ]) {
      const result = show({}, Date.parse(`${date}T${time}:00+02:00`));
      expect(result.hours).toMatchObject([
        {
          kind: "plan",
          start: 660,
          end: 660,
          caption: "Plan 11:00",
          deadline: "Due 16:00",
          status,
        },
      ]);
      expect(result.anytime).toHaveLength(0);
      expect(result.flexible).toHaveLength(0);
    }
  });
  it("keeps an earlier hard deadline and ignores availability on ordinary repeats", () => {
    expect(show({ dueAt: "2026-12-18T08:00Z" }).hours).toMatchObject([
      { kind: "deadline", caption: "Due 10:00" },
    ]);
    expect(show({ kind: "RECURRING" }, Date.parse("2026-12-18T10:00Z")).hours).toMatchObject([
      { kind: "deadline", start: 960, status: "Scheduled" },
    ]);
  });
  it("keeps the time on earlier days in a multi-day plan without a deadline", () => {
    const result = show({ endAt: "2026-12-19T09:00:00Z", dueAt: null });
    expect(result.hours).toHaveLength(0);
    expect(result.flexible[0]?.caption).toContain("19 Dec 11:00");
  });
  it("distinguishes a real 23:59 plan from the whole-day sentinel", () => {
    expect(show({ endAt: "2026-12-18T21:59:00Z", dueAt: null }).hours).toMatchObject([
      { kind: "plan", start: 1439 },
    ]);
    const allDay = show({ endAt: "2026-12-18T21:59:59Z", dueAt: null });
    expect(allDay.hours).toHaveLength(0);
    expect(allDay.anytime[0]?.caption).toBe("From 09:00");
  });
});
