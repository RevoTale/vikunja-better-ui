import { useApolloClient } from "@apollo/client/react";
import { useRef, useState } from "react";
import { permitVoice } from "@/features/task-discussion/voice-retry";
import {
  TaskDetailsDocument,
  UpdateTaskDocument,
  UploadDiscussionMediaDocument,
} from "@/graphql/graphql";
import { graphQLErrorMessage, mutationOutcomeUncertain } from "@/lib/user-error";
import { type DraftImage, descriptionImages } from "./description-images";
import { inlineTaskInput } from "./inline-task-input";
import type { CreatePayload } from "./use-create-task-mutation";

const descriptionChanged = new Error("The description changed. Open the task to finish editing.");

type Pending = { draft: ReturnType<typeof descriptionImages>; payload: CreatePayload };

export function useCreatedDescription(
  csrfToken: string | null | undefined,
  onCreated: (payload: CreatePayload, afterReady?: () => Promise<void>) => Promise<void>,
  openTask: (id: string, message: string) => Promise<void>,
) {
  const saveDescription = useDescriptionSave();
  const [files] = useState(() => new Map<string, DraftImage>());
  const pending = useRef<Pending | null>(null);
  const running = useRef(false);
  const [taskId, setTaskId] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);

  async function finish() {
    const work = pending.current;
    if (!work || !csrfToken || running.current) return;
    running.current = true;
    setBusy(true);
    setError("");
    setUncertain(false);
    try {
      await saveDescription(work, csrfToken, setUncertain);
      for (const entry of work.draft.entries)
        void entry.recording?.discard().catch(() => undefined);
      if (!work.payload.labelError)
        await openTask(work.payload.task.id, "Open the task to view the saved description.");
      else setTaskId("");
      pending.current = null;
    } catch (cause) {
      setError(
        cause === descriptionChanged
          ? descriptionChanged.message
          : graphQLErrorMessage(
              cause,
              "The description could not be finished. You can retry on this task.",
            ),
      );
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  function prepare(form: FormData) {
    if (!files.size) return onCreated;
    const draft = descriptionImages(String(form.get("description") ?? ""), files);
    if (!draft.entries.length) return onCreated;
    form.set("description", draft.render());
    return async (payload: CreatePayload) => {
      pending.current = { draft, payload };
      setTaskId(payload.task.id);
      await onCreated(payload, finish);
    };
  }
  return { files, taskId, busy, error, uncertain, finish, prepare };
}

function useDescriptionSave() {
  const client = useApolloClient();
  async function uploadImages(
    entries: DraftImage[],
    id: string,
    csrfToken: string,
    version: string,
    setUncertain: (value: boolean) => void,
  ) {
    for (const entry of entries) {
      if (entry.source) continue;
      try {
        const upload = await client.mutate({
          mutation: UploadDiscussionMediaDocument,
          variables: {
            input: { csrfToken, taskId: id, file: entry.file, expectedTaskVersion: version },
          },
        });
        const source = upload.data?.uploadTaskMedia.sourceUrl;
        if (!source) throw new Error("Upload confirmation missing.");
        entry.source = source;
        if (entry.recording) permitVoice(entry.recording.userId, source, entry.recording.provider);
        version = upload.data?.uploadTaskMedia.confirmedTaskVersion ?? version;
      } catch (cause) {
        setUncertain(mutationOutcomeUncertain(cause));
        throw cause;
      }
    }
    return version;
  }

  return async function saveDescription(
    work: Pending,
    csrfToken: string,
    setUncertain: (value: boolean) => void,
  ) {
    const id = work.payload.task.id;
    const { data } = await client.query({
      query: TaskDetailsDocument,
      variables: { id },
      fetchPolicy: "network-only",
    });
    const task = data?.task;
    if (!task) throw new Error("Task unavailable.");
    if (
      work.draft.entries.some((entry) => !entry.source) ||
      task.description !== work.draft.render()
    ) {
      if (task.description !== work.payload.task.description) throw descriptionChanged;
      const expectedVersion = await uploadImages(
        work.draft.entries,
        id,
        csrfToken,
        task.version,
        setUncertain,
      );
      const description = work.draft.render();
      const saved = await client.mutate({
        mutation: UpdateTaskDocument,
        variables: {
          input: { ...inlineTaskInput(task), expectedVersion, csrfToken, description },
        },
      });
      if (!saved.data?.updateTask) throw new Error("Description save was not confirmed.");
    }
  };
}
