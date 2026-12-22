import { expect, type Page, test } from "@playwright/test";
import { overlapDays, session } from "./schedule-fixture";

async function mockWeek(page: Page, hold?: Promise<void>, twelve = false) {
  const reads: string[] = [];
  const days = overlapDays();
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
    if (operationName === "Week") {
      reads.push(variables.input.containing ?? "current");
      await hold;
    }
    const next = variables?.input?.containing === "2026-12-21";
    await route.fulfill({
      json: {
        data: {
          session: { ...session, use12HourTime: twelve },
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

test("Schedule home keeps the grid anchored and all overlapping tasks reachable", async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  let release = () => {};
  await mockWeek(
    page,
    new Promise<void>((resolve) => {
      release = resolve;
    }),
  );
  await page.goto("/");
  const loading = page.getByRole("status", { name: "Loading schedule" });
  await expect(loading).toBeVisible();
  const top = () => page.locator(".sc-hours").evaluate((el) => el.getBoundingClientRect().top);
  const before = await top();
  release();
  await expect(page.locator(".sc-column .sc-block").first()).toBeVisible();
  expect(Math.abs((await top()) - before)).toBeLessThan(1);
  await page.locator(".sc-dates button").nth(1).click();
  const blocks = page.locator(".sc-column .sc-block");
  await expect(blocks).toHaveCount(9);
  const rects = await blocks.evaluateAll((els) =>
    els.map((el) => el.getBoundingClientRect().toJSON()),
  );
  const [job, first, left, right, last, a, b, c, coffee] = rects;
  const timeBottom = (i: number) =>
    blocks
      .nth(i)
      .locator("small")
      .first()
      .evaluate((el) => el.getBoundingClientRect().bottom);
  expect(await timeBottom(0)).toBeLessThan(first.top);
  expect(first.x).toBeGreaterThan(job.x);
  expect(last.right).toBeLessThan(job.right);
  expect(last.bottom).toBeLessThan(job.bottom);
  expect(left.top).toBe(right.top);
  expect(left.right).toBeLessThan(right.x);
  expect(left.x).toBeGreaterThan(job.x);
  expect(right.right).toBeLessThan(job.right);
  expect(a.width).toBe(job.width);
  expect(a.bottom).toBeLessThan(b.y);
  expect(b.bottom).toBeLessThan(c.y);
  expect(c.bottom).toBeLessThan(coffee.y);
  await test.info().attach("Deadlines", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
  const stack = page.locator('.sc-column [data-layout="stack"]');
  await expect(stack).toHaveCount(3);
  for (const marker of await stack.all()) {
    await expect(marker).toContainText("15:00");
    const title = await marker.locator("strong").innerText();
    await marker.click();
    await expect(page.getByRole("dialog")).toContainText(title);
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.locator(".sc-dates button").nth(2).click();
  await expect(blocks).toHaveCount(3);
  await expect(page.locator(".sc-inset")).toHaveCount(2);
  for (const i of [0, 1]) {
    const top = await blocks.nth(i + 1).evaluate((el) => el.getBoundingClientRect().top);
    expect(await timeBottom(i)).toBeLessThan(top);
  }
  const widths = await blocks.evaluateAll((els) => els.map((el) => el.clientWidth));
  expect(widths).toEqual([...widths].sort((a, b) => b - a));
  expect(new Set(widths).size).toBe(3);
  await test.info().attach("Layers", { body: await page.screenshot(), contentType: "image/png" });
});

test("Schedule home keeps the same toolbar and selected state across all three views", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reads = await mockWeek(page);
  await page.goto("/week?week=2026-12-16&view=day");
  await expect(page.locator(".sc-column")).toHaveCount(1);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  const controls = page.locator(".sc-header h1, .sc-nav button, .sc-project");
  const positions = () =>
    controls.evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return { x, y, width, height };
      }),
    );
  await expect(controls).toHaveCount(8);
  const initial = await positions();
  const active = page.locator('.sc-nav [aria-pressed="true"]');
  const background = await active.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.getByRole("button", { name: "Recurring only" }).click();
  await page.getByLabel("Hide completed").check();
  expect(reads).toEqual(["2026-12-16"]);
  for (const name of ["Week", "Week list", "Day"]) {
    await page.getByRole("button", { name, exact: true }).click();
    await expect(active).toHaveAccessibleName(name);
    await expect(active).toHaveCSS("background-color", background);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Schedule");
    if (name === "Week list") {
      await expect(page.locator('[data-slot="week-day"]')).toHaveCount(7);
      await expect(page.getByLabel("Hide completed")).toHaveCount(0);
    } else {
      await expect(page.locator(".sc-dates button")).toHaveCount(7);
      await expect(page.getByLabel("Hide completed")).toBeChecked();
      await expect(page.getByRole("button", { name: "Recurring only" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
    }
    expect(await positions()).toEqual(initial);
  }
  await expect(page.locator('.sc-dates [aria-pressed="true"]')).toHaveText(/16/);
});

test("Schedule home shows one planned finish with the later deadline", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await mockWeek(page);
  await page.goto("/week?week=2026-12-17&view=day");
  const ticket = page.getByRole("button", { name: /Купити квиток/ });
  await expect(ticket).toHaveCount(1);
  await expect(ticket).toHaveAttribute("data-kind", "plan");
  const times = ticket.locator("small");
  await expect(times).toHaveText("11:00 · Due 16:00");
  expect(await times.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("ticket.png") });
  await ticket.press("Enter");
  await expect(page.getByText("Due 16:00", { exact: true })).toBeVisible();
  await expect(page.getByText(/Plan 11:00 .*Scheduled/)).toBeVisible();
});

test("Schedule home fits both ticket times in a narrow 12-hour week", async ({ page }) => {
  await mockWeek(page, undefined, true);
  await page.goto("/week?week=2026-12-17&view=schedule");
  const ticket = page.getByRole("button", { name: /Купити квиток/ });
  await expect(ticket.locator("small")).toHaveText("11:00 AM · Due 4:00 PM");
  await expect(page.locator(".sc-column")).toHaveCount(7);
  const bounds = await ticket
    .locator("small, small span")
    .evaluateAll((elements) =>
      elements.map((el) => [el.scrollWidth - el.clientWidth, el.scrollHeight - el.clientHeight]),
    );
  expect(bounds).toEqual([
    [0, 0],
    [0, 0],
  ]);
});
