import type { ApolloClient } from "@apollo/client";
import { DiscussionAttachmentsDocument } from "@/graphql/graphql";

export async function findVoiceAttachment(client: ApolloClient, taskId: string, file: File) {
  for (let page = 1; page <= 10; page++) {
    const { data } = await client.query({
      query: DiscussionAttachmentsDocument,
      variables: { taskId, page },
      fetchPolicy: "network-only",
    });
    if (!data) throw new Error("Task attachments are unavailable.");
    const match = data.taskAttachments.items.find(
      (item) => item.name === file.name && item.sizeBytes === file.size,
    );
    if (match) return match.sourceUrl;
    if (!data.taskAttachments.hasMore) return undefined;
  }
  throw new Error("The recording upload could not be reconciled.");
}
