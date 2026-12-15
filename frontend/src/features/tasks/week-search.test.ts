import { describe, expect, it } from "vitest";

import { parseWeekSearch, shiftLocalDate } from "./week-search";

describe("parseWeekSearch", () => {
  it("retains the two grid filters across views and omits local display preferences", () => {
    for (const view of ["day", "schedule", "list"]) {
      const filters = {
        project: "7",
        week: "2026-12-16",
        view,
        recurringOnly: true,
        hideCompleted: true,
      };
      expect(parseWeekSearch({ ...filters, fullHours: true })).toEqual(filters);
      expect(parseWeekSearch({ ...filters, recurringOnly: "true", hideCompleted: "true" })).toEqual(
        filters,
      );
    }
  });

  it("ignores disabled or invalid grid filters", () => {
    for (const value of [false, "false", 1, "yes", ["true"], null]) {
      expect(parseWeekSearch({ recurringOnly: value, hideCompleted: value })).toEqual({
        project: "all",
      });
    }
  });

  it("keeps a valid absolute week date and project", () => {
    expect(parseWeekSearch({ week: "2026-08-24", project: "7" })).toEqual({
      week: "2026-08-24",
      project: "7",
    });
  });

  it("drops impossible or malformed dates", () => {
    expect(parseWeekSearch({ week: "2026-02-30" })).toEqual({ project: "all" });
    expect(parseWeekSearch({ week: "next" })).toEqual({ project: "all" });
  });
});

describe("shiftLocalDate", () => {
  it("moves between weeks without depending on the browser timezone", () => {
    expect(shiftLocalDate("2026-12-28", 7)).toBe("2027-01-04");
    expect(shiftLocalDate("2026-01-05", -7)).toBe("2025-12-29");
  });
});
