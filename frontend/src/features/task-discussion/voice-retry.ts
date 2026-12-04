import { CombinedGraphQLErrors } from "@apollo/client/errors";
import { mediaReference } from "./media-reference";

export type VoiceRetry = {
  text: string | null;
  message: string | null;
  retryable: boolean;
  retryAfterSeconds: number;
};

type RetryState = {
  attempts: number;
  next: number;
  stopped?: boolean;
  text?: string;
  completed?: boolean;
};

const retryDelays = [10_000, 30_000, 90_000];
const active = new Set<string>();
const permitted = new Set<string>();

export function voiceKey(userId: string, source: string) {
  const ref = mediaReference(source);
  return ref ? `vbu:voice:${userId}:${ref.taskId}:${ref.attachmentId}` : "";
}

export function voiceJobKey(userId: string, recording: string | undefined) {
  return recording && /^voice-[\da-f-]{36}\.wav$/.test(recording)
    ? `vbu:voice-job:${userId}:${recording}`
    : "";
}

export function permitVoice(userId: string, source: string, provider: string) {
  const key = voiceKey(userId, source);
  if (!key || !provider) return;
  permitted.add(`${key}:${provider}`);
  try {
    localStorage.setItem(`${key}:provider`, provider);
  } catch {
    // Keep authorization for this page when persistent storage is denied.
  }
}

export function voicePermitted(key: string, provider: string) {
  if (permitted.has(`${key}:${provider}`)) return true;
  try {
    return localStorage.getItem(`${key}:provider`) === provider;
  } catch {
    return false;
  }
}

export function voiceRetryDelay(attempt: number, retryAfterSeconds: number, jitter: number) {
  const interval = retryDelays[attempt - 1];
  return interval === undefined ? null : Math.max(interval, retryAfterSeconds * 1000) + jitter;
}

type VoiceAttempt = {
  key: string;
  restart: boolean;
  keepResult?: boolean;
  signal: AbortSignal;
  request: () => Promise<VoiceRetry>;
  save: (text: string) => Promise<void>;
  feedback: (message: string, stopped: boolean) => void;
};

export async function attemptVoice(work: VoiceAttempt) {
  if (!navigator.locks) {
    await runWithPageLock(work);
    return;
  }
  try {
    await navigator.locks.request(work.key, { signal: work.signal }, () => runAttempts(work));
  } catch {
    if (!work.signal.aborted) work.feedback("Transcript is pending. Retry when ready.", true);
  }
}

async function runWithPageLock(work: VoiceAttempt) {
  while (active.has(work.key) && !work.signal.aborted) await wait(work.signal, 250);
  if (work.signal.aborted) return;
  active.add(work.key);
  try {
    await runAttempts(work);
  } finally {
    active.delete(work.key);
  }
}

async function runAttempts(work: VoiceAttempt) {
  const existing = readState(work.key);
  const state = work.restart && existing.text === undefined ? { attempts: 0, next: 0 } : existing;
  while (!work.signal.aborted && !state.completed) {
    if (state.text !== undefined) {
      return saveTranscript(work, state.text);
    }
    if (state.stopped)
      return work.feedback("Transcript unavailable. You can retry without recording again.", true);
    if (mustWait(state.next)) {
      work.feedback("Transcript will retry when ready.", false);
      await wait(work.signal, Math.min(Math.max(state.next - Date.now(), 1000), 60_000));
      continue;
    }
    work.feedback("Transcribing voice message…", false);
    const result = await requestTranscript(work);
    if (work.signal.aborted) return;
    state.attempts++;
    if (result.text !== null) state.text = result.text;
    else recordFailure(state, result);
    writeState(work.key, state);
  }
}

function mustWait(next: number) {
  return !navigator.onLine || Date.now() < next;
}

function recordFailure(state: RetryState, result: VoiceRetry) {
  const delay = voiceRetryDelay(
    state.attempts,
    result.retryAfterSeconds,
    Math.floor(Math.random() * 1500),
  );
  if (!result.retryable || delay === null) state.stopped = true;
  else state.next = Date.now() + delay;
}

async function requestTranscript(work: VoiceAttempt): Promise<VoiceRetry> {
  try {
    return await work.request();
  } catch (error) {
    return {
      text: null,
      message: null,
      retryable:
        !CombinedGraphQLErrors.is(error) ||
        error.errors.some((failure) => failure.extensions?.["code"] === "UPSTREAM_UNAVAILABLE"),
      retryAfterSeconds: 0,
    };
  }
}

async function saveTranscript(work: VoiceAttempt, text: string) {
  try {
    await work.save(text);
    if (!work.signal.aborted) work.feedback("Transcript saved.", false);
    if (!work.keepResult) writeState(work.key, { attempts: 0, next: 0, completed: true });
  } catch {
    if (!work.signal.aborted) work.feedback("Transcript is ready. Retry saving it.", true);
  }
}

function readState(key: string): RetryState {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (
      stored &&
      typeof stored === "object" &&
      "attempts" in stored &&
      "next" in stored &&
      typeof stored.attempts === "number" &&
      typeof stored.next === "number"
    )
      return stored as RetryState;
  } catch {
    // The original audio remains available if the browser denies local storage.
  }
  return { attempts: 0, next: 0 };
}

function writeState(key: string, state: RetryState) {
  try {
    localStorage.setItem(key, JSON.stringify(state));
  } catch {
    // A retry can still complete in the currently open page.
  }
}

function wait(signal: AbortSignal, delay: number) {
  if (signal.aborted) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const ready = () => {
      window.clearTimeout(timer);
      signal.removeEventListener("abort", ready);
      resolve();
    };
    const timer = window.setTimeout(ready, delay);
    signal.addEventListener("abort", ready, { once: true });
  });
}
