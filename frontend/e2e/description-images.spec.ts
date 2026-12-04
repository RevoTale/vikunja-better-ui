import { expect, type Locator, test } from "@playwright/test";
import { login } from "./app-actions";

async function pasteImage(editor: Locator) {
  await editor.focus();
  await editor.evaluate((element) => {
    const bytes = Uint8Array.from(
      atob(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jB1sAAAAASUVORK5CYII=",
      ),
      (c) => c.charCodeAt(0),
    );
    const data = new DataTransfer();
    data.items.add(new File([bytes], "screenshot.png", { type: "image/png" }));
    element.dispatchEvent(
      new ClipboardEvent("paste", { bubbles: true, cancelable: true, clipboardData: data }),
    );
  });
}

test("description images stay local until creation and retry on the same task", async ({
  page,
}) => {
  await page.goto("/tasks/new?type=one-time&returnTo=%2Ftoday");
  await login(page);
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Screenshot draft");
  await page.getByText("Add description", { exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Description", exact: true });
  await editor.fill("Before");
  await editor.press("End");
  let uploads = 0;
  let creates = 0;
  await page.route("**/graphql", async (route) => {
    if (route.request().headers()["content-type"]?.startsWith("multipart/form-data")) {
      uploads++;
      if (uploads === 1) return route.fulfill({ status: 503, body: "Unavailable" });
    } else if (route.request().postDataJSON()?.operationName === "CreateOneTimeTask") creates++;
    return route.continue();
  });
  await pasteImage(editor);
  await expect(editor.getByAltText("screenshot.png")).toBeVisible();
  await editor.getByLabel("Image alternative text").fill("Task screenshot");
  expect(uploads).toBe(0);
  expect(creates).toBe(0);
  await page.getByRole("button", { name: "Create one-time task", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Task created" })).toBeVisible();
  await page.getByRole("button", { name: /retry/i }).click();
  const description = page.getByRole("region", { name: "Description", exact: true });
  await expect(description.locator("img")).toHaveCount(1);
  await expect(description).toContainText("Before");
  expect(creates).toBe(1);
  expect(uploads).toBe(2);
  await page.reload();
  const screenshot = description.getByRole("img", { name: "Task screenshot" });
  await expect(screenshot).toBeVisible();
  await expect
    .poll(() => screenshot.evaluate((node) => (node as HTMLImageElement).naturalWidth))
    .toBe(1);
  await page.getByRole("button", { name: "Edit description", exact: true }).click();
  const inline = page.getByRole("textbox", { name: "Task description", exact: true });
  await pasteImage(inline);
  await expect(inline.getByLabel("Image alternative text")).toHaveCount(2);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(description.locator("img")).toHaveCount(2);
  const id = new URL(page.url()).pathname;
  await page.goto(`${id}/edit`);
  const full = page.getByRole("textbox", { name: "Description", exact: true });
  await pasteImage(full);
  await expect(full.getByLabel("Image alternative text")).toHaveCount(3);
  await page.getByRole("button", { name: "Save changes", exact: true }).click();
  await expect(description.locator("img")).toHaveCount(3);
});
