import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const baseURL = process.env["E2E_BASE_URL"];
if (!baseURL) throw new Error("E2E_BASE_URL is required; run task e2e through the harness");
const ci = Boolean(process.env["CI"]);
const fixtureDir = process.env["E2E_FIXTURE_DIR"];
if (ci && !fixtureDir)
  throw new Error("CI browser tests require the harness's private fixture directory");
const chromiumExecutable = process.env["E2E_CHROMIUM_EXECUTABLE"];
const chromiumLaunchOptions = chromiumExecutable ? { executablePath: chromiumExecutable } : {};
const prChromiumSmoke = new RegExp(
  [
    "Schedule home",
    "Today keeps its rows",
    "long relationship lists keep the task page compact",
    "Today count supports planned finishes and deadlines",
    "date selection crosses month boundaries",
    "daily navigation supports real and computed days",
    "pinned Vikunja accepts concurrent comment and relation writes",
    "task creation and display use the Vikunja timezone",
    "History keeps the previous page visible",
    "PWA caches only the build",
    "discussion supports bare code fences with Enter",
    "discussion supports comments, replies, edits, drafts and deletion",
    "task editing preserves drafts on conflict",
    "task relationships support linking",
    "More keeps secondary task views",
    "Active work count stays visible across routes",
    "personal tokens enforce read-only access",
    "switching accounts across tabs",
    "production private HTTP",
    "token login keeps its controls stable",
    "token login explains missing profile access",
  ].join("|"),
);
const prWebKitSmoke = new RegExp(
  [
    "a completed tap requests microphone access",
    "Schedule home",
    "Today keeps its rows",
    "long relationship lists keep the task page compact",
    "PWA keeps authenticated reads",
    "PWA caches only the build",
    "PWA keeps Today below the sticky header",
    "creation and editing keep their headings",
    "discussion supports bare code fences with Enter",
    "discussion supports code and table controls on mobile and desktop",
    "token login keeps its controls stable",
    "token login explains missing profile access",
  ].join("|"),
);

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env["CI"] ? 1 : 0,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: ci
    ? [["./e2e/ci-reporter.ts"]]
    : [["line"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  use: {
    // Network-mocking tests need direct interception; PWA specs explicitly allow workers.
    // https://playwright.dev/docs/network#missing-network-events-and-service-workers
    serviceWorkers: "block",
    baseURL,
    timezoneId: "Pacific/Honolulu",
    // Raw traces include login bodies, native fixture credentials and session cookies.
    trace: ci ? "off" : "retain-on-failure",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
  },
  outputDir: ci && fixtureDir ? join(fixtureDir, "playwright-results") : "test-results",
  projects: [
    {
      name: "pr-chromium",
      testMatch: [
        "schedule-home.spec.ts",
        "today-loading.spec.ts",
        "relationship-lists.spec.ts",
        "calendar-navigation.spec.ts",
        "form-history-loading.spec.ts",
        "daily-navigation.spec.ts",
        "relations-contract.spec.ts",
        "app-creation.ts",
        "app-navigation-more.spec.ts",
        "app-recurring-jobs.ts",
        "app-workflows.ts",
        "actionable-count.spec.ts",
        "pwa.spec.ts",
        "task-discussion-rich-text.spec.ts",
        "task-discussion.spec.ts",
        "task-editing.spec.ts",
        "task-relations.spec.ts",
        "personal-token.spec.ts",
        "private-http.spec.ts",
      ],
      grep: prChromiumSmoke,
      use: { viewport: { width: 1440, height: 900 }, launchOptions: chromiumLaunchOptions },
    },
    {
      name: "pr-webkit",
      testMatch: [
        "schedule-home.spec.ts",
        "today-loading.spec.ts",
        "relationship-lists.spec.ts",
        "form-history-loading.spec.ts",
        "personal-token.spec.ts",
        "pwa-authenticated.spec.ts",
        "pwa.spec.ts",
        "pwa-safe-area.spec.ts",
        "task-discussion-rich-text.spec.ts",
        "voice-permission.spec.ts",
      ],
      grep: prWebKitSmoke,
      use: {
        browserName: "webkit",
        viewport: { width: 320, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "phone-320",
      testMatch: [
        "schedule-home.spec.ts",
        "today-loading.spec.ts",
        "relationship-lists.spec.ts",
        "app-navigation-more.spec.ts",
        "loading-shell.spec.ts",
        "pwa-safe-area.spec.ts",
        "task-discussion-rich-text.spec.ts",
        "task-discussion-toolbar.spec.ts",
        "task-list-compact-size.spec.ts",
        "task-list-size.spec.ts",
        "task-mobile-content.spec.ts",
        "task-mobile-fields.spec.ts",
      ],
      use: {
        browserName: "chromium",
        launchOptions: chromiumLaunchOptions,
        viewport: { width: 320, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "phone-webkit",
      testMatch: [
        "schedule-home.spec.ts",
        "today-loading.spec.ts",
        "relationship-lists.spec.ts",
        "app-navigation-more.spec.ts",
        "form-history-loading.spec.ts",
        "loading-shell.spec.ts",
        "planning-clock.spec.ts",
        "task-reminders.spec.ts",
        "planning-full-edit.spec.ts",
        "planning-windows.spec.ts",
        "recurring-overview.spec.ts",
        "pwa-authenticated.spec.ts",
        "pwa.spec.ts",
        "pwa-safe-area.spec.ts",
        "task-discussion-media.spec.ts",
        "task-discussion-dictation.spec.ts",
        "task-discussion-input.spec.ts",
        "task-discussion-rich-text.spec.ts",
        "time-format.spec.ts",
        "voice-messages.spec.ts",
        "voice-permission.spec.ts",
      ],
      // route.fetch() does not preserve a multipart upload on WebKit, so its
      // lost-response simulation belongs to the Chromium transport suite.
      // The normal WebKit upload, paste, drop and playback cases still run.
      grepInvert: /recovers a lost upload response/,
      use: {
        browserName: "webkit",
        viewport: { width: 320, height: 800 },
        isMobile: true,
        hasTouch: true,
      },
    },
    {
      name: "desktop-1440",
      use: { viewport: { width: 1440, height: 900 }, launchOptions: chromiumLaunchOptions },
    },
    {
      name: "timezone-webkit",
      grep: /task creation and display use the Vikunja timezone/,
      use: {
        browserName: "webkit",
        timezoneId: "Asia/Tokyo",
        viewport: { width: 1440, height: 900 },
      },
    },
  ],
});
