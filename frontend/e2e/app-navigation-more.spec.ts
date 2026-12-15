import AxeBuilder from "@axe-core/playwright";
import { expect, type Page, test } from "@playwright/test";
import { login } from "./app-actions";
import { graphQLOperation } from "./app-api";
import { emptyProjectID, projectID, vikunjaToken, vikunjaURL } from "./app-fixture";
import { chooseSelectOption } from "./app-layout";
import { discussionGraphQL } from "./discussion-fixture";

test("More keeps secondary task views and activity out of the primary navigation", async ({
  page,
}) => {
  await page.goto("/login?returnTo=%2Ftoday");
  await login(page);

  const primary = page.locator('nav[aria-label="Main navigation"]:visible');
  await expect(primary.getByRole("link", { name: "Today" })).toBeVisible();
  await expect(primary.getByRole("link", { name: "Schedule" })).toBeVisible();
  await expect(primary.getByRole("link", { name: /^Active/ })).toBeVisible();
  const mobile = (page.viewportSize()?.width ?? 0) < 1024;
  await expect(primary.getByRole("link", { name: "More" })).toHaveCount(mobile ? 1 : 0);
  await expect(primary.getByRole("link", { name: "Timed sessions" })).toHaveCount(0);
  await expect(primary.getByRole("link", { name: "Long term" })).toHaveCount(0);
  await expect(primary.getByRole("link", { name: "History" })).toHaveCount(0);

  if (mobile) {
    await primary.getByRole("link", { name: "More" }).click();
    await expect(page.getByRole("heading", { name: "More", exact: true })).toBeVisible();
    await expect(
      page.getByText("Tasks due more than seven days from now or with no deadline."),
    ).toBeVisible();
  }
  const views = page.getByRole("navigation", { name: "More views" });
  for (const name of [
    "Recurring",
    "This month",
    "This year",
    "Custom period",
    "Timed sessions",
    "Long term",
    "History",
    "Last 14 days",
    "All-time activity",
  ]) {
    await expect(views.getByRole("link", { name: new RegExp(`^${name}`) })).toBeVisible();
  }
  expect(
    (
      await new AxeBuilder({ page })
        .include('nav[aria-label="More views"]')
        .include("main")
        .analyze()
    ).violations,
  ).toEqual([]);

  await views.getByRole("link", { name: /^Timed sessions/ }).click();
  await expect(page).toHaveURL(/\/jobs/);
  await expect(page.getByRole("heading", { name: "Timed sessions", exact: true })).toBeVisible();
  const current = mobile
    ? primary.getByRole("link", { name: "More" })
    : views.getByRole("link", { name: /^Timed sessions/ });
  await expect(current).toHaveAttribute("aria-current", "page");
});

test("signed-in activity keeps app navigation without public data requests", async ({ page }) => {
  await page.goto("/login?returnTo=%2Ftoday");
  await login(page);
  let publicReads = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/public/v1/")) publicReads++;
  });
  const mobile = (page.viewportSize()?.width ?? 0) < 1024;
  const main = page.getByRole("navigation", { name: "Main navigation" });
  const more = main.getByRole("link", { name: "More" });
  if (mobile) await more.click();
  for (const [name, path] of [
    ["Last 14 days", "/activity"],
    ["All-time activity", "/all-time-activity"],
  ] as const) {
    const link = page.getByRole("link", { name: new RegExp(`^${name}`) });
    await link.click();
    await expect(page).toHaveURL((url) => url.pathname === path);
    await expect(page.getByText("Current private data.", { exact: false })).toBeVisible();
    await expect(main.getByRole("link", { name: "Schedule" })).toBeVisible();
    await expect(mobile ? more : link).toHaveAttribute("aria-current", "page");
    await expect(page.getByRole("link", { name: "Back to app" })).toHaveCount(0);
    await expect(page.getByRole("main")).toHaveCount(1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  }
  await page.getByRole("link", { name: "New task", exact: true }).click();
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/all-time-activity$/);
  await expect(page.getByText("Current private data.", { exact: false })).toBeVisible();
  expect(publicReads).toBe(0);
});

test("Active work count stays visible across routes and independent of list filters", async ({
  page,
  request,
}) => {
  const headers = { Authorization: `Bearer ${vikunjaToken}` };
  const now = Date.now();
  const created = await request.post(`${vikunjaURL}/api/v2/projects/${projectID}/tasks`, {
    headers,
    data: {
      title: `Active navigation count ${now}`,
      start_date: new Date(now - 86_400_000).toISOString(),
      end_date: new Date(now + 86_400_000).toISOString(),
    },
  });
  expect(created.ok()).toBe(true);
  const task = (await created.json()) as { id: number };
  try {
    await page.goto("/login?returnTo=%2Ftoday");
    await login(page);
    const { all, filtered } = await discussionGraphQL<{
      all: { totalItems: number };
      filtered: { totalItems: number };
    }>(
      page,
      `query($project: ID!) {
        all: tasks(input: {scope: ACTIVE, pageSize: 1}) {totalItems}
        filtered: tasks(input: {scope: ACTIVE, projectId: $project, pageSize: 1}) {totalItems}
      }`,
      { project: emptyProjectID },
    );
    expect(all.totalItems).toBeGreaterThan(filtered.totalItems);
    const link = activeNavigationLink(page);
    const badge = link.locator('[data-slot="active-work-count"]');
    await expect(badge).toBeVisible();
    await expect(badge).toHaveText(String(all.totalItems));
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
    const titleCount = page
      .getByRole("heading", { level: 1, name: /^Active work/ })
      .getByRole("img");
    await expect(titleCount).toHaveText(String(all.totalItems));
    await chooseSelectOption(page, "Project", "E2E Empty Project");
    await expect(titleCount).toHaveText(String(filtered.totalItems));
    await expect(badge).toHaveText(String(all.totalItems));
    await page.goto(`/tasks/${task.id}`);
    await expect(badge).toHaveText(String(all.totalItems));
    await page.getByRole("button", { name: "Complete task", exact: true }).click();
    await expect(badge).toHaveText(String(all.totalItems - 1));
  } finally {
    const removed = await request.delete(`${vikunjaURL}/api/v2/tasks/${task.id}`, { headers });
    expect(removed.ok()).toBe(true);
  }
});

test("Active work count shows a confirmed zero only after a successful read", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  let fail = true;
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) !== "ActiveWorkTaskCount")
      return route.continue();
    await gate;
    return route.fulfill({
      json: fail
        ? { errors: [{ message: "Count unavailable" }] }
        : { data: { activeWorkTaskCount: 0 } },
    });
  });
  try {
    await page.goto("/login?returnTo=%2Ftoday");
    await login(page);
    const badge = activeNavigationLink(page).locator('[data-slot="active-work-count"]');
    await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    await expect(badge).toHaveAttribute("aria-busy", "true");
    await expect(badge).not.toHaveText("0");
    release();
    await expect(badge).toHaveAccessibleName(/unavailable/i);
    await expect(badge).not.toHaveText("0");
    fail = false;
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    await expect(badge).toHaveText("0");
    await expect(badge).toBeVisible();
    await expect(badge).toHaveAttribute("aria-busy", "false");
  } finally {
    release();
  }
});

test("Active work count stays busy when returning to a page during refresh", async ({ page }) => {
  let release = () => {};
  const heldRead = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) !== "ActiveWorkTaskCount")
      return route.continue();
    const count = ++reads;
    if (count === 2) await heldRead;
    return route.fulfill({ json: { data: { activeWorkTaskCount: count } } });
  });
  try {
    await page.goto("/login?returnTo=%2Ftoday");
    await login(page);
    const badge = activeNavigationLink(page).locator('[data-slot="active-work-count"]');
    await expect(badge).toHaveText("1");
    const navigation = page.getByRole("navigation", { name: "Main navigation" });
    await navigation.getByRole("link", { name: "Schedule" }).click();
    await expect.poll(() => reads).toBe(2);
    const today = navigation.getByRole("link", { name: /^Today/ });
    await today.click();
    await expect(today).toHaveAttribute("aria-current", "page");
    await expect(badge).toHaveAttribute("aria-busy", "true");
    await expect(badge).toHaveText("1");
    release();
    await expect(badge).toHaveText("3");
    await expect(badge).toHaveAttribute("aria-busy", "false");
  } finally {
    release();
  }
});

function activeNavigationLink(page: Page) {
  return page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: /^Active/ });
}
