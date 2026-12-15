import { expect, it } from "vitest";
import { emptyListMessage } from "./empty-list-message";

it("distinguishes a new history from a project with no matches", () => {
  expect(emptyListMessage("HISTORY", { project: "all", page: 1 })).toContain("skipped occurrences");
  expect(emptyListMessage("HISTORY", { project: "all", page: 1, priority: "HIGH" })).toContain(
    "No history yet.",
  );
  expect(emptyListMessage("HISTORY", { project: "42", page: 1 })).toBe(
    "No tasks match these filters.",
  );
});
it("explains empty results after narrowing a label or priority", () => {
  expect(emptyListMessage("UNSCHEDULED", { project: "all", page: 1, label: "2" })).toBe(
    "No tasks match these filters.",
  );
  expect(emptyListMessage("JOBS", { project: "all", page: 1, priority: "HIGH" })).toBe(
    "No tasks match these filters.",
  );
});
