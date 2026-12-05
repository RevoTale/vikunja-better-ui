import { expect, type Locator, type Page, test } from "@playwright/test";
import { login } from "./app-actions";

import { discussionFixture, discussionGraphQL } from "./discussion-fixture";

async function fakeMicrophone(page: Page, browserName: string) {
  if (browserName === "webkit") {
    await page.context().grantPermissions(["microphone"]);
    return;
  }
  await page.addInitScript(() => {
    const media = navigator.mediaDevices;
    if (!media) return;
    const getUserMedia = async () => {
      const context = new AudioContext();
      await context.resume();
      const oscillator = context.createOscillator();
      const destination = context.createMediaStreamDestination();
      oscillator.connect(destination);
      oscillator.start();
      window.addEventListener("pagehide", () => void context.close(), { once: true });
      return destination.stream;
    };
    Object.defineProperty(media, "getUserMedia", { value: getUserMedia });
  });
}

async function recordedChunks(page: Page) {
  return page.evaluate(async () => {
    const databases = await indexedDB.databases();
    if (!databases.some((database) => database.name === "better-vikunja-voice")) return 0;
    return new Promise<number>((resolve, reject) => {
      const pending = indexedDB.open("better-vikunja-voice");
      pending.onerror = () => reject(pending.error);
      pending.onsuccess = () => {
        const db = pending.result;
        const request = db.transaction("chunks").objectStore("chunks").count();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        db.close();
      };
    });
  });
}

test("hold and release uploads voice and resumes transcription after reload", async ({
  page,
  browserName,
}) => {
  await fakeMicrophone(page, browserName);
  let attempts = 0;
  await page.route("**/graphql", async (route) => {
    const payload = route.request().postData() ?? "";
    if (payload.includes('"operationName":"VoiceProvider"')) {
      await route.fulfill({
        json: {
          data: {
            voiceProvider: { id: "local", __typename: "VoiceProvider" },
          },
        },
      });
    } else if (payload.includes('"operationName":"TranscribeVoice"')) {
      attempts++;
      const result =
        attempts === 1
          ? { text: null, message: "Unavailable", retryable: true, retryAfterSeconds: 0 }
          : {
              text: "First sentence. Second sentence.",
              message: null,
              retryable: false,
              retryAfterSeconds: 0,
            };
      await route.fulfill({
        json: { data: { transcribeVoice: { ...result, __typename: "VoiceTranscription" } } },
      });
    } else await route.continue();
  });
  const { taskId } = await discussionFixture(page);
  await expect(page.getByRole("combobox", { name: "Transcription provider" })).toHaveCount(0);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.fill("Keep this typed draft");
  await holdAndRelease(page, page.getByRole("region", { name: "New comment form" }));
  const audio = page.getByRole("article").locator("audio");
  await expect(audio).toBeVisible();
  await expect(editor).toContainText("Keep this typed draft");
  await expect(page.getByText("Transcript will retry when ready.")).toBeVisible();
  await page.reload();
  await expect(audio).toBeVisible();
  await expect(page.getByText("Transcript", { exact: true })).toBeVisible({ timeout: 20_000 });
  await page.getByText("Transcript", { exact: true }).click();
  await expect(page.getByRole("blockquote")).toHaveText("First sentence. Second sentence.");
  const data = await discussionGraphQL<{ taskAttachments: { items: { sizeBytes: number }[] } }>(
    page,
    "query ($id: ID!) { taskAttachments(taskId:$id) { items { sizeBytes } } }",
    { id: taskId },
  );
  expect(data.taskAttachments.items).toHaveLength(1);
  expect(data.taskAttachments.items[0]?.sizeBytes).toBeGreaterThan(44);
  expect(attempts).toBe(2);
});

test("voice drafts survive task creation and inline editing", async ({ page, browserName }) => {
  await fakeMicrophone(page, browserName);
  await page.route("**/graphql", async (route) => {
    const payload = route.request().postData() ?? "";
    if (payload.includes('"operationName":"VoiceProvider"')) {
      return route.fulfill({
        json: {
          data: {
            voiceProvider: { id: "local", __typename: "VoiceProvider" },
          },
        },
      });
    }
    if (payload.includes('"operationName":"TranscribeVoice"')) {
      return route.fulfill({
        json: {
          data: {
            transcribeVoice: {
              text: "A complete task transcript.",
              message: null,
              retryable: false,
              retryAfterSeconds: 0,
              __typename: "VoiceTranscription",
            },
          },
        },
      });
    }
    return route.continue();
  });

  await page.goto("/tasks/new?type=one-time&returnTo=%2Ftoday");
  await login(page);
  await page.getByRole("textbox", { name: "Title", exact: true }).fill("Task with voice");
  await page.getByText("Add description", { exact: true }).click();
  await holdAndRelease(page, page.getByRole("group", { name: "Description editor" }));
  await expect(page.getByText("Transcript saved.", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Create one-time task", exact: true }).click();
  const description = page.getByRole("region", { name: "Description", exact: true });
  await expect(description.locator("audio")).toHaveCount(1);
  await description.getByText("Transcript", { exact: true }).click();
  await expect(description.getByRole("blockquote")).toHaveText("A complete task transcript.");
  await page.getByRole("button", { name: "Edit description", exact: true }).click();
  await holdAndRelease(page, page.getByRole("group", { name: "Task description editor" }));
  await expect(page.getByText("Transcript", { exact: true })).toHaveCount(2);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(description.locator("audio")).toHaveCount(2);
  await page.reload();
  await expect(description.locator("audio")).toHaveCount(2);
});

async function holdAndRelease(page: Page, container: Locator) {
  const previous = await recordedChunks(page);
  const button = container.getByRole("button", { name: "Hold to record voice message" });
  await button.focus();
  await page.keyboard.down("Space");
  await expect(
    container.getByRole("button", { name: "Release to send voice message" }),
  ).toBeVisible();
  await expect.poll(() => recordedChunks(page)).toBeGreaterThan(previous);
  await page.keyboard.up("Space");
}
