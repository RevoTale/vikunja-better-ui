import { describe, expect, it } from "vitest";

import { displayLocalTime } from "@/lib/time-format";
import { generatedJobTitle, jobTitlePlaceholder } from "./job-title";

describe("jobTitlePlaceholder", () => {
  it.each([true, false])("uses the session name and configured clock (12h = %s)", (twelve) => {
    expect(jobTitlePlaceholder({ date: "2026-08-12", time: "17:30" }, twelve)).toBe(
      `Timed session · ${displayLocalTime("2026-08-12T17:30", twelve)}`,
    );
  });

  it("keeps the exact backend title in the Vikunja field preview", () => {
    expect(generatedJobTitle({ date: "2026-08-12", time: "09:30" })).toBe("Job 12-08-2026 - 09:30");
  });

  it("does not invent a title for an invalid start", () => {
    expect(jobTitlePlaceholder({ date: "", time: "" }, false)).toBe("");
    expect(generatedJobTitle({ date: "", time: "" })).toBe("");
  });
});
