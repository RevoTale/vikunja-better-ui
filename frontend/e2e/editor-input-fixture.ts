import type { Locator } from "@playwright/test";

export async function selectEditorText(editor: Locator, word: string, backward = false) {
  await editor.evaluate(
    async (root, options) => {
      root.focus();
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const selection = window.getSelection();
      for (let node = walker.nextNode(); node && selection; node = walker.nextNode()) {
        const index = node.textContent?.indexOf(options.word) ?? -1;
        if (index < 0) continue;
        const end = index + options.word.length;
        selection.setBaseAndExtent(
          node,
          options.backward ? end : index,
          node,
          options.backward ? index : end,
        );
        await new Promise(requestAnimationFrame);
        return;
      }
      throw new Error("Cannot select the expected text");
    },
    { word, backward },
  );
}

export async function pasteEditorText(editor: Locator, plain: string, html = "") {
  await editor.evaluate(
    (root, data) => {
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", data.plain);
      if (data.html) clipboardData.setData("text/html", data.html);
      root.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
      );
    },
    { plain, html },
  );
}
