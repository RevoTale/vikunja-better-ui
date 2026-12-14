import { expect, test } from "@playwright/test";
import { login } from "./app-actions";
import { graphQLOperation } from "./app-api";

import { fixtureDay, palette, sessions } from "./schedule-fixture";

test("schedule aligns shared hours and explains every visible category", async ({ page }) => {
  await page.goto("/login");
  await login(page);
  let incomplete = false;
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) !== "Week") return route.continue();
    const week = {
      __typename: "WeekView",
      startsOn: "2026-12-14",
      endsOn: "2026-12-20",
      days: sessions.map(fixtureDay),
      isComplete: !incomplete,
      issues: incomplete
        ? [
            {
              __typename: "TaskPageIssue",
              code: "PROJECTION_UNAVAILABLE",
              message: "Some repeats could not be forecast.",
              projectId: null,
            },
          ]
        : [],
    };
    await route.fulfill({ json: { data: { week } } });
  });
  await page.goto("/week?view=schedule&week=2026-12-14");
  const lunches = page.getByRole("button", { name: /Обід/ });
  await expect(lunches).toHaveCount(7);
  expect(
    await lunches.evaluateAll(
      (nodes) => new Set(nodes.map((node) => node.getBoundingClientRect().top)).size,
    ),
  ).toBe(1);
  await expect(page.locator(".sc-stack .sc-block")).toHaveCount(7);
  await test.info().attach("Label colors", {
    body: await page.screenshot({ fullPage: true }),
    contentType: "image/png",
  });
  const help = page.getByRole("button", { name: "Colors and symbols" });
  await help.focus();
  await page.keyboard.press("Enter");
  for (const label of Object.keys(palette))
    await expect(page.getByText(label, { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(help).toBeFocused();
  await page.emulateMedia({ colorScheme: "dark" });
  await test.info().attach("Dark week", {
    body: await page.screenshot({ fullPage: true, animations: "disabled" }),
    contentType: "image/png",
  });
  incomplete = true;
  await page.reload();
  await expect(page.getByRole("alert")).toContainText("Some repeats could not be forecast.");
  await expect(lunches).toHaveCount(7);
});
