import { expect, it } from "vitest";
import { outcomeTimeLabel, taskStatus } from "./task-status";

it("distinguishes skipped snapshots from completions, even past their due dates", () => {
  const skipped = { isDone: true, completionOutcome: "SKIPPED", isOverdue: true } as const;
  expect(taskStatus(skipped)).toBe("Skipped");
  expect(outcomeTimeLabel(skipped)).toBe("Skipped at");
  const done = { ...skipped, completionOutcome: "COMPLETED" } as const;
  expect(taskStatus(done)).toBe("Completed");
  expect(outcomeTimeLabel(done)).toBe("Completed at");
  expect(taskStatus({ ...done, completionOutcome: null })).toBe("Completed");
});

it("preserves the task's overdue status in discussion", () => {
  const open = { isDone: false, completionOutcome: null, isOverdue: false };
  expect(taskStatus(open)).toBe("Open");
  expect(taskStatus({ ...open, isOverdue: true })).toBe("Overdue");
});
