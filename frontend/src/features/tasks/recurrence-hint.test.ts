import { describe, expect, it } from "vitest";

import { recurrenceHint } from "./recurrence-hint";

describe("recurrenceHint", () => {
  it("keeps date-only completion recurrence deliberately unscheduled", () => {
    expect(
      recurrenceHint({
        kind: "RECURRING",
        startAt: null,
        dueAt: "2026-08-24T20:59:59Z",
        hasDueTime: false,
        timezone: "Europe/Kyiv",
        recurrenceRule: {
          interval: 2,
          unit: "DAY",
          mode: "FROM_COMPLETION",
          keepDueTime: false,
        },
      }),
    ).toBe("Next due: 2 days after completion.");
  });

  it("explains strict elapsed recurrence in hours", () => {
    expect(
      recurrenceHint({
        kind: "RECURRING",
        startAt: null,
        dueAt: "2026-08-24T17:00:00Z",
        hasDueTime: true,
        timezone: "Europe/Kyiv",
        recurrenceRule: {
          interval: 2,
          unit: "DAY",
          mode: "FROM_COMPLETION",
          keepDueTime: false,
        },
      }),
    ).toBe("Next due: exactly 48 hours after completion.");
  });

  it("explains a fixed local due time without estimating a date", () => {
    expect(
      recurrenceHint({
        kind: "RECURRING",
        startAt: null,
        dueAt: "2026-08-24T17:00:00Z",
        hasDueTime: true,
        timezone: "Europe/Kyiv",
        recurrenceRule: {
          interval: 2,
          unit: "DAY",
          mode: "FROM_COMPLETION",
          keepDueTime: true,
        },
      }),
    ).toMatch(/^Next due: 2 calendar days after completion at .+\.$/);
  });

  it("anchors a fixed timed session at start even with a later deadline", () => {
    const session = {
      kind: "JOB",
      startAt: "2026-12-15T07:00:00Z",
      dueAt: "2026-12-15T08:30:00Z",
      hasDueTime: true,
      timezone: "Europe/Kyiv",
      recurrenceRule: { interval: 2, unit: "DAY", mode: "FROM_COMPLETION", keepDueTime: true },
    } as const;
    expect(recurrenceHint(session)).toBe("Next start: 2 calendar days after completion at 09:00.");
    expect(recurrenceHint(session, true)).toBe(
      "Next start: 2 calendar days after completion at 09:00 AM.",
    );
    expect(recurrenceHint({ ...session, startAt: null })).toBeNull();
    expect(
      recurrenceHint({
        ...session,
        recurrenceRule: { ...session.recurrenceRule, keepDueTime: false },
      }),
    ).toBe("Next start: exactly 48 hours after completion.");
  });

  it("does not duplicate scheduled-cycle information", () => {
    expect(
      recurrenceHint({
        kind: "RECURRING",
        startAt: null,
        dueAt: "2026-08-24T17:00:00Z",
        hasDueTime: true,
        timezone: "Europe/Kyiv",
        recurrenceRule: {
          interval: 2,
          unit: "DAY",
          mode: "SCHEDULED_CYCLE",
          keepDueTime: false,
        },
      }),
    ).toBeNull();
  });
});
