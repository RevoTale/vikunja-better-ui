import { $isCodeNode } from "@lexical/code-core";
import { $generateNodesFromDOM } from "@lexical/html";
import { $toggleLink } from "@lexical/link";
import {
  $addUpdateTag,
  $generateNodesFromRawText,
  $getSelection,
  $insertNodes,
  $isParagraphNode,
  $isRangeSelection,
  $isTextNode,
  type LexicalEditor,
  PASTE_TAG,
  type RangeSelection,
} from "lexical";
import { matchDiscussionUrl } from "./discussion-links";
import { editorDocument, hasUnsupportedContent } from "./html";

export function $pasteClipboard(
  editor: LexicalEditor,
  clipboard: DataTransfer,
  onNotice: (notice: string) => void,
) {
  $addUpdateTag(PASTE_TAG);
  const selection = $getSelection();
  const text = clipboard.getData("text/plain").replace(/\r\n?/gu, "\n");
  onNotice("");
  if (
    $isRangeSelection(selection) &&
    ($isCodeNode(selection.anchor.getNode()) || $isCodeNode(selection.anchor.getNode().getParent()))
  ) {
    if (text) selection.insertRawText(text);
    return;
  }
  const match = matchDiscussionUrl(text);
  if (
    $isRangeSelection(selection) &&
    !selection.isCollapsed() &&
    !selection.hasFormat("code") &&
    match?.text === text
  ) {
    $toggleLink(match.url, { target: "_blank", rel: "noopener noreferrer" });
    return;
  }
  const html = clipboard.getData("text/html");
  if (html && hasUnsupportedContent(html))
    onNotice(
      "Some pasted content is unsupported here and was not inserted. Review the result before posting; upload media as task attachments instead.",
    );
  const nodes = html ? $generateNodesFromDOM(editor, editorDocument(html)) : [];
  const [first] = nodes;
  const emptyParagraph = nodes.length === 1 && $isParagraphNode(first) && first.isEmpty();
  if (nodes.length && !emptyParagraph) $insertNodes(nodes);
  else if (text && $isRangeSelection(selection)) $pastePlainText(selection, text);
}

function $pastePlainText(selection: RangeSelection, text: string) {
  if (!/[\t\r\n]/u.test(text)) {
    selection.insertText(text);
    return;
  }
  const start = selection.isBackward() ? selection.focus : selection.anchor;
  const node = start.getNode();
  const replaced = !selection.isCollapsed() && $isTextNode(node) ? node : null;
  const format = replaced?.getFormat() ?? selection.format;
  const style = replaced?.getStyle() ?? selection.style;
  const nodes = $generateNodesFromRawText(text);
  for (const part of nodes) {
    if ($isTextNode(part)) part.setFormat(format).setStyle(style);
  }
  selection.insertNodes(nodes);
}
