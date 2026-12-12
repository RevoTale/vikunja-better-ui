import { expect, it } from "vitest";
import { scheduleAxis } from "./schedule-axis";

it("shortens only the shared gaps, keeping overlapping sessions aligned", () => {
  const periods = [
    { start: 900, end: 960 },
    { start: 435, end: 495 },
    { start: 480, end: 540 },
  ];
  const compact = scheduleAxis(periods, false);
  const full = scheduleAxis(periods, true);
  expect(compact.start).toBe(435);
  expect(compact.end).toBe(960);
  expect(compact.offset(495) - compact.offset(435)).toBeCloseTo(50);
  expect(compact.offset(540) - compact.offset(480)).toBeCloseTo(50);
  expect(compact.offset(900) - compact.offset(540)).toBe(8);
  expect(compact.offset(720)).toBeGreaterThan(compact.offset(540));
  expect(compact.offset(720)).toBeLessThan(compact.offset(900));
  expect(full.offset(900) - full.offset(540)).toBe(300);
  expect(full.ticks).toHaveLength(24);
  expect(compact.labeled.has(435)).toBe(true);
  expect(compact.labeled.has(495)).toBe(false);
});

it("keeps a late marker visible without an unused morning or a spurious next day", () => {
  const axis = scheduleAxis([{ start: 1439, end: 1439 }], false);
  expect(axis.offset(1439)).toBe(0);
  expect(axis.height).toBeGreaterThanOrEqual(24);
  expect(axis.ticks.map((t) => t.text)).toEqual(["23:59"]);
  expect(scheduleAxis([], false).height).toBe(0);
});
