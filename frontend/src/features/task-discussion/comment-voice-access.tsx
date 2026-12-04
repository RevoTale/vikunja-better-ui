import { useApolloClient } from "@apollo/client/react";
import {
  type DiscussionCommentFragment,
  DiscussionOriginalDocument,
  UpdateDiscussionCommentDocument,
} from "@/graphql/graphql";
import { CommentBody } from "./comment-body";
import type { DiscussionAccess } from "./comment-card";
import { finishVoiceHTML } from "./voice-html";
import { VoiceAccessContext } from "./voice-transcript";

export function CommentVoiceAccess({
  taskId,
  comment,
  access,
  onChanged,
  onOriginal,
}: {
  taskId: string;
  comment: DiscussionCommentFragment;
  access: DiscussionAccess | undefined;
  onChanged: () => void;
  onOriginal: (id: string) => void;
}) {
  const client = useApolloClient();
  const { id: commentId, author, bodyHtml } = comment;
  return (
    <VoiceAccessContext.Provider
      value={
        access && access.authorId === author.id
          ? {
              userId: access.authorId,
              csrfToken: access.csrfToken,
              persist: async (source, text) => {
                const { data } = await client.query({
                  query: DiscussionOriginalDocument,
                  variables: { taskId, commentId },
                  fetchPolicy: "network-only",
                });
                const current = data?.taskComment;
                if (!current || current.author.id !== access.authorId)
                  throw new Error("Comment unavailable.");
                const next = finishVoiceHTML(current.bodyHtml, source, text);
                if (!next) return;
                const saved = await client.mutate({
                  mutation: UpdateDiscussionCommentDocument,
                  variables: {
                    input: { taskId, commentId, csrfToken: access.csrfToken, bodyHtml: next },
                  },
                });
                if (!saved.data?.updateTaskComment)
                  throw new Error("Transcript save was not confirmed.");
                onChanged();
              },
            }
          : null
      }
    >
      <CommentBody html={bodyHtml} taskId={taskId} onOriginal={onOriginal} />
    </VoiceAccessContext.Provider>
  );
}
