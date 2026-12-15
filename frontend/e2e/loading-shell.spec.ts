import { expect, test } from "@playwright/test";
import { login } from "./app-actions";
import { vikunjaTimezone } from "./app-fixture";

test("cold startup reserves the shell and Back keeps the app document", async ({ page }) => {
  await page.goto("/login");
  await login(page);

  let releaseScript = () => {};
  const held = new Promise<void>((resolve) => {
    releaseScript = resolve;
  });
  const entryScript = /\/assets\/index-[^/]+\.js$/;
  await page.route(entryScript, async (route) => {
    await held;
    await route.continue();
  });
  try {
    await page.goto("/today?project=all&page=1", { waitUntil: "commit" });
    const startup = page.getByRole("status").filter({ hasText: "Opening app…" });
    await expect(startup).toBeVisible();
    await expect(startup).toHaveCSS("min-height", `${page.viewportSize()?.height}px`);
    releaseScript();
    await expect(page.getByRole("heading", { name: "Today", exact: true })).toBeVisible();
    await expect(startup).toBeHidden();
  } finally {
    releaseScript();
    await page.unroute(entryScript);
  }

  const navigation = page.locator('nav[aria-label="Main navigation"]:visible');
  await navigation.evaluate((element) => element.setAttribute("data-test-shell", "original"));
  await page.getByRole("link", { name: "New task", exact: true }).click();
  await expect(page.locator('header a[href^="/tasks/new"]')).toHaveCount(0);
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/today\?project=all&page=1$/);
  await expect(navigation).toHaveAttribute("data-test-shell", "original");
});

test("the header keeps its height and full creation names across task views", async ({ page }) => {
  await page.goto("/login?returnTo=%2Ftoday");
  await login(page);
  const narrow = (page.viewportSize()?.width ?? 0) < 640;
  const header = page.locator("header.app-safe-header");
  const timezone = page.locator('[data-slot="timezone"]:visible');
  const heights: number[] = [];
  for (const [path, action] of [
    ["/today", "New task"],
    ["/recurring", "New recurring task"],
    ["/jobs", "New timed session"],
  ] as const) {
    if (path !== "/today") await page.goto(path);
    const create = header.getByRole("link", { name: action, exact: true });
    await expect(create).toHaveText(narrow ? "New" : action, { useInnerText: true });
    await expect(timezone).toHaveText(`Timezone ${vikunjaTimezone}`);
    await expect(timezone).toHaveCSS("white-space", "nowrap");
    expect(await timezone.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    heights.push(await header.evaluate((el) => el.getBoundingClientRect().height));
  }
  expect(new Set(heights).size).toBe(1);
});
