import { expect, type Page } from "@playwright/test";
import { displayDate, localDateTime, selectDate } from "./app-calendar";
import { vikunjaToken, vikunjaURL } from "./app-fixture";
import { chooseSelectOption } from "./app-layout";

export async function submitToken(page: Page, token = vikunjaToken) {
  await page.getByLabel("Vikunja API token", { exact: true }).fill(token);
  await page.getByRole("button", { name: "Sign in" }).click();
}

export async function login(page: Page, token = vikunjaToken) {
  await expect(page).toHaveURL(/\/login/);
  await submitToken(page, token);
  await expect(page).not.toHaveURL(/\/login/);
  const path = new URL(page.url()).pathname;
  if (path === "/today" || path === "/week") {
    // WebKit can expose the new URL before the private router mounts and normalizes its filters.
    await expect(page.getByRole("link", { name: "Schedule", exact: true })).toBeVisible();
    await expect(page).toHaveURL(
      (url) =>
        url.pathname === path &&
        url.searchParams.has("project") &&
        (path === "/week" || url.searchParams.has("page")),
    );
  }
}

export async function createTask(
  page: Page,
  type: "one-time task" | "recurring task" | "job",
  title: string,
  fill?: () => Promise<void>,
) {
  await page.goto("/tasks/new?type=one-time&returnTo=%2Ftoday");
  const baseType = type === "recurring task" ? "Repeat" : "Do once";
  const typeButton = page.getByRole("button", { name: baseType, exact: true });
  await typeButton.click();
  await expect(typeButton).toHaveAttribute("aria-pressed", "true");
  const job = page.getByLabel("Schedule a timed session", { exact: true });
  if (type === "job") await job.check();
  else await job.uncheck();
  await page
    .getByRole("textbox", { name: type === "job" ? "Title (optional)" : "Title", exact: true })
    .fill(title);
  if (fill) await fill();
  await page
    .getByRole("button", {
      name: type === "job" ? "Create timed session" : `Create ${type}`,
      exact: true,
    })
    .click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const match = page.url().match(/\/tasks\/(\d+)/);
  if (!match?.[1]) throw new Error("created task ID is missing from the URL");
  return match[1];
}

export async function createRecurringJob(
  page: Page,
  title: string,
  options: {
    startDate: string;
    startTime: string;
    renewal?: "Fixed schedule";
    keepStartTime?: boolean;
  },
) {
  await page.goto("/tasks/new?type=recurring&returnTo=%2Fjobs");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Schedule a timed session", { exact: true }).check();
  await selectDate(page, "Start date", options.startDate);
  await page.getByLabel("Start time", { exact: true }).fill(options.startTime);
  await page.getByLabel("Every").fill("2");
  if (options.renewal) await chooseSelectOption(page, "Repeat timing", options.renewal);
  if (options.keepStartTime === false) {
    await page.getByLabel("Keep start time of day").uncheck();
  }
  await page.getByRole("button", { name: "Create recurring timed session", exact: true }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  const match = page.url().match(/\/tasks\/(\d+)/);
  if (!match?.[1]) throw new Error("created recurring Job ID is missing from the URL");
  return match[1];
}

export async function blockBrowserVikunjaCalls(page: Page) {
  page.on("pageerror", (error) => console.error(`Browser error: ${error.stack ?? error.message}`));
  page.on("console", (message) => {
    if (message.type() === "error") {
      const location = message.location();
      console.error(
        `Browser console: ${message.text()} (${location.url}:${location.lineNumber}:${location.columnNumber})`,
      );
    }
  });
  page.on("request", (request) => {
    if (request.url().startsWith(vikunjaURL)) throw new Error("Browser called Vikunja directly");
  });
}

export async function expectStatusMessage(page: Page, message: string) {
  await expect(page.getByRole("status").filter({ hasText: message })).toHaveText(message);
}

export async function expectRenewedDate(page: Page, id: string, dueDate: string) {
  await page.goto(`/tasks/${id}?returnTo=%2Ftoday`);
  const localDueDate = localDateTime(dueDate).slice(0, 10);
  await expect(
    page.getByRole("button", { name: `Edit due: ${displayDate(localDueDate)}`, exact: true }),
  ).toBeVisible();
}
