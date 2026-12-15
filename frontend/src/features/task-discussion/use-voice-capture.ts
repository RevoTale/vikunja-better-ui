import {
  type KeyboardEvent,
  type PointerEvent,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from "react";
import { useMicrophoneAccess } from "./microphone-access";
import { openVoiceRecorder } from "./voice-recorder";

type Recorder = Awaited<ReturnType<typeof openVoiceRecorder>>;
type Contact = { id: number | "space"; y: number; locked: boolean };

export function useVoiceCapture(
  scope: string,
  onRecording: (file: File, id: string) => Promise<void>,
  onInterrupted: (file: File, id: string) => Promise<void>,
  onFeedback: (feedback: string) => void,
) {
  const access = useMicrophoneAccess(onFeedback);
  const opening = useRef<AbortController | null>(null);
  const active = useRef<Recorder | null>(null);
  const finishing = useRef(false);
  const mounted = useRecorderLifetime(active, opening, () => finish(false));
  const press = useRef<Contact | null>(null);
  const [phase, setPhase] = useState<"idle" | "opening" | "recording">("idle");
  const recording = phase === "recording";
  const [locked, lock] = useState(false);
  const [paused, setPaused] = useState(false);

  function reset() {
    press.current = null;
    lock(false);
    setPaused(false);
    setPhase("idle");
  }

  function start() {
    if (opening.current || active.current || finishing.current) return;
    const controller = new AbortController();
    opening.current = controller;
    setPhase("opening");
    onFeedback("Opening microphone…");
    void openVoiceRecorder(
      scope,
      controller.signal,
      () => onFeedback("Local backup is unavailable. Keep this page open."),
      () => void finish(false),
    ).then(
      (recorder) => {
        if (controller.signal.aborted) {
          void recorder.stop().catch(() => undefined);
          return;
        }
        opening.current = null;
        active.current = recorder;
        if (press.current?.locked) lock(true);
        setPhase("recording");
        onFeedback("Recording…");
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        opening.current = null;
        reset();
        access.failed(error);
      },
    );
  }

  function finish(send: boolean) {
    if (opening.current) {
      opening.current.abort();
      opening.current = null;
      reset();
      onFeedback("Hold until recording starts, then release to send.");
      return;
    }
    const recorder = active.current;
    if (!recorder) return;
    active.current = null;
    finishing.current = true;
    void finishRecording(recorder, send ? onRecording : onInterrupted, mounted, onFeedback).finally(
      () => {
        finishing.current = false;
        if (mounted.current) reset();
      },
    );
  }

  const togglePause = () => {
    const recorder = active.current;
    if (!recorder) return;
    void recorder.pause(!paused).then(
      () => {
        if (active.current === recorder) setPaused(!paused);
      },
      () => onFeedback("The microphone could not change state."),
    );
  };
  return {
    access,
    busy: phase !== "idle" || access.requesting,
    recording,
    locked,
    paused,
    togglePause,
    events: voiceEvents({ press, recording, locked, lock, start, finish }),
  };
}

function useRecorderLifetime(
  active: React.RefObject<Recorder | null>,
  opening: React.RefObject<AbortController | null>,
  interrupt: () => void,
) {
  const mounted = useRef(true);
  const onHide = useEffectEvent(interrupt);
  useEffect(() => {
    mounted.current = true;
    function onVisibilityChange() {
      if (document.hidden) onHide();
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onHide);
    return () => {
      mounted.current = false;
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onHide);
      opening.current?.abort();
      void active.current?.stop().catch(() => undefined);
    };
  }, [active, opening]);
  return mounted;
}

async function finishRecording(
  recorder: Recorder,
  deliver: (file: File, id: string) => Promise<void>,
  mounted: React.RefObject<boolean>,
  feedback: (message: string) => void,
) {
  try {
    const file = await recorder.stop();
    if (!mounted.current) return;
    if (!file) feedback("No audio was captured.");
    else await deliver(file, recorder.id);
  } catch {
    if (mounted.current)
      feedback("Recording could not be finished. Reopen this editor to recover it.");
  }
}

function voiceEvents({
  press,
  recording,
  locked,
  lock,
  start,
  finish,
}: {
  press: React.RefObject<Contact | null>;
  recording: boolean;
  locked: boolean;
  lock: (value: boolean) => void;
  start: () => void;
  finish: (send: boolean) => void;
}) {
  function interrupt(event: PointerEvent<HTMLButtonElement>) {
    if (press.current?.id !== event.pointerId) return;
    press.current = null;
    finish(false);
  }

  return {
    onPointerDown(event: PointerEvent<HTMLButtonElement>) {
      if (event.button !== 0 || press.current || !event.isPrimary) return;
      press.current = { id: event.pointerId, y: event.clientY, locked: false };
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // A cancelled touch may already be gone. Never start an unowned recording.
        press.current = null;
        return;
      }
      if (!locked) start();
    },
    onPointerMove(event: PointerEvent<HTMLButtonElement>) {
      if (locked || press.current?.id !== event.pointerId || press.current.locked) return;
      if (press.current.y - event.clientY < 55) return;
      press.current.locked = true;
      if (recording) lock(true);
    },
    onPointerUp(event: PointerEvent<HTMLButtonElement>) {
      if (press.current?.id !== event.pointerId) return;
      const slide = press.current.locked;
      press.current = null;
      if (!slide) finish(true);
      else if (!recording) finish(false);
    },
    onPointerCancel: interrupt,
    onLostPointerCapture: interrupt,
    ...keyboardEvents(press, locked, start, finish),
    onClick(event: React.MouseEvent<HTMLButtonElement>) {
      if (event.detail !== 0 || press.current) return;
      if (locked) finish(true);
      else {
        lock(true);
        start();
      }
    },
  };
}

function keyboardEvents(
  press: React.RefObject<Contact | null>,
  locked: boolean,
  start: () => void,
  finish: (send: boolean) => void,
) {
  return {
    onKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key !== " ") return;
      event.preventDefault();
      if (event.repeat || press.current) return;
      press.current = { id: "space", y: 0, locked: false };
      if (!locked) start();
    },
    onKeyUp(event: KeyboardEvent<HTMLButtonElement>) {
      if (event.key !== " " || press.current?.id !== "space") return;
      event.preventDefault();
      press.current = null;
      finish(true);
    },
    onBlur() {
      if (press.current?.id !== "space") return;
      press.current = null;
      finish(false);
    },
  };
}
