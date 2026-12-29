import { expect, test } from "@playwright/test";
import { blockBrowserVikunjaCalls, createTask, login } from "./app-actions";
import { graphQLOperation, hasLabelTitle, searchTasks, vikunjaTask } from "./app-api";

test("Skip sends loaded occurrence, refetches conflict and never retries automatically", async ({
  page,
}) => {
  await page.goto("/today");
  await login(page);
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  const id = await createTask(page, "recurring task", `Skip conflict ${Date.now()}`);
  const before = await vikunjaTask(id);
  let skips = 0;
  let reads = 0;
  await page.route("**/graphql", async (route) => {
    const operation = graphQLOperation(route.request().postData());
    if (operation === "TaskDetails") reads++;
    if (operation !== "SkipRecurringTask") return route.continue();
    skips++;
    const body = route.request().postDataJSON();
    expect(new Date(body.variables.input.expectedDueAt).getTime()).toBe(
      new Date(before.due_date).getTime(),
    );
    // Let the real resolver reject a stale expected due instant.
    body.variables.input.expectedDueAt = new Date(
      Date.parse(before.due_date) - 86400000,
    ).toISOString();
    return route.continue({ postData: JSON.stringify(body) });
  });
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText(
    "The occurrence changed. Check the next due date and History",
  );
  await expect.poll(() => reads).toBeGreaterThan(0);
  expect(skips).toBe(1);
  expect(await vikunjaTask(id)).toEqual(before);
});

test("Skip partial archival feedback never claims confirmed History", async ({ page }) => {
  await page.goto("/today");
  await login(page);
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await createTask(page, "recurring task", `Skip partial ${Date.now()}`);
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) !== "SkipRecurringTask")
      return route.continue();
    return route.fulfill({
      json: {
        data: {
          skipRecurringTask: {
            __typename: "CompletionPayload",
            status: "CONFIRMED_REPAIR_REQUIRED",
            completedTask: null,
            renewedTask: null,
            repairCapability: null,
            missingMarkers: [],
            remainingRepairSteps: ["CREATE_HISTORY_SNAPSHOT"],
          },
        },
      },
    });
  });
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "History still needs repair" }),
  ).toBeVisible();
  await expect(
    page.getByText("The renewed task and skipped History entry were repaired."),
  ).toHaveCount(0);
});

test("Skip reports missing links separately from a saved outcome", async ({ page }) => {
  await page.goto("/today");
  await login(page);
  await createTask(page, "recurring task", `Skip links ${Date.now()}`);
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) !== "SkipRecurringTask")
      return route.continue();
    return route.fulfill({
      json: {
        data: {
          skipRecurringTask: {
            status: "CONFIRMED_REPAIR_REQUIRED",
            completedTask: null,
            nextOccurrence: null,
            repairCapability: "fixture",
            missingMarkers: [],
            remainingRepairSteps: ["COPY_RELATED_LINKS"],
          },
        },
      },
    });
  });
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Skip saved in History. Some related links still need repair." }),
  ).toBeVisible();
  await expect(page.getByRole("button", { name: "Repair recurring task" })).toBeEnabled();
});

test("a lost Skip response never leads to a second renewal", async ({ page }) => {
  await blockBrowserVikunjaCalls(page);
  await page.goto("/today");
  await login(page);
  const title = `Lost Skip response ${Date.now()}`;
  const id = await createTask(page, "recurring task", title);
  const before = await vikunjaTask(id);
  let skips = 0;
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) !== "SkipRecurringTask")
      return route.continue();
    skips++;
    const response = await route.fetch();
    expect(response.ok()).toBe(true);
    await route.abort("failed");
  });
  await page.getByRole("button", { name: "Skip", exact: true }).click();
  await expect(page.getByRole("alert")).toContainText("Check the next due date and History");
  const renewed = await vikunjaTask(id);
  expect(renewed.done).toBe(false);
  expect(renewed.due_date).not.toBe(before.due_date);
  const history = (await searchTasks(title)).filter(
    (task) => task.title === title && String(task.id) !== id,
  );
  expect(history).toHaveLength(1);
  expect(history[0]?.done).toBe(true);
  expect(history[0]?.due_date).toBe(before.due_date);
  expect(hasLabelTitle(history[0] ?? {}, "vbu:skipped")).toBe(true);
  expect(hasLabelTitle(history[0] ?? {}, "vbu:recurrence-history")).toBe(true);
  expect(skips).toBe(1);
});
