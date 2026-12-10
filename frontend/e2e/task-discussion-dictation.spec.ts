import { expect, test } from "@playwright/test";
import { discussionFixture } from "./discussion-fixture";
import { pasteEditorText, selectEditorText } from "./editor-input-fixture";

for (const inputType of ["insertText", "insertReplacementText"]) {
  test(`dictation revises the intended word for ${inputType}`, async ({ page }) => {
    await discussionFixture(page);
    const editor = page.getByRole("textbox", { name: "Comment", exact: true });
    await editor.fill("Перше речення. Друге слово.");
    await editor.evaluate((element, type) => {
      const text = element.querySelector("[data-lexical-text]")?.firstChild;
      const selection = window.getSelection();
      if (!(text instanceof Text) || !selection) throw new Error("Missing editor text");
      selection.setBaseAndExtent(text, 0, text, "Перше".length);
      const startOffset = text.data.indexOf("слово");
      const replacement = new StaticRange({
        startContainer: text,
        startOffset,
        endContainer: text,
        endOffset: startOffset + "слово".length,
      });
      const event = new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: type,
        data: "речення",
      });
      // WebKit supplies ranges on native events but omits them from InputEventInit.
      Object.defineProperty(event, "getTargetRanges", { value: () => [replacement] });
      element.dispatchEvent(event);
    }, inputType);
    const revised = "Перше речення. Друге речення.";
    await expect(editor).toHaveText(revised);
    await page.getByRole("button", { name: "Post comment", exact: true }).click();
    await expect(page.getByRole("article")).toContainText(revised);
  });
}

for (const insertAtCaret of [false, true]) {
  test(`dictation ${insertAtCaret ? "inserts into" : "revises"} bold text after copying another phrase`, async ({
    page,
  }) => {
    await discussionFixture(page);
    const editor = page.getByRole("textbox", { name: "Comment", exact: true });
    await editor.focus();
    await pasteEditorText(
      editor,
      "",
      "<p>Перший 👩‍💻 абзац.</p><p>До <strong>слово</strong> після.</p>",
    );
    await selectEditorText(editor, "Перший 👩‍💻", true);
    await editor.evaluate((root, insert) => {
      root.dispatchEvent(
        new ClipboardEvent("copy", {
          bubbles: true,
          cancelable: true,
          clipboardData: new DataTransfer(),
        }),
      );
      const target = root.querySelector("strong,b")?.firstChild;
      if (!(target instanceof Text)) throw new Error("Missing formatted word");
      const event = new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: insert ? "insertText" : "insertReplacementText",
        data: insert ? "о" : "речення",
      });
      const range = new StaticRange({
        startContainer: target,
        endContainer: target,
        startOffset: insert ? 2 : 0,
        endOffset: insert ? 2 : target.length,
      });
      Object.defineProperty(event, "getTargetRanges", { value: () => [range] });
      root.dispatchEvent(event);
    }, insertAtCaret);
    const expected = insertAtCaret ? "слоово" : "речення";
    await expect(editor.locator("p").first()).toHaveText("Перший 👩‍💻 абзац.");
    await expect(editor.locator("p").last()).toHaveText(`До ${expected} після.`);
    await expect(editor.locator("strong,b")).toHaveText(expected);
    await page.getByRole("button", { name: "Post comment", exact: true }).click();
    await expect(page.getByRole("article")).toContainText(expected);
    await page.reload();
    await expect(
      page.getByRole("article").locator("p").filter({ hasText: "До" }).locator("strong,b").last(),
    ).toHaveText(expected);
  });
}

test("dictated replacement with no target range uses the active selection", async ({ page }) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.fill("А 👩‍💻 Б");
  await selectEditorText(editor, "👩‍💻", true);
  await editor.evaluate((root) =>
    root.dispatchEvent(
      new InputEvent("beforeinput", {
        bubbles: true,
        cancelable: true,
        inputType: "insertReplacementText",
        data: "нотатка",
      }),
    ),
  );
  await expect(editor).toHaveText("А нотатка Б");
});

test("successive dictation revisions change only the second occurrence of a word", async ({
  page,
}) => {
  await discussionFixture(page);
  const editor = page.getByRole("textbox", { name: "Comment", exact: true });
  await editor.fill("Є план. Ще план.");
  let previous = "план";
  for (const revision of ["плани", "планування", "план"]) {
    await selectEditorText(editor, "Є план", true);
    await editor.evaluate(
      (root, { previous, revision }) => {
        const text = root.querySelector("[data-lexical-text]")?.firstChild;
        if (!(text instanceof Text)) throw new Error("Missing dictated sentence");
        const index = text.data.lastIndexOf(previous);
        const target = new StaticRange({
          startContainer: text,
          endContainer: text,
          startOffset: index,
          endOffset: index + previous.length,
        });
        const event = new InputEvent("beforeinput", {
          inputType: "insertReplacementText",
          data: revision,
          cancelable: true,
          bubbles: true,
        });
        Object.defineProperty(event, "getTargetRanges", { value: () => [target] });
        root.dispatchEvent(event);
      },
      { previous, revision },
    );
    await expect(editor).toHaveText(`Є план. Ще ${revision}.`);
    previous = revision;
  }
});
