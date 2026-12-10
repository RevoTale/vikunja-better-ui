import { expect, test } from "@playwright/test";
import { commentMenu } from "./comment-menu-fixture";
import { discussionFixture } from "./discussion-fixture";
import { pasteEditorText, selectEditorText } from "./editor-input-fixture";

for (const action of ["copy", "cut"] as const) {
  test(`${action} a backward selection and paste its formatting in a second paragraph`, async ({
    page,
  }) => {
    await discussionFixture(page);
    const editor = page.getByRole("textbox", { name: "Comment", exact: true });
    await editor.focus();
    await pasteEditorText(
      editor,
      "",
      "<p>До <strong>фраза</strong> після.</p><p>Вставити сюди.</p>",
    );
    await selectEditorText(editor, "фраза");
    await page.keyboard.insertText("два  слова");
    await selectEditorText(editor, "два  слова", true);
    const data = await editor.evaluate((root, type) => {
      const clipboardData = new DataTransfer();
      root.dispatchEvent(
        new ClipboardEvent(type, { clipboardData, cancelable: true, bubbles: true }),
      );
      return {
        plain: clipboardData.getData("text/plain"),
        html: clipboardData.getData("text/html"),
      };
    }, action);
    expect(data.plain).toBe("два  слова");
    const source = action === "copy" ? "До два  слова після." : "До  після.";
    await expect.poll(() => editor.locator("p").first().textContent()).toBe(source);
    await selectEditorText(editor, "сюди");
    await pasteEditorText(editor, data.plain, data.html);
    await expect(editor.locator("p").last()).toHaveText("Вставити два  слова.");
    await expect
      .poll(() => editor.locator("p").last().locator("strong,b").textContent())
      .toBe("два  слова");
    await page.getByRole("button", { name: "Post comment", exact: true }).click();
    const posted = page.getByRole("article");
    const pasted = posted.locator("p").filter({ hasText: "Вставити" });
    await expect.poll(() => pasted.locator("strong,b").last().textContent()).toBe("два  слова");
    await expect(pasted.locator("strong,b").last()).toHaveCSS("white-space", "pre-wrap");
    await page.reload();
    await (await commentMenu(page, posted))
      .getByRole("menuitem", { name: "Edit", exact: true })
      .click();
    const reopened = page.getByRole("textbox", { name: "Edit comment", exact: true });
    await expect
      .poll(() => reopened.locator("p").last().textContent())
      .toBe("Вставити два  слова.");
  });
}

test("plain text pasted over inline code keeps the code format", async ({ page }) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.focus();
  await pasteEditorText(editor, "", "<p>Run <code>old</code> here.</p>");
  await selectEditorText(editor, "old", true);
  await pasteEditorText(editor, "https://example.com");
  await expect(editor).toHaveText("Run https://example.com here.");
  await expect(editor.locator("code")).toHaveText("https://example.com");
  await expect(editor.getByRole("link")).toHaveCount(0);
});

test("plain multiline paste follows active Bold and preserves exact whitespace", async ({
  page,
}) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.fill("До: ");
  await editor.press("End");
  const bold = page.getByRole("button", { name: "Bold", exact: true });
  await bold.click();
  await pasteEditorText(editor, "один  два\r\nтри\rкінець");
  await expect.poll(() => editor.textContent()).toBe("До: один  дватрикінець");
  await expect(editor.locator("br")).toHaveCount(2);
  await expect
    .poll(() => editor.locator("strong,b").allTextContents())
    .toEqual(["один  два", "три", "кінець"]);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect.poll(() => editor.textContent()).toBe("До: ");
  await page.getByRole("button", { name: "Redo", exact: true }).click();
  await expect.poll(() => editor.textContent()).toBe("До: один  дватрикінець");
  await expect(editor.locator("br")).toHaveCount(2);
});

test("paste uses plain fallback when HTML contains no insertable content", async ({ page }) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.fill("До фрагмента після.");
  await selectEditorText(editor, "фрагмента");
  await pasteEditorText(editor, "заміни", "<p><!-- empty HTML clipboard fragment --></p>");
  await expect(editor).toHaveText("До заміни після.");
  await selectEditorText(editor, "заміни");
  await pasteEditorText(editor, "", "<p><!-- empty HTML clipboard fragment --></p>");
  await expect(editor).toHaveText("До заміни після.");
});

test("pasting a single URL onto selected prose keeps its label and neighboring text", async ({
  page,
}) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.fill("До фрагмента після.");
  await selectEditorText(editor, "фрагмента", true);
  await pasteEditorText(editor, "https://example.com/guide");
  await expect(editor).toHaveText("До фрагмента після.");
  await expect(editor.getByRole("link", { name: "фрагмента" })).toHaveAttribute(
    "href",
    "https://example.com/guide",
  );
});

test("URL keyboard controls keep the inline description open until explicit Save", async ({
  page,
}) => {
  const { taskId } = await discussionFixture(page);
  await page.goto(`/tasks/${taskId}`);
  await page.getByRole("button", { name: "Edit description", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Task description" });
  await editor.fill("Read these notes today.");
  await selectEditorText(editor, "notes", true);
  const form = page.locator("form").filter({ has: editor });
  const open = form.getByRole("button", { name: "Link", exact: true });
  const url = form.getByRole("textbox", { name: "Link URL" });
  await open.click();
  await url.fill("incomplete");
  await url.press("Enter");
  await expect(url).toBeFocused();
  await url.press("Escape");
  await expect(editor).toBeFocused();
  await expect(editor.locator("a")).toHaveCount(0);
  await open.click();
  await url.fill("https://example.com/notes");
  await url.dispatchEvent("keydown", {
    key: "Enter",
    keyCode: 229,
    bubbles: true,
    cancelable: true,
  });
  await expect(url).toBeFocused();
  await url.press("Enter");
  await expect(editor.getByRole("link", { name: "notes" })).toHaveAttribute(
    "href",
    "https://example.com/notes",
  );
  await expect(editor).toBeFocused();
  await form.getByRole("button", { name: "Save", exact: true }).click();
  await page.reload();
  await expect(
    page
      .getByRole("region", { name: "Description", exact: true })
      .getByRole("link", { name: "notes" }),
  ).toBeVisible();
});

test("replacing a selection across paragraphs preserves the outer text and Undo restores the formats", async ({
  page,
}) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.focus();
  await pasteEditorText(
    editor,
    "",
    "<p>До <strong>перше</strong></p><p><em>друге</em> після 👩‍💻.</p>",
  );
  await editor.evaluate(async (root) => {
    const start = root.querySelector("strong,b")?.firstChild;
    const end = root.querySelector("em,i")?.firstChild;
    if (!(start instanceof Text) || !(end instanceof Text))
      throw new Error("Missing formatted selection");
    window.getSelection()?.setBaseAndExtent(end, end.length, start, 0);
    await new Promise(requestAnimationFrame);
  });
  await pasteEditorText(editor, "фраза");
  await expect(editor.locator("p")).toHaveCount(1);
  await expect(editor).toHaveText("До фраза після 👩‍💻.");
  await expect(editor.locator("strong,b")).toHaveText("фраза");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor.locator("p")).toHaveCount(2);
  await expect(editor.locator("strong,b")).toHaveText("перше");
  await expect(editor.locator("em,i")).toHaveText("друге");
  await expect(editor.locator("p").last()).toHaveText("друге після 👩‍💻.");
});

test("formatting a backward selection leaves the surrounding words plain", async ({
  page,
}, info) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.fill("До слова після.");
  await selectEditorText(editor, "слова", true);
  const bold = page.getByRole("button", { name: "Bold", exact: true });
  if (info.project.use.hasTouch) await bold.tap();
  else {
    await bold.focus();
    await page.keyboard.press("Space");
  }
  await expect(editor).toBeFocused();
  await expect(editor).toHaveText("До слова після.");
  await expect(editor.locator("strong,b")).toHaveText("слова");
  await expect(bold).toHaveAttribute("aria-pressed", "true");
});

test("rich paste preserves literal spacing without importing the source text color", async ({
  page,
}) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.focus();
  await pasteEditorText(
    editor,
    "A  B",
    '<p><strong style="color:red;white-space:pre-wrap">A  B</strong></p>',
  );
  await expect.poll(() => editor.textContent()).toBe("A  B");
  await expect(editor.locator("[style*=color]")).toHaveCount(0);
  await page.getByRole("button", { name: "Post comment", exact: true }).click();
  const text = page.getByRole("article").locator("p strong").last();
  await expect.poll(() => text.textContent()).toBe("A  B");
  await expect(text).toHaveCSS("white-space", "pre-wrap");
  await expect(text).not.toHaveCSS("color", "rgb(255, 0, 0)");
});
