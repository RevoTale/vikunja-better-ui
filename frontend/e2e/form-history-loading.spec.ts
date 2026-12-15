import { expect, type Page, test } from "@playwright/test";
import { login } from "./app-actions";
import { graphQLOperation } from "./app-api";

async function holdOperation(page: Page, operation: string) {
  let release = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) === operation) await gate;
    await route.continue();
  });
  return release;
}

test("creation and editing keep their headings and field geometry while loading", async ({
  page,
}) => {
  await page.goto("/login");
  await login(page);
  const releaseProjects = await holdOperation(page, "Projects");
  try {
    await page.goto("/tasks/new?type=one-time");
    await expect(page.getByRole("heading", { name: "New one-time task" })).toBeVisible();
    await expect(page.getByText("Loading creation form")).toBeVisible();
  } finally {
    releaseProjects();
  }
  const title = page.getByRole("textbox", { name: "Title", exact: true });
  const project = page.getByRole("combobox", { name: "Project", exact: true });
  await expect(title).toBeEditable();
  const projectPosition = () =>
    project.evaluate((element) => element.getBoundingClientRect().top + window.scrollY);
  const projectTop = await projectPosition();
  const create = page.getByRole("button", { name: "Create one-time task", exact: true });
  await create.click();
  await expect(title).toBeFocused();
  await expect(title).toHaveAttribute("aria-invalid", "true");
  await expect.poll(projectPosition).toBe(projectTop);
  await title.fill("Stable task editor");
  await create.click();
  await expect(page.getByRole("heading", { name: "Stable task editor" })).toBeVisible();

  const path = new URL(page.url()).pathname;
  const releaseTask = await holdOperation(page, "TaskDetails");
  try {
    await page.goto(`${path}/edit`);
    await expect(page.getByRole("heading", { name: "Edit task" })).toBeVisible();
    await expect(page.getByText("Loading task editor")).toBeVisible();
    await expect(page.getByRole("link", { name: "Back to task" })).toBeVisible();
  } finally {
    releaseTask();
  }
  await expect(title).toHaveValue("Stable task editor");
  const cancel = page.getByRole("link", { name: "Cancel", exact: true });
  await expect(cancel).toBeVisible();
  await expect(cancel).toHaveCSS("min-height", "44px");
  await expect(page.getByRole("button", { name: "Save changes" })).toHaveCSS("min-height", "44px");
  await title.fill("Unsubmitted title");
  await cancel.click();
  await expect(page).toHaveURL((url) => url.pathname === path);
  await expect(page.getByRole("heading", { name: "Stable task editor" })).toBeVisible();
});

test("Retry reads failed creation settings and retains the starting context", async ({ page }) => {
  await page.goto("/login");
  await login(page);
  let projectReads = 0;
  await page.route("**/graphql", async (route) => {
    if (graphQLOperation(route.request().postData()) === "Projects") {
      projectReads++;
      if (projectReads === 1) {
        await route.fulfill({ status: 503, json: { errors: [{ message: "Unavailable" }] } });
        return;
      }
    }
    await route.continue();
  });
  await page.goto("/tasks/new?type=job&date=2026-12-16");
  await expect(page.getByRole("heading", { name: "New timed session" })).toBeVisible();
  await page.getByRole("alert").getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByLabel("Title (optional)")).toBeEditable();
  await expect(page.locator('input[name="startDate"]')).toHaveValue("2026-12-16");
  expect(projectReads).toBe(2);
});

test("History keeps the previous page visible during a fresh page request", async ({ page }) => {
  await page.goto("/login");
  await login(page);
  await page.goto("/history");
  const rows = page.locator('main a[href^="/tasks/"]:not([href^="/tasks/new"])');
  await expect(rows).toHaveCount(30);
  const firstHref = await rows.first().getAttribute("href");
  const releaseHistory = await holdOperation(page, "TaskList");
  try {
    await page.getByRole("button", { name: "Go to page 2" }).click();
    await expect(page.getByText("Loading page 2. Showing page 1.")).toBeVisible();
    await expect(rows.first()).toHaveAttribute("href", firstHref ?? "");
  } finally {
    releaseHistory();
  }
  await expect(page.getByRole("button", { name: "Go to page 2" })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(rows.first()).not.toHaveAttribute("href", firstHref ?? "");
});
