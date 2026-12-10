import {
  $getSelection,
  $isRangeSelection,
  $isTextNode,
  getNearestEditorFromDOMNode,
  type LexicalEditor,
} from "lexical";

// iOS can revise or extend a phrase while an earlier word is still selected.
// Lexical 0.54 only adopts the browser's target when its selection is collapsed.
export function $syncKeyboardTarget(event: InputEvent, editor: LexicalEditor) {
  if (
    event.isComposing ||
    editor.isComposing() ||
    (event.inputType !== "insertText" && event.inputType !== "insertReplacementText")
  )
    return false;
  const selection = $getSelection();
  if (!$isRangeSelection(selection) || selection.isCollapsed()) return false;
  const target = event.getTargetRanges?.()[0];
  if (
    !target ||
    getNearestEditorFromDOMNode(target.startContainer) !== editor ||
    getNearestEditorFromDOMNode(target.endContainer) !== editor
  )
    return false;
  selection.applyDOMRange(target);
  // Replacing text inherits the first selected character's format in Lexical.
  // At a new insertion point, discard the typing format from the stale selection.
  if (target.collapsed && selection.isCollapsed()) {
    const node = selection.anchor.getNode();
    selection.setFormat($isTextNode(node) ? node.getFormat() : 0);
    selection.setStyle($isTextNode(node) ? node.getStyle() : "");
  }
  return false;
}
