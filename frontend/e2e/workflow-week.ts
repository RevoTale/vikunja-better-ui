import { expect, type Page, test } from "@playwright/test";
import { addCalendarDays, localDate, mondayOfWeek } from "./app-calendar";
import { elementPadding } from "./app-layout";

export async function workflowWeek(page: Page) {
  await page.goto("/week?view=list");
  const weekHeading = page.getByRole("heading", { name: "Schedule", exact: true });
  await expect(weekHeading).toBeVisible();
  const bodyFontFamily = await page
    .locator("body")
    .evaluate((element) => getComputedStyle(element).fontFamily);
  expect(await weekHeading.evaluate((element) => getComputedStyle(element).fontFamily)).toContain(
    "Playfair Display",
  );
  await expect(page.getByRole("button", { name: "Week list", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.locator('[data-slot="week-day"]')).toHaveCount(7);
  await expect(page.locator('[data-slot="week-day"]').first()).toHaveAttribute(
    "data-date",
    mondayOfWeek(localDate()),
  );
  const todayDay = page.locator(`[data-slot="week-day"][data-date="${localDate()}"]`);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(todayDay).toBeInViewport();
  await expect(page.getByText("Earlier this week", { exact: true })).toHaveCount(0);
  if (localDate() !== mondayOfWeek(localDate())) {
    await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  }
  await expectWeekCards(page);
  const addTodayTask = todayDay.getByRole("link", { name: /Add task for/ });
  await expect(addTodayTask).toBeVisible();
  if (test.info().project.name.startsWith("phone-")) {
    await expect(addTodayTask).toHaveCSS("min-height", "44px");
  }
  const todayBoundary = todayDay.getByRole("heading", { name: "Today", exact: true });
  await expect(todayBoundary).toHaveAttribute("data-slot", "week-boundary");
  await expect(todayDay.locator("time")).not.toContainText("Today");
  await expect(todayDay.locator("time")).toHaveAttribute("aria-current", "date");
  await expect(todayDay).toHaveAttribute("data-today", "");
  await expect(todayDay).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(todayDay).toHaveCSS("box-shadow", "none");
  expect(
    await todayDay
      .locator("header")
      .getByRole("heading")
      .evaluate((element) => getComputedStyle(element).fontFamily),
  ).toBe(bodyFontFamily);
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await expect(page).toHaveURL(/week=\d{4}-\d{2}-\d{2}/);
  await expect(weekHeading).toBeVisible();
  await expect(page.locator('[data-slot="week-day"]').first()).toHaveAttribute(
    "data-date",
    addCalendarDays(mondayOfWeek(localDate()), 7),
  );
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page).toHaveURL(
    (url) =>
      url.pathname === "/week" &&
      url.searchParams.get("view") === "list" &&
      url.searchParams.get("project") === "all" &&
      !url.searchParams.has("week"),
  );
  await expect(todayDay).toBeInViewport();
  await expect
    .poll(() => todayDay.evaluate((element) => element.getBoundingClientRect().top))
    .toBeLessThanOrEqual(80);
  const appHeaderBox = await page.locator("header.sticky").boundingBox();
  const todayHeadingBox = await todayBoundary.boundingBox();
  if (!appHeaderBox || !todayHeadingBox) {
    throw new Error("Today heading scroll position is not measurable");
  }
  expect(todayHeadingBox.y).toBeGreaterThanOrEqual(appHeaderBox.y + appHeaderBox.height);
  await page.goto("/month");
  await expect(page).toHaveURL(/\/week/);
  await expect(weekHeading).toBeVisible();
  await expect(page.getByRole("button", { name: "Week list", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
}

async function expectWeekCards(page: Page) {
  const firstTaskContent = page
    .locator('[data-slot="week-day"]')
    .first()
    .locator('[data-slot="card-content"]')
    .first();
  expect(await elementPadding(firstTaskContent)).toEqual({
    top: "8px",
    bottom: "8px",
    left: "12px",
  });
  for (const day of await page.locator('[data-slot="week-day"]').all()) {
    await expect(day.locator('[data-slot="card"]')).not.toHaveCount(0);
  }
}
