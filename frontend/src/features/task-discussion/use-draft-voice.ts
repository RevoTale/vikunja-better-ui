import { useApolloClient, useQuery } from "@apollo/client/react";
import { useEffect, useRef } from "react";
import type { DraftImage } from "@/features/tasks/description-images";
import { SessionDocument, TranscribeVoiceDocument } from "@/graphql/graphql";
import type { VoiceRecording } from "./voice-capture";
import { attemptVoice, voiceJobKey } from "./voice-retry";

export function useDraftVoice(
  insert: (entry: DraftImage) => void,
  feedback: (message: string) => void,
) {
  const client = useApolloClient();
  const session = useQuery(SessionDocument, { fetchPolicy: "cache-first" });
  const controllers = useRef(new Set<AbortController>());
  useEffect(() => {
    const running = controllers.current;
    return () => {
      for (const controller of running) controller.abort();
    };
  }, []);
  return async (recording: VoiceRecording) => {
    const csrfToken = session.data?.session.csrfToken;
    const voice = { provider: recording.provider, recording: recording.file.name };
    const entry: DraftImage = { file: recording.file, recording, voice };
    insert(entry);
    if (!csrfToken || !recording.provider) return false;
    const controller = new AbortController();
    controllers.current.add(controller);
    void attemptVoice({
      signal: controller.signal,
      key: voiceJobKey(recording.userId, recording.file.name),
      restart: false,
      keepResult: true,
      request: async () => {
        const { data } = await client.mutate({
          mutation: TranscribeVoiceDocument,
          variables: { input: { csrfToken, providerId: recording.provider, file: recording.file } },
          context: { fetchOptions: { signal: controller.signal } },
        });
        return (
          data?.transcribeVoice ?? {
            text: null,
            message: null,
            retryable: true,
            retryAfterSeconds: 0,
          }
        );
      },
      save: (transcript) => {
        entry.voice = { ...voice, transcript };
        return Promise.resolve();
      },
      feedback,
    }).finally(() => controllers.current.delete(controller));
    return false;
  };
}
