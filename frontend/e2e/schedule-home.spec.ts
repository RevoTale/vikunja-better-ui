import { expect, type Page, test } from "@playwright/test";
import { fixtureDay, sessions } from "./schedule-fixture";

async function mockWeek(page: Page) {
  const reads: string[] = [];
  const session = {
    __typename: "Session",
    authenticated: true,
    csrfToken: null,
    expiresAt: null,
    use12HourTime: false,
    vikunjaUser: {
      __typename: "VikunjaUser",
      id: "1",
      username: "tester",
      timezone: "Europe/Kyiv",
      weekStart: 1,
      defaultProjectId: null,
    },
  };
  const days = sessions.map(fixtureDay);
  days[0] = fixtureDay(
    [
      [9, 12, "Розробка", "Робота"],
      [10, 10.5, "Дзвінок", "Дім"],
      [11, 11.5, "Рев’ю", "Спорт"],
      [13, 14, "Обід", "Дім"],
    ],
    0,
  );
  const week = {
    __typename: "WeekView",
    startsOn: "2026-12-14",
    endsOn: "2026-12-20",
    days,
    isComplete: true,
    issues: [],
  };
  await page.clock.setFixedTime(new Date("2026-12-13T22:30:00Z"));
  await page.route("**/graphql", async (route) => {
    const { operationName, variables } = route.request().postDataJSON();
    if (operationName === "Week") reads.push(variables.input.containing ?? "current");
    const next = variables?.input?.containing === "2026-12-21";
    await route.fulfill({
      json: {
        data: {
          session,
          projects: { __typename: "ProjectPage", items: [] },
          actionableTaskCount: 3,
          activeWorkTaskCount: 2,
          week: next
            ? {
                ...week,
                startsOn: "2026-12-21",
                endsOn: "2026-12-27",
                days: days.map((d, i) => ({ ...d, date: `2026-12-${21 + i}`, tasks: [] })),
              }
            : week,
        },
      },
    });
  });
  return reads;
}

async function swipe(page: Page, dx: number, dy = 0) {
  const client = await page.context().newCDPSession(page);
  const touch = (type: "touchStart" | "touchMove" | "touchEnd", n: number) =>
    client.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: 160 + dx * n, y: 390 + dy * n }],
    });
  await touch("touchStart", 0);
  await touch("touchMove", 0.5);
  await touch("touchMove", 1);
  await touch("touchEnd", 1);
  await client.detach();
}

test("Schedule home keeps today in profile time and loads each week once", async ({
  page,
  browserName,
}) => {
  const reads = await mockWeek(page);
  const mobile = (page.viewportSize()?.width ?? 0) < 768;
  await page.goto("/");
  await expect(page.locator(".sc-column")).toHaveCount(mobile ? 1 : 7);
  await expect(page.locator('.sc-dates [aria-current="date"]')).toHaveText(/14/);
  if (!mobile) {
    await test.info().attach("Week", { body: await page.screenshot(), contentType: "image/png" });
    await page.locator(".sc-dates button").first().click();
  }
  const selected = page.locator('.sc-dates [aria-pressed="true"]');
  await expect(selected).toHaveText(/14/);
  const outer = page.locator(".sc-hours .sc-block").first();
  const inner = page.locator(".sc-inset").first();
  await expect(inner).toContainText("Дзвінок");
  const a = await outer.boundingBox(),
    b = await inner.boundingBox();
  if (!a || !b) throw Error("Missing schedule bounds");
  expect(b.x).toBeGreaterThan(a.x);
  expect(b.width).toBeLessThan(a.width);
  expect(b.y + b.height).toBeLessThan(a.y + a.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await test.info().attach("Day", { body: await page.screenshot(), contentType: "image/png" });
  if (mobile && browserName === "chromium") {
    await swipe(page, -112);
    await expect(selected).toHaveText(/15/);
    await expect(page.getByRole("link", { name: "Open task" })).toHaveCount(0);
    await swipe(page, 112);
    await expect(selected).toHaveText(/14/);
    await swipe(page, 8, 80);
    await expect(selected).toHaveText(/14/);
  }
  await page.locator(".sc-dates button").last().click();
  await expect(selected).toHaveText(/20/);
  expect(reads).toEqual(["current"]);
  await page.getByRole("button", { name: "Next day", exact: true }).click();
  await expect(selected).toHaveText(/21/);
  await expect(page.getByText("No tasks for this day with these filters.")).toBeVisible();
  await expect.poll(() => reads).toEqual(["current", "2026-12-21"]);
  await page.getByRole("button", { name: "Today", exact: true }).click();
  await expect(selected).toHaveText(/14/);
  await inner.click();
  await expect(page.getByRole("link", { name: "Open task" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Week list", exact: true }).click();
  await expect(page).toHaveURL(/view=list/);
});
