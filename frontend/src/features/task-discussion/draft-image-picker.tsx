import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { $createParagraphNode, $getRoot, $getSelection, $insertNodes } from "lexical";
import { useState } from "react";
import type { DraftImage } from "@/features/tasks/description-images";
import { DraftImageNode } from "./draft-image-node";
import { mediaKind } from "./media-reference";
import { useDraftVoice } from "./use-draft-voice";
import { useMediaClipboard } from "./use-media-clipboard";
import { VoiceCapture } from "./voice-capture";

export function DraftImagePicker({ files }: { files: Map<string, DraftImage> }) {
  const [editor] = useLexicalComposerContext();
  const [message, setMessage] = useState("");
  function add(file: File) {
    if (!editor.isEditable()) return;
    if (mediaKind(file.type) !== "image" || !file.size || file.size > 20 * 1024 * 1024) {
      setMessage("Choose a PNG, JPEG, GIF or WebP image up to 20 MiB.");
      return;
    }
    insertDraft({ file });
  }
  function insertDraft(entry: DraftImage) {
    const key = `draft-image-${crypto.getRandomValues(new Uint32Array(4)).join("-")}`;
    files.set(key, entry);
    editor.update(() => {
      if (!$getSelection()) $getRoot().selectEnd();
      const node = new DraftImageNode().setFileKey(key);
      $insertNodes([node]);
      const paragraph = $createParagraphNode();
      node.insertAfter(paragraph);
      paragraph.select();
    });
    setMessage("");
  }
  useMediaClipboard(editor, add, setMessage);
  const addVoice = useDraftVoice(insertDraft, setMessage);
  return (
    <div className="border-b p-2">
      <VoiceCapture target="new-description" onRecording={addVoice} />
      <label>
        Add image
        <input
          type="file"
          accept="image/png,image/jpeg,image/gif,image/webp"
          onChange={(event) => {
            const file = event.currentTarget.files?.[0];
            if (file) add(file);
            event.currentTarget.value = "";
          }}
        />
      </label>
      {message && <p role="status">{message}</p>}
    </div>
  );
}
