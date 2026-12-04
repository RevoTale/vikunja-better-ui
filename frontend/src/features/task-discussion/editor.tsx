import { useApolloClient } from "@apollo/client/react";
import { $generateHtmlFromNodes } from "@lexical/html";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalExtensionComposer } from "@lexical/react/LexicalExtensionComposer";
import { HorizontalRulePlugin } from "@lexical/react/LexicalHorizontalRulePlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { useContext, useState } from "react";
import { DraftImagesContext } from "@/features/tasks/description-images";
import { DiscussionTaskLinkDocument } from "@/graphql/graphql";
import { DraftImagePicker } from "./draft-image-picker";
import { EditorBehavior } from "./editor-behavior";
import { EditorEmojiShortcodes } from "./editor-emoji-shortcodes";
import { createDiscussionExtension } from "./editor-extension";
import { EditorMarkdown } from "./editor-markdown";
import { EditorMedia } from "./editor-media";
import { EditorToolbar } from "./editor-toolbar";
import { cleanComment } from "./html";
import type { UploadEditVersion } from "./use-media-upload";
import { EditorVoiceContext } from "./voice-transcript";
import "./discussion.css";

export function DiscussionEditor({
  initialHtml,
  label,
  disabled,
  onChange,
  focusOnMount = false,
  taskId,
  csrfToken,
  onBusyChange,
  editVersion,
  compact = false,
}: {
  initialHtml: string;
  label: string;
  disabled: boolean;
  onChange: (html: string) => void;
  focusOnMount?: boolean;
  taskId?: string;
  csrfToken?: string | undefined;
  editVersion?: UploadEditVersion | undefined;
  onBusyChange?: (busy: boolean) => void;
  compact?: boolean;
}) {
  const [pasteNotice, setPasteNotice] = useState("");
  const draftImages = useContext(DraftImagesContext);
  const client = useApolloClient();
  // Initial content is consumed once. Only an explicit reset/restore remounts this editor.
  const [extension] = useState(() =>
    createDiscussionExtension(initialHtml, {
      origin: window.location.origin,
      resolveTitle: async (id) => {
        const result = await client.query({
          query: DiscussionTaskLinkDocument,
          variables: { id },
          fetchPolicy: "network-only",
        });
        return result.data?.task?.title ?? null;
      },
    }),
  );
  return (
    <EditorVoiceContext.Provider value={editVersion ? csrfToken : undefined}>
      <LexicalExtensionComposer extension={extension} contentEditable={null}>
        <fieldset
          disabled={disabled}
          className={compact ? "min-w-0" : "min-w-0 rounded-lg border bg-background"}
        >
          <legend className="sr-only">{label} editor</legend>
          {compact ? null : <EditorToolbar />}
          {taskId && csrfToken && onBusyChange ? (
            <EditorMedia
              editVersion={editVersion}
              taskId={taskId}
              csrfToken={csrfToken}
              onBusyChange={onBusyChange}
            />
          ) : null}
          {draftImages && <DraftImagePicker files={draftImages} />}
          {pasteNotice ? (
            <p role="status" className="p-2 text-sm">
              {pasteNotice}
            </p>
          ) : null}
          <ContentEditable
            aria-label={label}
            aria-multiline
            className={
              compact
                ? "discussion-rich-text min-h-12 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
                : "discussion-rich-text min-h-32 rounded-b-lg p-3 outline-none focus-visible:ring-2 focus-visible:ring-ring"
            }
          />
        </fieldset>
        <EditorBehavior
          mediaEnabled={Boolean(draftImages || (taskId && csrfToken && onBusyChange))}
          disabled={disabled}
          focusOnMount={focusOnMount}
          onPasteNotice={setPasteNotice}
        />
        <HorizontalRulePlugin />
        <EditorMarkdown />
        <EditorEmojiShortcodes />
        <OnChangePlugin
          ignoreSelectionChange
          onChange={(_, editor, tags) => {
            if (tags.has("vbu:initial-content")) return;
            editor.read(() => onChange(cleanComment($generateHtmlFromNodes(editor))));
          }}
        />
      </LexicalExtensionComposer>
    </EditorVoiceContext.Provider>
  );
}
