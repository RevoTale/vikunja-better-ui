import { expect, test } from "@playwright/test";
import { createRecurringJob, createTask, expectStatusMessage, login } from "./app-actions";
import { addCalendarDays, localDate, mondayOfWeek, selectDate } from "./app-calendar";
import { projectID } from "./app-fixture";

test("schedule keeps the ledger, explains predictions and supports narrow day navigation", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page);
  await page.goto("/week?view=list");
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Schedule", exact: true })).toBeVisible();
  await expect(page.locator(".sc-column")).toHaveCount(7);
  await test
    .info()
    .attach("Week", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
  const allHours = page.getByLabel("Full hours");
  const blocks = page.locator(".sc-hours .sc-block");
  const count = await blocks.count();
  await allHours.check();
  await expect(page.locator(".sc-axis span")).toHaveCount(24);
  await expect(blocks).toHaveCount(count);
  await allHours.uncheck();
  await expect(blocks).toHaveCount(count);
  for (const width of [1024, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }
  await page.getByRole("button", { name: "Next week", exact: true }).click();
  await expect(page).toHaveURL(/week=\d{4}-/);
  const forecast = page.locator('[data-status="Conditional"]').first();
  await expect(forecast).toBeVisible();
  await expect(page.locator('[data-status="Computed"]').first()).toBeVisible();
  await page.getByRole("button", { name: "Recurring only" }).click();
  await page.getByLabel("Hide completed").check();
  await expect(page.locator('[data-status="Completed"]')).toHaveCount(0);
  await forecast.click();
  await expect(page.getByRole("link", { name: "Open series" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Colors and symbols" }).click();
  await expect(page.getByText(/Conditional · assumes/)).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Day", exact: true }).click();
  await page.setViewportSize({ width: 320, height: 760 });
  await expect(page.locator(".sc-dates button")).toHaveCount(7);
  await page.locator(".sc-dates button").first().click();
  await expect(page.locator(".sc-dates button").first()).toHaveAttribute("aria-pressed", "true");
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await test.info().attach("Day", {
    body: await page.screenshot({ animations: "disabled" }),
    contentType: "image/png",
  });
  await page.getByRole("button", { name: "Week list", exact: true }).click();
  await expect(page.locator('[data-slot="week-day"]')).toHaveCount(7);
});

test("flexible work expands per day, excludes completed tasks and leaves the hours free", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page);
  const monday = addCalendarDays(mondayOfWeek(localDate()), 21);
  const prefix = `Errand ${Date.now()}`;
  for (let i = 6; i > 0; i--) {
    await createTask(page, "one-time task", `${prefix} ${i}`, async () => {
      await selectDate(page, "Planned finish", addCalendarDays(monday, i));
      await selectDate(page, "Available from", monday);
    });
  }
  await page.getByRole("button", { name: "Complete task", exact: true }).click();
  await expect(page.getByRole("complementary", { name: "Task properties" })).toContainText(
    "Completed",
  );
  await page.goto(`/week?week=${monday}&view=schedule`);
  const stacks = page
    .locator(".sc-group")
    .filter({ hasText: "Flexible work" })
    .locator(".sc-stack");
  const expand = stacks.first().getByRole("button", { name: /more$/ });
  await expect(expand).toBeVisible();
  await expect(stacks.first().getByText(`${prefix} 6`, { exact: true })).toHaveCount(0);
  await expand.click();
  await expect(stacks.first().getByText(`${prefix} 6`, { exact: true })).toBeVisible();
  await expect(stacks.getByText(`${prefix} 1`, { exact: true })).toHaveCount(0);
  await expect(stacks.nth(1).getByRole("button", { name: /more$/ })).toHaveAttribute(
    "aria-expanded",
    "false",
  );
  await expect(page.locator(".sc-hours").getByText(prefix)).toHaveCount(0);
  await page.setViewportSize({ width: 320, height: 760 });
  await page.goto(`/week?view=list&week=${monday}`);
  await page.getByRole("button", { name: "Day", exact: true }).click();
  await expect(page).toHaveURL(/view=day/);
  await expect(stacks).toHaveCount(1);
  await expect(expand).toHaveAttribute("aria-expanded", "false");
});

test("a skip saved today stays on the original Sunday even with completed work hidden", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page);
  const sunday = addCalendarDays(mondayOfWeek(localDate()), -1);
  const title = `Sunday swim ${Date.now()}`;
  await createRecurringJob(page, title, { startDate: sunday, startTime: "18:00" });
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expectStatusMessage(page, "This occurrence was skipped and the next one is ready.");
  await page.goto(`/week?week=${sunday}&view=day`);
  const saved = page.getByRole("button", { name: new RegExp(title) });
  await expect(saved).toHaveAttribute("data-status", "Skipped");
  await expect(saved).toContainText("18:00–19:00");
  await page.getByRole("button", { name: "Recurring only" }).click();
  await page.getByLabel("Hide completed").check();
  await expect(saved).toHaveCount(1);
  await expect(saved).not.toContainText("✓");
  await saved.click();
  await expect(page.getByText("Due 20:00", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Open task", exact: true }).click();
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page.getByLabel("Hide completed")).toBeChecked();
  await expect(page.getByRole("button", { name: "Recurring only" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(saved).toHaveAttribute("data-status", "Skipped");
});

test("Schedule shares the selected date, project and filters and creates a plan only for Day", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page);
  await page.goto(`/week?view=day&project=${projectID}`);
  await page.getByRole("button", { name: "Next day" }).click();
  const tomorrow = addCalendarDays(localDate(), 1);
  await expect(page).toHaveURL(new RegExp(`week=${tomorrow}`));
  await page.getByRole("button", { name: "Recurring only" }).click();
  await page.getByLabel("Hide completed").check();
  await page.getByLabel("Full hours").check();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "share", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined });
  });
  await page.getByRole("button", { name: "Share page" }).click();
  const link = await page.getByRole("textbox", { name: "Link to share" }).inputValue();
  expect(Object.fromEntries(new URL(link).searchParams)).toEqual({
    project: projectID,
    week: tomorrow,
    view: "day",
    recurringOnly: "true",
    hideCompleted: "true",
  });
  await page.goto(link);
  await expect(page.getByLabel("Hide completed")).toBeChecked();
  await expect(page.getByLabel("Full hours")).not.toBeChecked();
  const newTask = page.getByRole("link", { name: "New task", exact: true });
  await newTask.click();
  await expect(page.locator('input[name="planningStartsOn"]')).toHaveValue(tomorrow);
  await expect(page.locator('input[name="planningEndsOn"]')).toHaveValue(tomorrow);
  await expect(page.locator('input[name="dueDate"]')).toHaveValue("");
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page).toHaveURL(/view=schedule/);
  await newTask.click();
  await expect(page.locator('input[name="planningEndsOn"]')).toHaveValue("");
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(page).not.toHaveURL(/week=\d/);
  await expect(page.getByLabel("Hide completed")).toBeChecked();
  await page.getByLabel("Hide completed").uncheck();
  await page.getByRole("button", { name: "All tasks", exact: true }).click();
  await expect(page).not.toHaveURL(/recurringOnly|hideCompleted/);
});

test("Schedule and daily task lists retry a failed read without a page reload", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page);
  const tomorrow = addCalendarDays(localDate(), 1);
  for (const [path, operation, success] of [
    [`/week?view=day&week=${tomorrow}`, "Week", ".sc-dates button:first-child"],
    [`/today?date=${tomorrow}`, "Day", '[data-slot="week-day"]'],
  ] as const) {
    let reads = 0;
    await page.route("**/graphql", (route) => {
      if (route.request().postDataJSON().operationName === operation) {
        reads++;
        if (reads === 1) return route.abort("failed");
      }
      return route.continue();
    });
    await page.goto(path);
    const retry = page.getByRole("button", { name: "Retry", exact: true });
    await expect(retry).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.dataset["beforeRetry"] = "1";
    });
    await retry.click();
    await expect(page.locator(success)).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("data-before-retry", "1");
    expect(reads).toBe(2);
    await page.unrouteAll({ behavior: "wait" });
  }
});

test("mobile day arrows stay on one row and completion periods use two equal rows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/login?returnTo=%2Ftoday");
  await login(page);
  const arrows = page.getByRole("navigation", { name: "Day navigation" }).getByRole("button");
  await expect(arrows).toHaveCount(3);
  const positions = await arrows.evaluateAll((buttons) =>
    buttons.map((b) => b.getBoundingClientRect().top),
  );
  expect(new Set(positions).size).toBe(1);
  await page.goto("/plan?period=month");
  const periods = page.getByRole("group", { name: "Completion period" }).getByRole("button");
  await expect(periods).toHaveCount(4);
  const rows = await periods.evaluateAll((buttons) =>
    buttons.map((b) => b.getBoundingClientRect().top),
  );
  expect(rows[0]).toBe(rows[1]);
  expect(rows[2]).toBe(rows[3]);
  expect(rows[1]).not.toBe(rows[2]);
  await periods.last().click();
  await expect(periods.last()).toHaveAttribute("aria-pressed", "true");
});
