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

const marker = (start: number, count: number, inset = 0) => ({
  start,
  end: start,
  marker: { index: 0, count, inset },
});

it("reserves shared space for titles and flags without summing stacks across days", () => {
  const points = [{ start: 600, end: 610 }, marker(600, 2, 1), marker(601, 3, 1), marker(610, 1)];
  for (const full of [false, true]) {
    const day = scheduleAxis(points, full);
    const week = scheduleAxis([...points, ...points], full, false);
    expect(day.markerTops.get(600)).toBeCloseTo(day.offset(600) + 26);
    expect(day.offset(601) - day.offset(600)).toBeCloseTo(26 + 48 + 5);
    expect(week.offset(601) - week.offset(600)).toBeCloseTo(26 + 2 * 48 + 5);
    expect(day.offset(610) - day.offset(601)).toBeCloseTo(3 * 48 + 5);
    expect(day.markerTops.get(610)).toBe(day.offset(610));
  }
});
it("keeps a final stack inside the column at midnight", () => {
  const axis = scheduleAxis([marker(1439, 3)], false);
  expect(axis.height).toBeGreaterThanOrEqual(3 * 48);
  expect(axis.ticks.map((t) => t.text)).toEqual(["23:59"]);
});
