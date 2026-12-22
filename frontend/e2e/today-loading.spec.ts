import { expect, type Page, test } from "@playwright/test";
import { fixtureDay, session } from "./schedule-fixture";

function gate() {
  let release = () => {};
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { pending, release };
}

async function mockToday(page: Page, issue?: string) {
  const profile = gate();
  const first = gate();
  const refresh = gate();
  const requests: string[] = [];
  const tomorrow = fixtureDay([[10, 0, "Пошта", "Дім"]], 2);
  const yesterday = fixtureDay([[11, 0, "Рахунок", "Дім"]], 0).tasks.slice(0, 1);
  const current = fixtureDay(
    [
      [9, 0, "Вода", "Дім"],
      [8.5, 12.5, "Робота", "Робота"],
      [16, 0, "Купити квиток", "Дім"],
    ],
    1,
  ).tasks.slice(0, 3);
  const ticket = current[2];
  if (ticket) {
    ticket.startAt = "2026-12-15T09:00:00+02:00";
    ticket.endAt = "2026-12-15T11:00:00+02:00";
  }
  await page.emulateMedia({ colorScheme: "dark" });
  await page.clock.install({ time: new Date("2026-12-15T07:10:00Z") });
  await page.route("**/graphql", async (route) => {
    const { operationName } = route.request().postDataJSON();
    if (operationName === "Session") await profile.pending;
    if (operationName === "TaskList" || operationName === "Day") {
      requests.push(operationName);
      await (requests.length === 1 ? first.pending : refresh.pending);
    }
    const items = (requests.length < 2 ? [...yesterday, ...current] : current).map((task) => ({
      ...task,
      labels: [],
      priority: "LOW",
      isOverdue: task.title === "Рахунок" || task.title === "Вода",
      project: { ...task.project, title: "Day" },
    }));
    await route.fulfill({
      json: {
        data: {
          session,
          projects: { __typename: "ProjectPage", items: [] },
          taskLabels: [],
          actionableTaskCount: items.length,
          activeWorkTaskCount: 1,
          day: {
            __typename: "DayView",
            day: tomorrow,
            issues: issue
              ? [
                  {
                    __typename: "TaskPageIssue",
                    code: issue,
                    message: "Incomplete forecast",
                    projectId: null,
                  },
                ]
              : [],
            isComplete: !issue,
          },
          tasks: {
            __typename: "TaskPage",
            items,
            page: 1,
            pageSize: 30,
            totalItems: items.length,
            totalPages: 1,
            hasMore: false,
            isComplete: true,
            issues: [],
          },
        },
      },
    });
  });
  return { profile, first, refresh, requests };
}

test("Today keeps its rows aligned through timezone, backlog and fresh reads", async ({ page }) => {
  const { profile, first, refresh, requests } = await mockToday(page);
  await page.goto("/today?date=2026-12-15");
  const nav = page.getByRole("navigation", { name: "Day navigation" });
  const loading = page.locator('[data-slot="task-loading-row"]');
  const rows = page
    .locator('[data-slot="card"]')
    .filter({ has: page.locator('[data-slot="task-content"]') });
  await expect(loading).toHaveCount(3);
  const navBox = await nav.boundingBox();
  const skeleton = await loading.first().boundingBox();
  expect(requests).toEqual([]);
  profile.release();
  await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
  await expect(page.getByText("Nothing left to finish today.")).toHaveCount(0);
  expect(await nav.boundingBox()).toEqual(navBox);
  expect(await loading.first().boundingBox()).toEqual(skeleton);
  first.release();
  await expect(rows).toHaveCount(4);
  expect(await rows.first().boundingBox()).toEqual(skeleton);
  await expect(page.getByRole("region", { name: "Needs attention" })).toContainText("Overdue");
  await expect(rows.first()).toContainText("11:00");
  await expect(rows.nth(1)).toContainText("09:00");
  await expect(rows.nth(1)).toContainText("Overdue");
  await expect(rows.nth(2)).toContainText("08:30–12:30");
  await expect(rows.nth(3)).toContainText("11:00");
  await expect(rows.nth(3)).toContainText("16:00");
  await expect(page.getByRole("heading", { name: /Finish today|Needs attention/i })).toHaveCount(0);
  await page.screenshot({ path: test.info().outputPath("today-backlog.png") });
  await page.clock.fastForward(60_000);
  await expect.poll(() => requests).toEqual(["TaskList", "TaskList"]);
  await expect(loading).toHaveCount(0);
  await expect(rows).toHaveCount(4);
  expect(await rows.first().boundingBox()).toEqual(skeleton);
  refresh.release();
  await expect(rows).toHaveCount(3);
  await expect(rows.first()).toContainText("Вода");
  await expect(rows.nth(1)).toContainText("Робота");
  await page.screenshot({ path: test.info().outputPath("today.png") });
  expect((await rows.first().boundingBox())?.y).toEqual(skeleton?.y);
  expect(await nav.boundingBox()).toEqual(navBox);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => document.documentElement.clientWidth),
  );
});

test("Today keeps its rows aligned at intermediate widths", async ({ page }) => {
  for (const width of [600, 768, 1024]) {
    await page.setViewportSize({ width, height: 850 });
    const { profile, first } = await mockToday(page);
    await page.goto("/today?date=2026-12-15");
    const loading = page.locator('[data-slot="task-loading-row"]').first();
    await expect(loading).toBeVisible();
    const skeleton = await loading.boundingBox();
    profile.release();
    await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    expect(await loading.boundingBox()).toEqual(skeleton);
    first.release();
    const firstRow = page.locator('[data-slot="card"]').filter({ hasText: "Рахунок" });
    await expect(firstRow).toBeVisible();
    expect(await firstRow.boundingBox()).toEqual(skeleton);
    await page.unrouteAll({ behavior: "ignoreErrors" });
  }
});

test("Today keeps its rows aligned when a neighbouring day loads", async ({ page }) => {
  const { profile, first, requests } = await mockToday(page);
  await page.goto("/today?date=2026-12-16");
  const loading = page.locator('[data-slot="task-loading-row"]').first();
  await expect(loading).toBeVisible();
  const pending = await loading.boundingBox();
  profile.release();
  await expect.poll(() => requests).toEqual(["Day"]);
  expect(await loading.boundingBox()).toEqual(pending);
  first.release();
  const day = page.locator('[data-slot="week-day"]');
  await expect(day).toHaveAttribute("data-date", "2026-12-16");
  await expect(day.getByRole("heading")).toHaveCount(0);
  await expect(day.getByRole("link", { name: /Add task for/ })).toBeVisible();
  const row = day.locator('[data-slot="card"]').first();
  expect((await row.boundingBox())?.y).toBe(pending?.y);
  expect((await row.boundingBox())?.width).toBe(pending?.width);
});

for (const issue of ["PROJECTION_UNAVAILABLE", "UPSTREAM_PARTIAL"]) {
  test(`Today keeps its rows only for forecast warnings on a neighbouring day (${issue})`, async ({
    page,
  }) => {
    const { profile, first } = await mockToday(page, issue);
    profile.release();
    first.release();
    await page.goto("/today?date=2026-12-16");
    await expect(page.getByRole("alert")).toContainText("Incomplete forecast");
    await expect(page.locator('[data-slot="week-day"]')).toHaveCount(
      issue === "PROJECTION_UNAVAILABLE" ? 1 : 0,
    );
  });
}
