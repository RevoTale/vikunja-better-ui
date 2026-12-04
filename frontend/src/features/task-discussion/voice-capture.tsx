import { useQuery } from "@apollo/client/react";
import { Mic, Pause, Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { AppSelect } from "@/components/app-select";
import { Button } from "@/components/ui/button";
import { SessionDocument, VoiceProvidersDocument } from "@/graphql/graphql";
import { useVoiceCapture } from "./use-voice-capture";
import { discardVoice, recoverVoice, type VoiceChunk } from "./voice-draft-storage";
import { voiceWAV } from "./voice-wav";

export type VoiceRecording = {
  file: File;
  recovered: boolean;
  provider: string;
  userId: string;
  discard: () => Promise<unknown>;
};
type VoiceCaptureProps = {
  target: string;
  disabled?: boolean;
  onRecording: (recording: VoiceRecording) => Promise<boolean>;
  onCheckpoint?: (file: File) => Promise<string>;
};

export function VoiceCapture(props: VoiceCaptureProps) {
  const { data } = useQuery(SessionDocument, { fetchPolicy: "cache-first" });
  const user = data?.session.vikunjaUser?.id;
  if (!user) return null;
  const scope = `${user}:${props.target}`;
  return <RecorderControl key={scope} scope={scope} userId={user} {...props} />;
}

function RecorderControl({
  scope,
  userId,
  disabled,
  onRecording,
  onCheckpoint,
}: VoiceCaptureProps & { scope: string; userId: string }) {
  const available =
    typeof AudioWorkletNode === "function" && Boolean(navigator.mediaDevices?.getUserMedia);
  const providers = useQuery(VoiceProvidersDocument, {
    skip: !available,
    fetchPolicy: "cache-first",
  });
  const options = providers.data?.voiceProviders ?? [];
  const [selection, setSelection] = useState("");
  const [drafts, setDrafts] = useState<VoiceChunk[][]>([]);
  const [feedback, setFeedback] = useState("");
  const provider =
    selection === "__audio-only"
      ? "__audio-only"
      : (options.find((option) => option.id === selection)?.id ?? options[0]?.id ?? "");
  const submission = useRef(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    void recoverVoice(scope).then(
      (stored) => {
        if (active) setDrafts(stored);
      },
      () => {
        if (active) setFeedback("Local recording storage is unavailable.");
      },
    );
    return () => {
      active = false;
    };
  }, [scope]);

  async function send(file: File, id: string, recovered = false) {
    if (submission.current) return;
    submission.current = true;
    setSending(true);
    setFeedback("");
    const discard = () => discardVoice(scope, id);
    try {
      if (
        await onRecording({
          file,
          provider: provider === "__audio-only" ? "" : provider,
          userId,
          discard,
          recovered,
        })
      )
        await discard();
      setDrafts((current) => current.filter((draft) => draft[0]?.id !== id));
    } catch {
      setFeedback("Sending could not be confirmed. You can recover the local recording.");
      await refreshDrafts();
    } finally {
      submission.current = false;
      setSending(false);
    }
  }

  async function refreshDrafts() {
    try {
      setDrafts(await recoverVoice(scope));
    } catch {
      setFeedback("Local recording storage is unavailable.");
    }
  }

  async function interrupted(file: File) {
    setFeedback("Recording interrupted. Recovering captured audio…");
    await refreshDrafts();
    if (!onCheckpoint) {
      setFeedback("Recording interrupted. Check the locally recovered audio below.");
      return;
    }
    try {
      await onCheckpoint(file);
      setFeedback("Recording saved as a task attachment. You can send it from this editor.");
    } catch {
      setFeedback("Upload could not be confirmed. Check the recovered recording below.");
    }
  }

  const capture = useVoiceCapture(scope, send, interrupted, setFeedback);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Microphone capture={capture} disabled={Boolean(disabled || sending || !available)} />
      <VoiceProviderPicker
        options={options}
        provider={provider}
        disabled={capture.recording || sending}
        onSelect={setSelection}
      />
      <RecoveredRecordings
        drafts={drafts}
        disabled={Boolean(sending || disabled || capture.recording)}
        send={send}
      />
      <p className="text-xs text-muted-foreground" role="status">
        {available
          ? feedback || (sending ? "Saving voice message…" : "")
          : "Recording requires HTTPS and microphone access."}
      </p>
    </div>
  );
}

function RecoveredRecordings({
  drafts,
  disabled,
  send,
}: {
  drafts: VoiceChunk[][];
  disabled: boolean;
  send: (file: File, id: string, recovered: boolean) => Promise<void>;
}) {
  return drafts.map((draft) => {
    const first = draft[0];
    if (!first) return null;
    return (
      <Button
        key={first.id}
        type="button"
        variant="outline"
        disabled={disabled}
        onClick={() => {
          const file = voiceWAV(
            first.id,
            first.sampleRate,
            draft.map((chunk) => chunk.pcm),
          );
          if (file) void send(file, first.id, true);
        }}
      >
        Send recovered recording
      </Button>
    );
  });
}

function Microphone({
  capture,
  disabled,
}: {
  capture: ReturnType<typeof useVoiceCapture>;
  disabled: boolean;
}) {
  const label = capture.recording
    ? capture.locked
      ? "Send voice message"
      : "Release to send voice message"
    : "Hold to record voice message";
  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11 touch-none select-none"
        aria-label={label}
        aria-pressed={capture.recording}
        disabled={disabled}
        {...capture.events}
      >
        {capture.recording ? <Square aria-hidden="true" /> : <Mic aria-hidden="true" />}
      </Button>
      {capture.locked && (
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="size-11"
          aria-label={capture.paused ? "Resume voice recording" : "Pause voice recording"}
          onClick={capture.togglePause}
        >
          {capture.paused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
        </Button>
      )}
    </>
  );
}

function VoiceProviderPicker({
  options,
  provider,
  disabled,
  onSelect,
}: {
  options: readonly { id: string; label: string }[];
  provider: string;
  disabled: boolean;
  onSelect: (value: string) => void;
}) {
  if (!options.length) return null;
  return (
    <AppSelect
      aria-label="Transcription provider"
      value={provider}
      options={[
        ...options.map(({ id, label }) => ({ value: id, label })),
        { value: "__audio-only", label: "Audio only" },
      ]}
      onValueChange={onSelect}
      disabled={disabled}
    />
  );
}
