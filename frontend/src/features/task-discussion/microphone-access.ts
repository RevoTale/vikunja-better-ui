import { useEffect, useRef, useState } from "react";
import { stopTracks } from "./voice-recorder";

export function recordingUnavailable() {
  if (!window.isSecureContext)
    return "Open Better Vikunja over trusted HTTPS to use the microphone.";
  if (!navigator.mediaDevices?.getUserMedia)
    return "This browser does not provide microphone access.";
  if (typeof AudioContext !== "function" || typeof AudioWorkletNode !== "function")
    return "This browser does not support the audio recorder.";
  return "";
}

export function microphoneFailure(error: unknown) {
  switch (error instanceof DOMException ? error.name : "") {
    case "NotAllowedError":
    case "SecurityError":
      return "Microphone access was blocked. Check microphone permissions, then try again. If no prompt appears, fully close and reopen the app.";
    case "NotFoundError":
      return "No microphone was found. Connect one and try again.";
    case "NotReadableError":
    case "AbortError":
      return "The microphone is unavailable. Close other apps using it and try again.";
    default:
      return "The audio recorder could not start. Try again or reopen the app.";
  }
}

// Remember only successful interaction in this document. A new stream still needs
// browser permission on every hold, including after returning from the background.
let enabledByTap = false;

export function useMicrophoneAccess(feedback: (message: string) => void) {
  const [required, setRequired] = useState(
    () =>
      !enabledByTap &&
      (navigator.maxTouchPoints > 0 ||
        matchMedia("(pointer: coarse), (display-mode: standalone)").matches),
  );
  const pending = useRef<symbol | null>(null);
  const [requesting, setRequesting] = useState(false);

  useEffect(
    () => () => {
      pending.current = null;
    },
    [],
  );

  function cancel() {
    pending.current = null;
    setRequesting(false);
    feedback("Microphone request cancelled.");
  }

  function failed(error: unknown) {
    enabledByTap = false;
    setRequired(true);
    feedback(microphoneFailure(error));
  }

  async function enable() {
    if (pending.current) return;
    const request = Symbol();
    pending.current = request;
    setRequesting(true);
    feedback("Waiting for microphone access…");
    try {
      // Call from the completed tap. Never keep a live track or create a
      // recording while a system permission sheet owns the user's gesture.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stopTracks(stream);
      if (pending.current !== request) return;
      enabledByTap = true;
      setRequired(false);
      feedback("Microphone ready. Hold to record.");
    } catch (error) {
      if (pending.current === request) failed(error);
    } finally {
      if (pending.current === request) {
        pending.current = null;
        setRequesting(false);
      }
    }
  }

  return { required, requesting, enable, cancel, failed };
}
