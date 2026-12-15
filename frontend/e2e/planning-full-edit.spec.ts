import { expect, type Page, test } from "@playwright/test";
import { login } from "./app-actions";
import { addCalendarDays, localDate, localDateTime, selectDate } from "./app-calendar";
import { discussionFixture, discussionGraphQL } from "./discussion-fixture";

test("full editor retains exact scheduling and validates existing planning deadlines", async ({
  page,
}) => {
  const { taskId, csrfToken } = await discussionFixture(page);
  const start = localDate();
  const finish = addCalendarDays(start, 30);
  const deadline = addCalendarDays(finish, 1);
  await page.goto(`/tasks/${taskId}/edit`);
  await expect(page.getByLabel("Available from time", { exact: true })).toBeVisible();
  await page.getByText("Shift schedule", { exact: true }).click();
  await expect(page.getByRole("button", { name: "Apply shift to fields" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Do once", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "This month", exact: true })).toHaveCount(0);
  const delayed = addCalendarDays(start, 2);
  await selectDate(page, "Available from date", delayed);
  await selectDate(page, "Planned finish date", finish);
  await selectDate(page, "Deadline date", deadline);
  await expect(page.getByLabel("Shift target", { exact: true })).toContainText("Whole schedule");
  for (const label of ["Available from", "Planned finish", "Deadline"]) {
    await expect(page.getByText(new RegExp(`^${label}: .*→`))).toBeVisible();
  }
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?`));
  const read = () =>
    discussionGraphQL<{ task: { startAt: string; endAt: string; dueAt: string } }>(
      page,
      "query($id: ID!) { task(id: $id) { startAt endAt dueAt } }",
      { id: taskId },
      csrfToken,
    );
  const planned = (await read()).task;
  expect(localDateTime(planned.startAt)).toBe(`${delayed}T00:00`);
  expect(new Date(planned.endAt).getUTCSeconds()).toBe(59);
  expect(localDateTime(planned.endAt)).toBe(`${finish}T23:59`);
  await page.goto(`/tasks/${taskId}/edit`);
  await expect(page.getByLabel("Available from time", { exact: true })).toBeVisible();
  await page.getByLabel("Title", { exact: true }).fill("Preserved planning precision");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?`));
  expect((await read()).task).toEqual(planned);
  await page.goto(`/tasks/${taskId}/edit`);
  await selectDate(page, "Deadline date", addCalendarDays(finish, -1));
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeDisabled();
  await expect(page.getByRole("alert")).toContainText("deadline");
  await selectDate(page, "Deadline date", finish);
  await page.getByLabel("Deadline time", { exact: true }).fill("10:00");
  await expect(page.getByRole("button", { name: "Save changes", exact: true })).toBeEnabled();
  await page.getByLabel("Planned finish time", { exact: true }).fill("09:00");
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(page).toHaveURL(new RegExp(`/tasks/${taskId}\\?`));
  expect((await read()).task.endAt).not.toBe(planned.endAt);
});

test("shifting an untimed deadline by an hour carries over to the next day", async ({ page }) => {
  await page.goto("/login");
  await login(page);
  await page.goto("/tasks/new?type=one-time");
  const day = addCalendarDays(localDate(), 1);
  await selectDate(page, "Deadline (optional)", day);
  await page.getByText("Shift deadline", { exact: true }).click();
  await expect(page.getByText(/^Deadline: .* → .*00:59/)).toBeVisible();
  await page.getByRole("button", { name: "Apply shift to fields" }).click();
  await expect(page.locator('input[name="dueDate"]')).toHaveValue(addCalendarDays(day, 1));
  await expect(page.getByLabel("Deadline time (optional)", { exact: true })).toHaveValue("00:59");
});

test("creation heading and shift target follow the draft without moving the plan", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page);
  const day = addCalendarDays(localDate(), 1);
  await page.goto(`/tasks/new?type=one-time&date=${day}&returnTo=%2Ftoday`);
  await expectCreationType(page, "one-time task");
  await page.getByLabel("Title", { exact: true }).fill("Pick up the keys");
  await selectDate(page, "Deadline (optional)", addCalendarDays(day, 2));
  const time = page.getByLabel("Deadline time (optional)", { exact: true });
  await time.fill("16:00");
  await page.getByText("Shift deadline", { exact: true }).click();
  await expect(page.getByLabel("Shift target", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/^Deadline: .*16:00 → .*17:00/)).toBeVisible();
  await page.getByRole("button", { name: "Apply shift to fields" }).click();
  await expect(time).toHaveValue("17:00");
  await expect(page.locator('input[name="planningStartsOn"]')).toHaveValue(day);
  await expect(page.locator('input[name="planningEndsOn"]')).toHaveValue(day);
  const timed = page.getByLabel("Schedule a timed session", { exact: true });
  await timed.check();
  await expectCreationType(page, "timed session");
  await expect(page.getByText("Shift start", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Repeat", exact: true }).click();
  await expectCreationType(page, "recurring timed session");
  await timed.uncheck();
  await expectCreationType(page, "recurring task");
  await expect(page.getByText("Shift first due date", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Do once", exact: true }).click();
  await expect(time).toHaveValue("17:00");
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Pick up the keys");
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(page).toHaveURL((url) => url.pathname === "/today");
});

async function expectCreationType(page: Page, label: string) {
  await expect(page.getByRole("heading", { name: `New ${label}`, exact: true })).toBeVisible();
  const submit = page.getByRole("button", { name: `Create ${label}`, exact: true });
  await expect(submit).toHaveCSS("min-height", "44px");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}
