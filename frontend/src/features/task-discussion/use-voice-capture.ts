import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
import { openVoiceRecorder } from "./voice-recorder";

export function useVoiceCapture(
  scope: string,
  onRecording: (file: File, id: string) => Promise<void>,
  onInterrupted: (file: File, id: string) => Promise<void>,
  onFeedback: (feedback: string) => void,
) {
  const active = useRef<ReturnType<typeof openVoiceRecorder> | undefined>(undefined);
  const finishing = useRef(false);
  const mounted = useRef(true);
  const [recording, setRecording] = useState(false);
  const press = useRef<{ y: number; locked: boolean } | null>(null);
  const [locked, lock] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      void active.current?.then((recorder) => recorder.stop()).catch(() => undefined);
    };
  }, []);

  function start() {
    if (active.current || finishing.current) return;
    setRecording(true);
    onFeedback("Recording…");
    active.current = openVoiceRecorder(
      scope,
      () => onFeedback("Local backup is unavailable. Keep this page open."),
      () => void finish(false),
    );
    void active.current.catch(() => {
      if (!mounted.current) return;
      active.current = undefined;
      setRecording(false);
      onFeedback("Microphone could not be opened.");
    });
  }

  async function finish(send: boolean) {
    const opened = active.current;
    if (!opened) return;
    active.current = undefined;
    finishing.current = true;
    try {
      const recorder = await opened;
      const file = await recorder.stop();
      if (!mounted.current) return;
      if (!file) onFeedback("No audio was captured.");
      else await (send ? onRecording : onInterrupted)(file, recorder.id);
    } catch {
      if (mounted.current)
        onFeedback("Recording could not be finished. Reopen this editor to recover it.");
    } finally {
      finishing.current = false;
      if (mounted.current) {
        press.current = null;
        lock(false);
        setPaused(false);
        setRecording(false);
      }
    }
  }

  function togglePause() {
    const pending = active.current;
    if (!pending) return;
    void pending
      .then((recorder) => recorder.pause(!paused))
      .then(
        () => setPaused(!paused),
        () => onFeedback("The microphone could not change state."),
      );
  }

  return {
    recording,
    locked,
    paused,
    togglePause,
    events: voiceEvents({ press, active, locked, lock, start, finish }),
  };
}

function voiceEvents({
  press,
  active,
  locked,
  lock,
  start,
  finish,
}: {
  press: React.RefObject<{ y: number; locked: boolean } | null>;
  active: React.RefObject<ReturnType<typeof openVoiceRecorder> | undefined>;
  locked: boolean;
  lock: (value: boolean) => void;
  start: () => void;
  finish: (send: boolean) => Promise<void>;
}) {
  return {
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0 || locked) return;
      press.current = { y: event.clientY, locked: false };
      event.currentTarget.setPointerCapture(event.pointerId);
      start();
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      if (!press.current || press.current.locked || !active.current) return;
      if (press.current.y - event.clientY < 55) return;
      press.current.locked = true;
      lock(true);
    },
    onPointerUp() {
      if (press.current?.locked) {
        press.current = null;
        return;
      }
      void finish(true);
    },
    onPointerCancel() {
      void finish(false);
    },
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key !== " " || event.repeat || locked) return;
      event.preventDefault();
      start();
    },
    onKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key !== " ") return;
      event.preventDefault();
      void finish(true);
    },
    onClick(event: React.MouseEvent<HTMLButtonElement>) {
      if (event.detail !== 0 || press.current?.locked) return;
      if (active.current) void finish(true);
      else start();
    },
  };
}
