import { expect, test } from "@playwright/test";
import { login } from "./app-actions";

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
  await page.getByRole("link", { name: "Back", exact: true }).click();
  await expect(page).toHaveURL(/\/today\?project=all&page=1$/);
  await expect(navigation).toHaveAttribute("data-test-shell", "original");
});
