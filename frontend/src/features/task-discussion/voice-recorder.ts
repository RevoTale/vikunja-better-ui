import { checkpointVoice } from "./voice-draft-storage";
import worklet from "./voice-pcm.worklet.js?url&no-inline";
import { voiceLimit, voiceWAV } from "./voice-wav";

const voiceSampleRate = 16_000;

export function stopTracks(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}

export async function openVoiceRecorder(
  scope: string,
  signal: AbortSignal,
  onStorageError: () => void,
  onInterrupted: () => void,
) {
  const microphone = await navigator.mediaDevices.getUserMedia({ audio: true });
  let context: AudioContext | undefined;
  try {
    signal.throwIfAborted();
    // WebKit can resume Web Audio once this document is capturing.
    context = new AudioContext();
    await startAudio(context, signal);
    signal.throwIfAborted();
    return connectRecorder(
      context,
      microphone,
      scope,
      crypto.randomUUID(),
      onStorageError,
      onInterrupted,
    );
  } catch (error) {
    stopTracks(microphone);
    void context?.close().catch(() => undefined);
    if (signal.aborted) throw error;
    throw new Error("Audio initialization failed.", { cause: error });
  }
}

async function startAudio(context: AudioContext, signal: AbortSignal) {
  let interrupt: () => void;
  const interrupted = new Promise<never>((_, reject) => {
    interrupt = () => reject(new Error("Audio initialization interrupted."));
  });
  const abort = () => interrupt();
  const timeout = window.setTimeout(abort, 10_000);
  signal.addEventListener("abort", abort, { once: true });
  try {
    await Promise.race([
      Promise.all([context.resume(), context.audioWorklet.addModule(worklet)]),
      interrupted,
    ]);
  } finally {
    signal.removeEventListener("abort", abort);
    window.clearTimeout(timeout);
  }
}

function connectRecorder(
  context: AudioContext,
  microphone: MediaStream,
  scope: string,
  id: string,
  onStorageError: () => void,
  onInterrupted: () => void,
) {
  const rate = Math.min(voiceSampleRate, context.sampleRate);
  const workletNode = new AudioWorkletNode(context, "voice-pcm", {
    channelCount: 1,
    processorOptions: { rate },
  });
  const chunks: ArrayBuffer[] = [];
  let stream = microphone;
  let input = context.createMediaStreamSource(stream);
  let used = 0;
  let stopped = false;
  let paused = false;
  let flushed: (() => void) | undefined;
  let writing = Promise.resolve();
  input.connect(workletNode);
  workletNode.connect(context.destination);
  watchMicrophone(stream);

  function watchMicrophone(current: MediaStream) {
    for (const track of current.getAudioTracks()) {
      track.addEventListener("ended", () => void reconnect(), { once: true });
    }
  }

  async function reconnect() {
    if (stopped) return;
    input.disconnect();
    try {
      const replacement = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (stopped) {
        stopTracks(replacement);
        return;
      }
      stopTracks(stream);
      stream = replacement;
      input = context.createMediaStreamSource(stream);
      input.connect(workletNode);
      watchMicrophone(stream);
    } catch {
      if (!stopped) onInterrupted();
    }
  }

  workletNode.port.onmessage = (event: MessageEvent<unknown>) => {
    if (event.data === null) flushed?.();
    if (!(event.data instanceof ArrayBuffer)) return;
    const pcm = event.data;
    if (voiceLimit(used + pcm.byteLength)) {
      if (!stopped) onInterrupted();
      return;
    }
    used += pcm.byteLength;
    chunks.push(pcm);
    const chunk = { scope, id, sequence: chunks.length, sampleRate: rate, pcm };
    writing = writing.then(() => checkpointVoice(chunk)).then(() => undefined, onStorageError);
  };

  async function stop() {
    if (stopped) return null;
    stopped = true;
    stopTracks(stream);
    if (paused) void context.resume().catch(() => undefined);
    await new Promise<void>((resolve) => {
      const timeout = window.setTimeout(resolve, 800);
      flushed = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      workletNode.port.postMessage("flush");
    });
    input.disconnect();
    await context.close();
    await writing;
    return voiceWAV(id, rate, chunks);
  }

  async function pause(value: boolean) {
    if (stopped) return;
    paused = value;
    if (value) await context.suspend();
    else await context.resume();
  }

  return { id, stop, pause };
}
