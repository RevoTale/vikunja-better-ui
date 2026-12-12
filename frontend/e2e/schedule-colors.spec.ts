import { expect, test } from "@playwright/test";
import { login } from "./app-actions";
import { graphQLOperation } from "./app-api";

const palette = {
  Спорт: "00ae77",
  Робота: "3182ee",
  Дім: "ff9914",
  Навчання: "9660ef",
};
type Slot = [number, number, string, keyof typeof palette];

// The original design example makes a stable contrast and alignment fixture.
const sessions: Slot[][] = [
  [
    [7, 8, "Біг", "Спорт"],
    [9, 11.5, "Розробка", "Робота"],
    [12, 0, "Рахунок", "Дім"],
    [13, 14, "Обід", "Дім"],
    [15, 17, "Курс", "Навчання"],
  ],
  [
    [8, 9, "Йога", "Спорт"],
    [9.5, 11, "Зустріч", "Робота"],
    [11, 13, "Розробка", "Робота"],
    [13, 14, "Обід", "Дім"],
    [14.5, 16, "Дизайн", "Робота"],
  ],
  [
    [7, 8, "Біг", "Спорт"],
    [9, 12, "Розробка", "Робота"],
    [13, 14, "Обід", "Дім"],
    [14, 15, "Урок", "Навчання"],
    [16, 0, "Звіт", "Робота"],
  ],
  [
    [8, 9, "Йога", "Спорт"],
    [10, 11, "Дзвінок", "Робота"],
    [11, 12.5, "Рев’ю", "Робота"],
    [13, 14, "Обід", "Дім"],
    [15, 17, "Курс", "Навчання"],
  ],
  [
    [7, 8, "Біг", "Спорт"],
    [9, 10, "План", "Робота"],
    [10, 12, "Розробка", "Робота"],
    [13, 14, "Обід", "Дім"],
    [14, 15.5, "Демо", "Робота"],
  ],
  [
    [9, 10, "Сніданок", "Дім"],
    [10, 12, "Похід", "Спорт"],
    [13, 14, "Обід", "Дім"],
    [14.5, 16.5, "Кіно", "Навчання"],
  ],
  [
    [9, 10, "Сніданок", "Дім"],
    [11, 12.5, "Басейн", "Спорт"],
    [13, 14, "Обід", "Дім"],
    [15, 16, "Читання", "Навчання"],
  ],
];
const errands = [
  "Купити каву",
  "Полити квіти",
  "Аптека",
  "Прання",
  "Купити корм",
  "Пошта",
  "План тижня",
];

function fixtureDay(slots: Slot[], index: number) {
  const date = `2026-12-${14 + index}`;
  const at = (hour: number) =>
    new Date(Date.parse(`${date}T00:00:00+02:00`) + hour * 3600000).toISOString();
  const entries: Slot[] = [...slots, [0, 0, errands[index] ?? "", "Дім"]];
  const tasks = entries.map(([start, end, title, label], n) => ({
    __typename: "Task",
    id: String(90000 + index * 100 + n),
    title,
    project: { __typename: "Project", id: "90000", title: "Розпорядок", isDefault: false },
    kind: end ? "JOB" : "ONE_TIME",
    isDone: false,
    doneAt: null,
    completionOutcome: null,
    priority: "UNSET",
    startAt: end ? at(start) : null,
    endAt: end ? at(end) : null,
    dueAt: at(end ? end + 0.5 : start || 23.999),
    hasDueTime: !!start,
    isOverdue: false,
    timezone: "Europe/Kyiv",
    recurrenceRule: null,
    commentCount: 0,
    labels: [
      {
        __typename: "Label",
        id: String(90000 + Object.keys(palette).indexOf(label)),
        title: label,
        hexColor: palette[label],
      },
    ],
  }));
  return { __typename: "WeekDay", date, tasks, projections: [] };
}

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
