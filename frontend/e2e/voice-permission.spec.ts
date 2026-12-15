import { expect, test } from "@playwright/test";
import { discussionFixture } from "./discussion-fixture";
import { fakeMicrophone, recordedChunks } from "./voice-fixture";

test.use({ serviceWorkers: "allow", hasTouch: true });

test("a completed tap requests microphone access and only a fresh hold sends audio", async ({
  page,
  browserName,
}) => {
  if (browserName !== "webkit") await fakeMicrophone(page, browserName);
  await discussionFixture(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
  await page.evaluate(() => {
    const nativeGet = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    const events: string[] = [];
    const tracks: MediaStreamTrack[] = [];
    Object.defineProperty(window, "micEvents", { value: events });
    Object.defineProperty(window, "micTracks", {
      get: () => tracks.map((track) => track.readyState),
    });
    document.addEventListener(
      "click",
      (event) => {
        if (
          event.target instanceof Element &&
          event.target.closest("button")?.textContent?.includes("Enable microphone")
        )
          events.push("tap");
      },
      true,
    );
    let calls = 0;
    const getUserMedia: MediaDevices["getUserMedia"] = async (options) => {
      events.push("request");
      calls++;
      if (calls === 1) throw new DOMException("Blocked", "NotAllowedError");
      if (calls === 2)
        await new Promise<void>((resolve) =>
          window.addEventListener("allow-test-mic", () => resolve(), { once: true }),
        );
      const stream = await nativeGet(options);
      tracks.push(...stream.getTracks());
      return stream;
    };
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia } });
  });
  const enable = page.getByRole("button", { name: "Enable microphone" });
  const hold = page.getByRole("button", { name: "Hold to record voice message" });
  const events = () => page.evaluate(() => Reflect.get(window, "micEvents") as string[]);
  const tracks = () => page.evaluate(() => Reflect.get(window, "micTracks") as string[]);
  await expect(enable).toBeEnabled();
  expect(await events()).toEqual([]);
  await enable.tap();
  await expect(page.getByText(/Microphone access was blocked/)).toBeVisible();
  expect(await events()).toEqual(["tap", "request"]);
  await expect(enable).toBeEnabled();
  if (browserName === "webkit") await page.context().grantPermissions(["microphone"]);
  await enable.tap();
  await expect(page.getByRole("button", { name: "Cancel request" })).toBeEnabled();
  await expect(page.getByText("Waiting for microphone access…")).toBeVisible();
  await expect(page.getByText("Recording…", { exact: true })).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event("allow-test-mic")));
  await expect(hold).toBeEnabled();
  expect(await events()).toEqual(["tap", "request", "tap", "request"]);
  expect(await tracks()).toEqual(["ended"]);
  await expect(page.locator("article audio")).toHaveCount(0);
  expect(await recordedChunks(page)).toBe(0);
  await hold.hover();
  await page.mouse.down();
  await expect(page.getByText("Recording…", { exact: true })).toBeVisible();
  await expect.poll(() => recordedChunks(page)).toBeGreaterThan(0);
  expect(await tracks()).toEqual(["ended", "live"]);
  await page.mouse.up();
  await expect(page.locator("article audio")).toHaveCount(1);
  expect(await events()).toEqual(["tap", "request", "tap", "request", "request"]);
  expect(await tracks()).toEqual(["ended", "ended"]);
});

test("cancelling a pending permission stops a late stream and leaves the button usable", async ({
  page,
}) => {
  await page.addInitScript(() => {
    MediaDevices.prototype.getUserMedia = async () => {
      await new Promise<void>((resolve) =>
        window.addEventListener("grant-after-cancel", () => resolve(), { once: true }),
      );
      const stream = new MediaStream();
      const context = new AudioContext();
      const [track] = context.createMediaStreamDestination().stream.getAudioTracks();
      if (!track) throw new Error("Missing test audio track");
      stream.addTrack(track);
      const stop = track.stop.bind(track);
      track.stop = () => {
        stop();
        document.documentElement.dataset["lateTrack"] = track.readyState;
        void context.close();
      };
      return stream;
    };
  });
  await discussionFixture(page);
  const enable = page.getByRole("button", { name: "Enable microphone" });
  await expect(enable).toBeEnabled();
  await enable.tap();
  const cancel = page.getByRole("button", { name: "Cancel request" });
  await expect(cancel).toBeVisible();
  await cancel.tap();
  await expect(enable).toBeEnabled();
  await page.evaluate(() => window.dispatchEvent(new Event("grant-after-cancel")));
  await expect(page.locator("html")).toHaveAttribute("data-late-track", "ended");
  await expect(enable).toBeEnabled();
  await expect(page.getByText("Microphone request cancelled.")).toBeVisible();
  await expect(page.locator("article audio")).toHaveCount(0);
  expect(await recordedChunks(page)).toBe(0);
});

test("a revoked microphone needs a fresh tap, never an automatic retry on release", async ({
  page,
  browserName,
}) => {
  await fakeMicrophone(page, browserName);
  await discussionFixture(page);
  const enable = page.getByRole("button", { name: "Enable microphone" });
  await enable.tap();
  const hold = page.getByRole("button", { name: "Hold to record voice message" });
  await expect(hold).toBeEnabled();
  await page.evaluate(() => {
    let calls = 0;
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: async () => {
          document.documentElement.dataset["requests"] = String(++calls);
          throw new DOMException("Blocked", "NotAllowedError");
        },
      },
    });
  });
  await hold.tap();
  await expect(page.getByText(/Microphone access was blocked/)).toBeVisible();
  await expect(enable).toBeEnabled();
  await expect(page.locator("html")).toHaveAttribute("data-requests", "1");
  await enable.tap();
  await expect(page.locator("html")).toHaveAttribute("data-requests", "2");
  await expect(page.locator("article audio")).toHaveCount(0);
});
