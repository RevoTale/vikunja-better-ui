import { useApolloClient, useQuery } from "@apollo/client/react";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { TranscribeVoiceDocument, VoiceProviderDocument } from "@/graphql/graphql";
import { mediaReference } from "./media-reference";
import type { VoiceMetadata } from "./voice-html";
import {
  attemptVoice,
  permitVoice,
  type VoiceRetry,
  voiceJobKey,
  voiceKey,
  voicePermitted,
} from "./voice-retry";

type VoiceAccess = {
  draft?: boolean;
  csrfToken: string;
  userId: string;
  persist: (source: string, transcript: string) => Promise<void>;
};

export const VoiceAccessContext = createContext<VoiceAccess | null>(null);
export const EditorVoiceContext = createContext<string | undefined>(undefined);

export function VoiceTranscript({ source, voice }: { source: string; voice: VoiceMetadata }) {
  const access = useContext(VoiceAccessContext);
  if (voice.transcript !== undefined)
    return (
      <details>
        <summary className="cursor-pointer text-sm">Transcript</summary>
        <blockquote className="whitespace-pre-wrap">
          {voice.transcript || "No speech detected."}
        </blockquote>
      </details>
    );
  if (!voice.provider) return null;
  if (!access) return <p className="text-xs text-muted-foreground">Transcript pending</p>;
  return <ConfiguredTranscription source={source} access={access} recording={voice.recording} />;
}

function ConfiguredTranscription({
  source,
  access,
  recording,
}: {
  source: string;
  access: VoiceAccess;
  recording: string | undefined;
}) {
  const { data, loading } = useQuery(VoiceProviderDocument);
  const provider = data?.voiceProvider?.id;
  if (loading) return null;
  if (!provider) return <p className="text-xs text-muted-foreground">Transcription unavailable</p>;
  return (
    <TranscriptionProgress
      key={provider}
      source={source}
      access={access}
      provider={provider}
      recording={recording}
    />
  );
}

function TranscriptionProgress({
  source,
  access,
  provider,
  recording,
}: {
  source: string;
  access: VoiceAccess;
  provider: string;
  recording: string | undefined;
}) {
  const apollo = useApolloClient();
  const [feedback, setFeedback] = useState("Transcript pending");
  const [exhausted, setExhausted] = useState(false);
  const [restart, setRestart] = useState(0);
  const persist = useRef(access.persist);
  useEffect(() => {
    persist.current = access.persist;
  }, [access.persist]);
  const { csrfToken, userId, draft } = access;
  useEffect(() => {
    const reference = mediaReference(source);
    if (!reference) return;
    const key = voiceKey(userId, source);
    if (!voicePermitted(key, provider)) {
      setFeedback("Transcript pending.");
      setExhausted(true);
      return;
    }
    const controller = new AbortController();
    const request = async (): Promise<VoiceRetry> => {
      const { data } = await apollo.mutate({
        mutation: TranscribeVoiceDocument,
        variables: {
          input: {
            providerId: provider,
            csrfToken,
            taskId: reference.taskId,
            attachmentId: reference.attachmentId,
          },
        },
        context: { fetchOptions: { signal: controller.signal } },
      });
      return (
        data?.transcribeVoice ?? {
          text: null,
          message: "No transcription was returned.",
          retryable: true,
          retryAfterSeconds: 0,
        }
      );
    };
    void attemptVoice({
      key: voiceJobKey(userId, recording) || key,
      restart: restart > 0,
      signal: controller.signal,
      keepResult: Boolean(draft),
      request,
      save: (transcript) => persist.current(source, transcript),
      feedback: (message, stopped) => {
        setFeedback(message);
        setExhausted(stopped);
      },
    });
    return () => controller.abort();
  }, [apollo, csrfToken, draft, provider, recording, restart, source, userId]);
  return (
    <div>
      <p role="status" className="text-xs text-muted-foreground">
        {feedback}
      </p>
      {exhausted && (
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            permitVoice(userId, source, provider);
            setRestart((value) => value + 1);
          }}
        >
          Retry transcription
        </Button>
      )}
    </div>
  );
}
