import { useApolloClient } from "@apollo/client/react";
import {
  CreateDiscussionCommentDocument,
  DiscussionCommentsDocument,
  UploadDiscussionMediaDocument,
} from "@/graphql/graphql";
import { mutationOutcomeUncertain } from "@/lib/user-error";
import { draftStorage } from "./draft";
import { findVoiceAttachment } from "./voice-attachment";
import type { VoiceRecording } from "./voice-capture";
import { voiceLink } from "./voice-html";
import { permitVoice } from "./voice-retry";

export function useVoiceComment(
  taskId: string,
  csrfToken: string,
  quote: string,
  onSaved: () => void,
) {
  const client = useApolloClient();

  async function upload(file: File) {
    const { data } = await client.mutate({
      mutation: UploadDiscussionMediaDocument,
      variables: { input: { taskId, csrfToken, file } },
    });
    const source = data?.uploadTaskMedia.sourceUrl;
    if (!source) throw new Error("The recording upload could not be confirmed.");
    return source;
  }

  async function post(recording: VoiceRecording) {
    const cached = recording.recovered
      ? await findVoiceAttachment(client, taskId, recording.file)
      : undefined;
    const source = cached ?? (await upload(recording.file));
    const storage = draftStorage();
    const key = `vbu:voice-post:${recording.userId}:${taskId}:${recording.file.name}`;
    permitVoice(recording.userId, source, recording.provider);
    if (storage?.getItem(key)) {
      const { data } = await client.query({
        query: DiscussionCommentsDocument,
        variables: { taskId, page: 1, order: "DESC" },
        fetchPolicy: "network-only",
      });
      if (
        !data?.taskComments.items.some(
          (item) => item.author.id === recording.userId && item.bodyHtml.includes(source),
        )
      )
        throw new Error("The earlier voice post could not be confirmed.");
    } else {
      storage?.setItem(key, "pending");
      await create(recording, source, key, storage);
    }
    storage?.removeItem(key);
    onSaved();
    return true;
  }

  async function create(
    recording: VoiceRecording,
    source: string,
    key: string,
    storage: Storage | undefined,
  ) {
    const bodyHtml =
      quote +
      voiceLink(source, { provider: recording.provider, recording: recording.file.name }).outerHTML;
    try {
      const { data } = await client.mutate({
        mutation: CreateDiscussionCommentDocument,
        variables: { input: { taskId, csrfToken, bodyHtml } },
      });
      if (!data?.createTaskComment) throw new Error("The voice post could not be confirmed.");
    } catch (error) {
      if (!mutationOutcomeUncertain(error)) storage?.removeItem(key);
      throw error;
    }
  }
  return { post, checkpoint: upload };
}
