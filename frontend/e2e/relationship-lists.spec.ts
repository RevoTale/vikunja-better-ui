import { expect, type Page, test } from "@playwright/test";
import { fixtureDay, session } from "./schedule-fixture";

function links(count: number, firstId: number, open: number) {
  return Array.from({ length: count }, (_, index) => ({
    __typename: "RelatedTask",
    id: String(firstId + index),
    title: index < count - open ? "Англійська" : `Урок ${index + 1}`,
    isDone: index < count - open,
  }));
}

async function relationshipPage(
  page: Page,
  { canEdit = true, count = 61, open = 7, failRefresh = false } = {},
) {
  const data = {
    taskId: "42",
    __typename: "TaskRelationships",
    canEdit,
    parents: links(1, 90, 1),
    children: links(100, 100, 9),
    related: links(count, 300, Math.min(count, open)),
  };
  const calls: string[] = [];
  const task = {
    ...fixtureDay([[9, 0, "План дня", "Дім"]], 1).tasks[0],
    id: "42",
    version: "1",
    description: "",
    reminders: [],
    kind: "RECURRING",
    recurrenceRule: {
      __typename: "RecurrenceRule",
      interval: 1,
      unit: "DAY",
      mode: "SCHEDULED_CYCLE",
      keepDueTime: true,
    },
  };
  await page.route("**/graphql", async (route) => {
    const { operationName, variables } = route.request().postDataJSON();
    calls.push(operationName);
    if (operationName === "TaskRelationships" && failRefresh && calls.includes("SetTaskRelation")) {
      failRefresh = false;
      return route.fulfill({ json: { errors: [{ message: "Refresh unavailable" }] } });
    }
    if (operationName === "SetTaskRelation") {
      const { otherTaskId, kind } = variables.input;
      const group = kind === "SUBTASK" ? "children" : "related";
      data[group] = data[group].filter((item) => item.id !== otherTaskId);
    }
    if (operationName === "CreateSubtask") {
      const child = {
        title: variables.input.title,
        id: "999",
        isDone: false,
        __typename: "RelatedTask",
      };
      data.children.unshift(child);
      return route.fulfill({
        json: { data: { createSubtask: { task: child, relationError: null, labelError: null } } },
      });
    }
    await route.fulfill({
      json: {
        data: {
          session: { ...session, csrfToken: "test" },
          projects: { __typename: "ProjectPage", items: [] },
          taskLabels: [],
          actionableTaskCount: 1,
          activeWorkTaskCount: 1,
          task: { ...task, id: variables?.id ?? task.id },
          taskComments: { items: [], page: 1, pageSize: 30, totalPages: 1, hasMore: false },
          taskRelationships: data,
          setTaskRelation: data,
        },
      },
    });
  });
  await page.goto("/tasks/42");
  await expect(page.getByRole("region", { name: "Subtasks", exact: true })).toBeVisible();
  return calls;
}

test("long relationship lists keep the task page compact", async ({ page }) => {
  const calls = await relationshipPage(page);
  const group = page.getByRole("region", { name: "Subtasks", exact: true });
  await expect(group.getByRole("listitem")).toHaveCount(5);
  await expect(group.getByRole("heading")).toContainText("91/100");
  await expect(group.getByRole("link").first()).toContainText("Урок 92");
  const more = group.getByRole("button", { name: "Show 95 more subtasks" });
  await more.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: "Subtasks", exact: true });
  await expect(dialog.getByRole("listitem")).toHaveCount(100);
  const search = dialog.getByRole("searchbox");
  await expect(search).toBeFocused();
  const last = dialog.getByRole("link").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last).toBeInViewport();
  await expect(search).toBeInViewport();
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await dialog.getByRole("button", { name: "Open", exact: true }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(9);
  await expect(dialog.getByRole("link").first()).toBeInViewport();
  await search.fill("  уРОК 100 ");
  await expect(dialog.getByRole("link")).toHaveCount(1);
  await expect(dialog.getByRole("link")).toHaveAttribute("href", /\/tasks\/199\?/);
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog.getByText("No matching tasks.")).toBeVisible();
  await search.fill("#110");
  await expect(dialog.getByRole("link")).toHaveCount(1);
  await expect(dialog.getByRole("link")).toContainText("Англійська");
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);
  await expect(more).toBeFocused();
  await more.click();
  await expect(search).toHaveValue("");
  await expect(dialog.getByRole("listitem")).toHaveCount(100);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(calls.filter((name) => name.includes("Relation"))).toEqual(["TaskRelationships"]);
});

test("unlinking one duplicate retains the other tasks and the current search", async ({ page }) => {
  const calls = await relationshipPage(page);
  const group = page.getByRole("region", { name: "Related tasks", exact: true });
  await group.getByRole("button", { name: "Show 56 more related tasks" }).click();
  const dialog = page.getByRole("dialog", { name: "Related tasks", exact: true });
  const search = dialog.getByRole("searchbox");
  await search.fill("Англійська");
  const unlink = dialog.getByRole("button", { name: "Unlink Англійська #301" });
  await unlink.click();
  const confirm = page.getByRole("dialog", { name: "Unlink tasks?" });
  await expect(confirm).toContainText("#301");
  await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(search).toHaveValue("Англійська");
  await expect(unlink).toBeFocused();
  expect(calls).not.toContain("SetTaskRelation");
  await unlink.click();
  await confirm.getByRole("button", { name: "Unlink tasks", exact: true }).click();
  await expect(confirm).toHaveCount(0);
  await expect(search).toHaveValue("Англійська");
  await expect(unlink).toHaveCount(0);
  await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  await expect(dialog.getByRole("listitem")).toHaveCount(53);
  await expect(dialog.getByRole("link", { name: /#300/ })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(group.getByRole("button", { name: "Show 55 more related tasks" })).toBeVisible();
  expect(calls.filter((name) => name === "SetTaskRelation")).toHaveLength(1);
});

test("read-only lists still open and navigate to an exact ID", async ({ page }) => {
  await relationshipPage(page, { canEdit: false });
  await page.getByRole("button", { name: "Show 56 more related tasks" }).click();
  const dialog = page.getByRole("dialog", { name: "Related tasks", exact: true });
  await expect(dialog.getByRole("button", { name: /^Unlink/ })).toHaveCount(0);
  await dialog.getByRole("searchbox").fill("335");
  const target = dialog.getByRole("link");
  await expect(target).toHaveCount(1);
  await target.click();
  await expect(page).toHaveURL(/\/tasks\/335\?returnTo=%2Ftasks%2F42/);
  await expect(dialog).toHaveCount(0);
});

test("unlinking the sixth task leaves a usable five-row list", async ({ page }) => {
  await relationshipPage(page, { count: 6, open: 1 });
  const group = page.getByRole("region", { name: "Related tasks", exact: true });
  await group.getByRole("button", { name: "Show 1 more related task" }).click();
  const dialog = page.getByRole("dialog", { name: "Related tasks", exact: true });
  await dialog.getByRole("button", { name: "Unlink Урок 6 #305" }).click();
  await page.getByRole("button", { name: "Unlink tasks", exact: true }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(5);
  await page.keyboard.press("Escape");
  await expect(group.getByRole("link")).toHaveCount(5);
  await expect(group.getByRole("link", { name: /Англійська #300/ })).toBeVisible();
  await expect(group.getByRole("button", { name: "Unlink Англійська #304" })).toBeVisible();
  await expect(group.getByRole("button", { name: /Show .* more/ })).toHaveCount(0);
  await expect(group.getByRole("heading")).toBeFocused();
});

async function unlinkBeforeFailedRead(page: Page) {
  const calls = await relationshipPage(page, { failRefresh: true });
  await page.getByRole("button", { name: "Show 56 more related tasks" }).click();
  const dialog = page.getByRole("dialog", { name: "Related tasks", exact: true });
  await dialog.getByRole("button", { name: "Unlink Англійська #301" }).click();
  await page.getByRole("button", { name: "Unlink tasks", exact: true }).click();
  await expect(dialog.getByRole("alert")).toContainText("Relationship saved");
  await expect(dialog.getByRole("listitem")).toHaveCount(60);
  await expect(dialog.getByRole("button", { name: "Unlink Англійська #301" })).toHaveCount(0);
  return { calls, dialog };
}

test("retry after an unlink refreshes the open list without a second write", async ({ page }) => {
  const { calls, dialog } = await unlinkBeforeFailedRead(page);
  await dialog.getByRole("button", { name: "Refresh relationships" }).click();
  await expect(dialog.getByRole("alert")).toHaveCount(0);
  await expect(dialog.getByRole("listitem")).toHaveCount(60);
  expect(calls.filter((name) => name === "SetTaskRelation")).toHaveLength(1);
});

test("completed links fill unused preview slots and remain distinct", async ({ page }) => {
  await relationshipPage(page, { count: 100, open: 4 });
  const group = page.getByRole("region", { name: "Related tasks", exact: true });
  await expect(group.getByRole("listitem")).toHaveCount(5);
  await expect(group.getByRole("img", { name: "Incomplete", exact: true })).toHaveCount(4);
  await expect(group.getByRole("link").last()).toContainText("Англійська");
  await group.getByRole("button", { name: "Show 95 more related tasks" }).click();
  const dialog = page.getByRole("dialog", { name: "Related tasks", exact: true });
  await dialog.getByRole("button", { name: "Done", exact: true }).click();
  await expect(dialog.getByRole("listitem")).toHaveCount(96);
  await expect(dialog.getByRole("status")).toHaveText("96 of 100");
});

test("an independent refresh replaces a saved unlink after a failed read", async ({ page }) => {
  const { calls, dialog } = await unlinkBeforeFailedRead(page);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await page.getByRole("button", { name: "New subtask", exact: true }).click();
  const form = page.getByRole("form", { name: "New subtask" });
  await form.getByLabel("Subtask title").fill("Вимова");
  await form.getByRole("button", { name: "Add subtask" }).click();
  await expect(form.getByRole("link", { name: "Вимова" })).toBeVisible();
  const subtasks = page.getByRole("region", { name: "Subtasks", exact: true });
  await expect(subtasks.getByRole("link", { name: /Вимова #999/ })).toBeVisible();
  await expect(subtasks.getByRole("heading")).toContainText("91/101");
  await expect(page.getByText(/Relationship saved/)).toHaveCount(0);
  expect(calls.filter((name) => name === "SetTaskRelation")).toHaveLength(1);
});
