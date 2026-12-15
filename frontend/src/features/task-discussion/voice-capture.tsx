import { useQuery } from "@apollo/client/react";
import { Mic, Pause, Play, Square } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { SessionDocument, VoiceProviderDocument } from "@/graphql/graphql";
import { recordingUnavailable } from "./microphone-access";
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
  const unavailable = recordingUnavailable();
  const configuration = useQuery(VoiceProviderDocument, {
    skip: Boolean(unavailable),
    fetchPolicy: "cache-first",
  });
  const [drafts, setDrafts] = useState<VoiceChunk[][]>([]);
  const [feedback, setFeedback] = useState("");
  const provider = configuration.data?.voiceProvider?.id ?? "";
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
          provider,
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
      <Microphone
        capture={capture}
        disabled={Boolean(disabled || sending || unavailable || configuration.loading)}
      />
      <RecoveredRecordings
        drafts={drafts}
        disabled={Boolean(sending || disabled || capture.busy || configuration.loading)}
        send={send}
      />
      <p className="text-xs text-muted-foreground" role="status">
        {unavailable || feedback || (sending ? "Saving voice message…" : "")}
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
  const permissionPress = useRef(false);
  if (capture.access.required) {
    return (
      <Button
        key="permission"
        type="button"
        variant="outline"
        className="min-h-11"
        disabled={disabled}
        onPointerDown={(event) => {
          permissionPress.current = event.isPrimary && event.button === 0;
        }}
        onPointerCancel={() => {
          permissionPress.current = false;
        }}
        onClick={(event) => {
          // A refused hold can replace the record button before its click arrives.
          // Keyboard and assistive clicks have no preceding pointer press.
          if (event.detail !== 0 && !permissionPress.current) return;
          permissionPress.current = false;
          if (capture.access.requesting) capture.access.cancel();
          else void capture.access.enable();
        }}
      >
        <Mic aria-hidden="true" />{" "}
        {capture.access.requesting ? "Cancel request" : "Enable microphone"}
      </Button>
    );
  }
  const label = capture.recording
    ? capture.locked
      ? "Send voice message"
      : "Release to send voice message"
    : "Hold to record voice message";
  return (
    <>
      <Button
        key="record"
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
