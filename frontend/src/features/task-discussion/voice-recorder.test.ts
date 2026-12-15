import { afterEach, describe, expect, it, vi } from "vitest";
import { microphoneFailure, recordingUnavailable } from "./microphone-access";
import { openVoiceRecorder } from "./voice-recorder";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function audioFixture() {
  const stop = vi.fn();
  const close = vi.fn(async () => undefined);
  const getUserMedia = vi.fn(async () => ({ getTracks: () => [{ stop }] }));
  const resume = vi.fn(() => new Promise<void>(() => undefined));
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal(
    "AudioContext",
    class {
      close = close;
      resume = resume;
      audioWorklet = { addModule: vi.fn(async () => undefined) };
    },
  );
  const controller = new AbortController();
  const open = () => openVoiceRecorder("draft", controller.signal, vi.fn(), vi.fn());
  return { controller, open, getUserMedia, stop, close, resume };
}

describe("microphone startup", () => {
  it("distinguishes transport, device, permission and recorder failures", () => {
    vi.stubGlobal("window", { isSecureContext: false });
    expect(recordingUnavailable()).toMatch(/HTTPS/);
    vi.stubGlobal("window", { isSecureContext: true });
    vi.stubGlobal("navigator", {});
    expect(recordingUnavailable()).toMatch(/browser does not provide microphone/);
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: vi.fn() } });
    expect(recordingUnavailable()).toMatch(/audio recorder/);
    expect(microphoneFailure(new DOMException("", "NotAllowedError"))).toMatch(/blocked/);
    expect(microphoneFailure(new DOMException("", "NotFoundError"))).toMatch(/No microphone/);
    expect(microphoneFailure(new DOMException("", "NotReadableError"))).toMatch(/other apps/);
  });

  it("stops a stream granted after release before creating Web Audio", async () => {
    const { controller, open, stop, resume } = audioFixture();
    const pending = open();
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(stop).toHaveBeenCalledOnce();
    expect(resume).not.toHaveBeenCalled();
  });

  it("closes the live track if Web Audio hangs and the user releases", async () => {
    const { controller, open, stop, close, resume } = audioFixture();
    const pending = open();
    await vi.waitFor(() => expect(resume).toHaveBeenCalledOnce());
    controller.abort();
    await expect(pending).rejects.toThrow();
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it("bounds audio startup after permission without timing out the native prompt", async () => {
    vi.useFakeTimers();
    const { open, stop, close } = audioFixture();
    const finished = expect(open()).rejects.toThrow("Audio initialization failed.");
    await vi.advanceTimersByTimeAsync(10001);
    await finished;
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });

  it("keeps getUserMedia refusal separate from worklet failure", async () => {
    const { open, getUserMedia, resume, stop, close } = audioFixture();
    const refusal = new DOMException("", "NotAllowedError");
    getUserMedia.mockRejectedValueOnce(refusal);
    await expect(open()).rejects.toBe(refusal);
    expect(resume).not.toHaveBeenCalled();
    resume.mockRejectedValueOnce(refusal);
    await expect(open()).rejects.toThrow("Audio initialization failed.");
    expect(stop).toHaveBeenCalledOnce();
    expect(close).toHaveBeenCalledOnce();
  });
});
