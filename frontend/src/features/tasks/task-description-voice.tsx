import { useApolloClient, useQuery } from "@apollo/client/react";
import { useEffect } from "react";
import { discardVoice } from "@/features/task-discussion/voice-draft-storage";
import { finishVoiceHTML } from "@/features/task-discussion/voice-html";
import { VoiceAccessContext } from "@/features/task-discussion/voice-transcript";
import {
  SaveVoiceDescriptionDocument,
  SessionDocument,
  TaskDetailsDocument,
} from "@/graphql/graphql";
import type { InlineTask } from "./inline-task-input";
import { TaskDescription } from "./task-description";

export function TaskDescriptionVoice({ task, enabled }: { task: InlineTask; enabled: boolean }) {
  const client = useApolloClient();
  const shouldLoad = enabled && !task.isDone && task.description.includes("data-voice-provider");
  const session = useQuery(SessionDocument, { skip: !shouldLoad, fetchPolicy: "cache-first" });
  const csrfToken = session.data?.session.csrfToken;
  const userId = session.data?.session.vikunjaUser?.id;
  useEffect(() => {
    if (!userId) return;
    const scope = `${userId}:description:${task.id}`;
    const stored = task.description.matchAll(/data-voice-recording="voice-([\da-f-]{36})\.wav"/g);
    for (const match of stored) {
      const id = match[1];
      if (id) void discardVoice(scope, id).catch(() => undefined);
    }
  }, [task.description, task.id, userId]);
  const persist = async (source: string, text: string) => {
    if (!csrfToken) throw new Error("Task session unavailable.");
    const { data } = await client.query({
      query: TaskDetailsDocument,
      variables: { id: task.id },
      fetchPolicy: "network-only",
    });
    if (!data?.task || data.task.isDone) throw new Error("Task unavailable.");
    const description = finishVoiceHTML(data.task.description, source, text);
    if (description === null) return;
    const result = await client.mutate({
      mutation: SaveVoiceDescriptionDocument,
      variables: {
        input: {
          taskId: task.id,
          expectedDescription: data.task.description,
          csrfToken,
          description,
        },
      },
    });
    if (!result.data?.saveVoiceDescription) throw new Error("Transcript save was not confirmed.");
    await client.refetchQueries({ include: [TaskDetailsDocument] });
  };
  return (
    <VoiceAccessContext.Provider
      value={shouldLoad && csrfToken && userId ? { csrfToken, userId, persist } : null}
    >
      <TaskDescription description={task.description} compact />
    </VoiceAccessContext.Provider>
  );
}
