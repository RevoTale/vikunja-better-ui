import { useApolloClient, useMutation } from "@apollo/client/react";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import {
  $createParagraphNode,
  $getNodeByKey,
  $getRoot,
  $getSelection,
  $insertNodes,
  type LexicalEditor,
} from "lexical";
import { useCallback, useEffect, useRef, useState } from "react";
import { UploadDiscussionMediaDocument } from "@/graphql/graphql";
import { graphQLErrorMessage, mutationOutcomeUncertain } from "@/lib/user-error";
import type { MediaData } from "./media-html";
import { $createMediaNode, MediaNode } from "./media-node";
import { mediaKind } from "./media-reference";
import { findVoiceAttachment } from "./voice-attachment";
import type { VoiceRecording } from "./voice-capture";
import { permitVoice } from "./voice-retry";

export type UploadEditVersion = { expected: string; confirm: (version: string) => void };

export function useMediaUpload(
  taskId: string,
  csrfToken: string,
  onBusyChange: (busy: boolean) => void,
  editVersion?: UploadEditVersion,
) {
  const [editor] = useLexicalComposerContext();
  const insert = useMediaInsertion(editor);
  const uploadSource = useUploadSource(taskId, csrfToken, editVersion);
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [message, setMessage] = useState("");
  const inFlight = useRef(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const finishUpload = useCallback(() => {
    inFlight.current = false;
    if (!mounted.current) return;
    setBusy(false);
    onBusyChange(false);
  }, [onBusyChange]);

  const insertUpload = useCallback(
    async (file: File, voice?: VoiceRecording) => {
      if (inFlight.current || uncertain || !editor.isEditable()) return;
      const kind = validUploadSize(file) ? mediaKind(file.type) : null;
      if (!kind) {
        setMessage(
          "Choose a supported image, audio or video file, up to 20 MiB. SVG and embedded webpages are not supported.",
        );
        return;
      }
      inFlight.current = true;
      setBusy(true);
      onBusyChange(true);
      setMessage("");
      const nodeKey = await insert(pendingMedia(file, kind, voice));
      try {
        const source = await uploadSource(file, voice?.recovered);
        if (!mounted.current) return;
        permitUpload(source, voice);
        editor.update(() => $confirmUpload(nodeKey, source));
        setMessage(
          `${file.name} uploaded. It remains a task attachment if you abandon this draft.`,
        );
        return true;
      } catch (error) {
        editor.update(() => $getNodeByKey(nodeKey)?.remove());
        setMessage(
          graphQLErrorMessage(
            error,
            "Upload could not be confirmed. Check task attachments before trying again; the file may already be stored.",
          ),
        );
        setUncertain(mutationOutcomeUncertain(error));
        return undefined;
      } finally {
        finishUpload();
      }
    },
    [editor, insert, onBusyChange, uncertain, uploadSource, finishUpload],
  );

  return {
    editor,
    insert,
    uploadFile: insertUpload,
    uploadSource,
    uploadVoice: async (voice: VoiceRecording) => {
      if (!(await insertUpload(voice.file, voice)))
        throw new Error("Voice upload was not confirmed.");
      return false;
    },
    busy,
    uncertain,
    message,
    setMessage,
    allowRetry() {
      setUncertain(false);
      setMessage("");
    },
  };
}

function useUploadSource(taskId: string, csrfToken: string, editVersion?: UploadEditVersion) {
  const client = useApolloClient();
  const [upload] = useMutation(UploadDiscussionMediaDocument);
  return useCallback(
    async (file: File, recovered?: boolean) => {
      const existing = recovered ? await findVoiceAttachment(client, taskId, file) : undefined;
      if (existing) return existing;
      const result = await upload({
        variables: {
          input: {
            taskId,
            csrfToken,
            file,
            ...(editVersion && { expectedTaskVersion: editVersion.expected }),
          },
        },
      });
      const attachment = result.data?.uploadTaskMedia;
      if (!attachment) throw new Error("Missing upload confirmation");
      if (attachment.confirmedTaskVersion) editVersion?.confirm(attachment.confirmedTaskVersion);
      return attachment.sourceUrl;
    },
    [client, csrfToken, taskId, upload, editVersion],
  );
}

function useMediaInsertion(editor: LexicalEditor) {
  const insert = useCallback(
    (data: MediaData) =>
      new Promise<string>((resolve) => {
        editor.update(() => {
          if (!$getSelection()) $getRoot().selectEnd();
          const node = $createMediaNode(data);
          $insertNodes([node]);
          const paragraph = $createParagraphNode();
          node.insertAfter(paragraph);
          paragraph.select();
          resolve(node.getKey());
        });
      }),
    [editor],
  );

  return insert;
}

function validUploadSize(file: File): boolean {
  return file.size > 0 && file.size <= 20 * 1024 * 1024;
}

function $confirmUpload(nodeKey: string, source: string) {
  const node = $getNodeByKey(nodeKey);
  // Never restore a removed placeholder or replace the whole document.
  if (node instanceof MediaNode && node.isAttached()) node.setMedia({ ...node.getMedia(), source });
}

function pendingMedia(file: File, kind: MediaData["kind"], voice?: VoiceRecording): MediaData {
  return {
    source: "",
    kind,
    name: voice ? "Voice message" : file.name,
    alt: "",
    voice: voice ? { provider: voice.provider, recording: voice.file.name } : undefined,
  };
}

function permitUpload(source: string, voice?: VoiceRecording) {
  if (voice) permitVoice(voice.userId, source, voice.provider);
}
