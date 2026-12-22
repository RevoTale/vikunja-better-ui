import { describe, expect, it } from "vitest";

import { mergeWeekEntries } from "./week-entries";

describe("mergeWeekEntries", () => {
  it("keeps overdue priority first, then oldest due, regardless of start time", () => {
    const tasks = [
      {
        id: "late-high",
        priority: "HIGH" as const,
        isOverdue: true,
        startAt: "2026-08-24T04:00:00Z",
        dueAt: "2026-08-24T10:00:00Z",
      },
      {
        id: "early-high",
        priority: "HIGH" as const,
        isOverdue: true,
        dueAt: "2026-08-24T09:00:00Z",
      },
      { id: "urgent", priority: "URGENT" as const, isOverdue: true, dueAt: "2026-08-24T11:00:00Z" },
      {
        id: "future",
        priority: "DO_NOW" as const,
        isOverdue: false,
        startAt: "2026-08-24T02:00:00Z",
        dueAt: "2026-08-24T18:00:00Z",
      },
    ] as const;
    const serverOrdered = [tasks[2], tasks[1], tasks[0], tasks[3]];
    expect(
      mergeWeekEntries(serverOrdered, []).map((entry) =>
        entry.kind === "task" ? entry.task.id : "projection",
      ),
    ).toEqual(["urgent", "early-high", "late-high", "future"]);
  });
  it("places active and computed work in due-time order", () => {
    const entries = mergeWeekEntries(
      [
        { id: "late", dueAt: "2026-08-24T18:00:00Z" },
        { id: "early", dueAt: "2026-08-24T08:00:00Z" },
      ],
      [
        {
          dueAt: "2026-08-24T12:00:00Z",
          sourceTask: { kind: "RECURRING" as const, id: "expected" },
        },
      ],
    );

    expect(entries.map((entry) => entry.kind)).toEqual(["task", "projection", "task"]);
  });

  it("preserves source order for entries of the same kind and due time", () => {
    const tasks = [
      { id: "first", dueAt: "2026-08-24T08:00:00Z" },
      { id: "second", dueAt: "2026-08-24T08:00:00Z" },
    ];

    expect(
      mergeWeekEntries(tasks, []).map((entry) =>
        entry.kind === "task" ? entry.task.id : "projection",
      ),
    ).toEqual(["first", "second"]);
  });
});

describe("flexible weekly schedule ordering", () => {
  it("orders one-time tasks with a start but no planned finish by the deadline on the selected day", () => {
    const common = { kind: "ONE_TIME" as const, timezone: "UTC" };
    const entries = mergeWeekEntries(
      [
        { ...common, id: "later", startAt: "2026-11-01T08:00:00Z", dueAt: "2026-11-30T17:00:00Z" },
        { ...common, id: "earlier", dueAt: "2026-11-30T09:00:00Z" },
      ],
      [],
      "2026-11-30",
    );
    expect(entries.map((entry) => entry.kind === "task" && entry.task.id)).toEqual([
      "earlier",
      "later",
    ]);
  });
  it("orders flexible work by the completion relevant to this day, not the beginning of its month", () => {
    const entries = mergeWeekEntries(
      [
        {
          id: "month-plan",
          kind: "ONE_TIME" as const,
          timezone: "UTC",
          startAt: "2026-11-01T00:00:00Z",
          endAt: "2026-11-30T23:59:59Z",
          dueAt: null,
        },
        {
          id: "morning",
          kind: "ONE_TIME" as const,
          timezone: "UTC",
          dueAt: "2026-11-30T09:00:00Z",
        },
      ],
      [],
      "2026-11-30",
    );
    expect(entries.map((entry) => (entry.kind === "task" ? entry.task.id : "projection"))).toEqual([
      "morning",
      "month-plan",
    ]);
  });
});

describe("active weekly schedule ordering", () => {
  it("uses booked starts only for sessions and ignores imported end dates on repeats", () => {
    const entries = mergeWeekEntries(
      [
        {
          id: "job",
          kind: "JOB" as const,
          startAt: "2026-08-24T10:00:00Z",
          endAt: "2026-08-24T11:00:00Z",
          dueAt: "2026-08-24T12:00:00Z",
        },
        {
          id: "end-only",
          kind: "RECURRING" as const,
          startAt: null,
          endAt: "2026-08-24T09:00:00Z",
          dueAt: "2026-08-24T13:00:00Z",
        },
        {
          id: "due-only",
          startAt: null,
          endAt: null,
          dueAt: "2026-08-24T08:00:00Z",
        },
      ],
      [],
    );

    expect(entries.map((entry) => (entry.kind === "task" ? entry.task.id : "projection"))).toEqual([
      "due-only",
      "job",
      "end-only",
    ]);
  });

  it("uses end and due times to order tasks with the same start time", () => {
    const entries = mergeWeekEntries(
      [
        {
          id: "later-due",
          kind: "JOB" as const,
          startAt: "2026-08-24T10:00:00Z",
          endAt: "2026-08-24T11:00:00Z",
          dueAt: "2026-08-24T13:00:00Z",
        },
        {
          id: "earlier-due",
          kind: "JOB" as const,
          startAt: "2026-08-24T10:00:00Z",
          endAt: "2026-08-24T11:00:00Z",
          dueAt: "2026-08-24T12:00:00Z",
        },
        {
          id: "earlier-end",
          kind: "JOB" as const,
          startAt: "2026-08-24T10:00:00Z",
          endAt: "2026-08-24T10:30:00Z",
          dueAt: "2026-08-24T14:00:00Z",
        },
      ],
      [],
    );

    expect(entries.map((entry) => (entry.kind === "task" ? entry.task.id : "projection"))).toEqual([
      "earlier-end",
      "earlier-due",
      "later-due",
    ]);
  });

  it("merges computed due times with an active task's preferred schedule time", () => {
    const entries = mergeWeekEntries(
      [
        {
          id: "job",
          kind: "JOB" as const,
          startAt: "2026-08-24T10:00:00Z",
          endAt: "2026-08-24T11:00:00Z",
          dueAt: "2026-08-24T13:00:00Z",
        },
      ],
      [
        {
          dueAt: "2026-08-24T09:00:00Z",
          sourceTask: { kind: "RECURRING" as const, id: "computed" },
        },
      ],
    );

    expect(entries.map((entry) => entry.kind)).toEqual(["projection", "task"]);
  });
});

it("merges projected sessions by their own start and repeats by their due time", () => {
  const entries = mergeWeekEntries(
    [{ kind: "RECURRING", startAt: "2026-08-24T03:00Z", dueAt: "2026-08-24T09:00Z" }],
    [
      {
        sourceTask: { kind: "RECURRING" },
        startAt: "2026-08-24T04:00Z",
        dueAt: "2026-08-24T11:00Z",
      },
      {
        sourceTask: { kind: "JOB" },
        startAt: "2026-08-24T08:30Z",
        endAt: "2026-08-24T12:30Z",
        dueAt: "2026-08-24T13:00Z",
      },
    ],
  );
  expect(
    entries.map((entry) => (entry.kind === "task" ? "task" : entry.projection.sourceTask.kind)),
  ).toEqual(["JOB", "task", "RECURRING"]);
});

it("keeps date-only priority order after an earlier plan falls outside the selected date", () => {
  const date = "2026-12-22";
  const whole = {
    kind: "ONE_TIME" as const,
    timezone: "UTC",
    hasDueTime: false,
    dueAt: `${date}T23:59:59Z`,
  };
  const entries = mergeWeekEntries(
    [
      { ...whole, id: "high" },
      { ...whole, id: "low", endAt: "2026-12-20T11:00:00Z" },
    ],
    [],
    date,
  );
  expect(entries.map((entry) => entry.kind === "task" && entry.task.id)).toEqual(["high", "low"]);
});
