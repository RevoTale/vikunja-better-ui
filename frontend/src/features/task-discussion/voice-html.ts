export type VoiceMetadata = { provider: string; recording?: string; transcript?: string };

export function voiceAttributes(element: HTMLElement, voice: VoiceMetadata | undefined) {
  if (!voice) return;
  element.setAttribute("data-voice-provider", voice.provider);
  if (voice.recording) element.setAttribute("data-voice-recording", voice.recording);
  if (voice.transcript !== undefined)
    element.setAttribute("data-voice-transcript", voice.transcript);
}

export function voiceFromElement(element: HTMLElement): VoiceMetadata | undefined {
  const provider = element.getAttribute("data-voice-provider");
  if (provider === null || provider.length > 40) return undefined;
  const transcript = element.getAttribute("data-voice-transcript");
  const recording = element.getAttribute("data-voice-recording");
  return {
    provider,
    ...(recording && { recording }),
    ...(transcript === null ? {} : { transcript }),
  };
}

export function voiceLink(source: string, voice: VoiceMetadata) {
  const link = document.createElement("a");
  link.setAttribute("href", source);
  link.setAttribute("data-media-kind", "audio");
  link.textContent = "Voice message";
  voiceAttributes(link, voice);
  return link;
}

export function finishVoiceHTML(html: string, source: string, transcript: string) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const link = [...template.content.querySelectorAll("a[data-voice-provider]")].find(
    (element) => element.getAttribute("href") === source,
  );
  if (!link || link.hasAttribute("data-voice-transcript")) return null;
  link.setAttribute("data-voice-transcript", transcript);
  return template.innerHTML;
}
