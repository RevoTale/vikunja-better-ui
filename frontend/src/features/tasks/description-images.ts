import { createContext } from "react";
import type { VoiceRecording } from "@/features/task-discussion/voice-capture";
import { type VoiceMetadata, voiceLink } from "@/features/task-discussion/voice-html";

export type DraftImage = {
  file: File;
  source?: string;
  recording?: VoiceRecording;
  voice?: VoiceMetadata;
};
export const DraftImagesContext = createContext<Map<string, DraftImage> | null>(null);

// Markers travel only between the local editor and the form. Resolve them
// before either mutation so Vikunja never stores a browser-only reference.
export function descriptionImages(html: string, files: Map<string, DraftImage>) {
  const template = document.createElement("template");
  template.innerHTML = html;
  const entries = Array.from(template.content.querySelectorAll("span[data-type]")).flatMap(
    (node) => {
      const entry = files.get(node.getAttribute("data-type") ?? "");
      return entry ? [entry] : [];
    },
  );
  function render() {
    const copy = template.content.cloneNode(true) as DocumentFragment;
    for (const node of copy.querySelectorAll("span[data-type]")) {
      const entry = files.get(node.getAttribute("data-type") ?? "");
      if (!entry) continue;
      if (!entry.source) {
        node.remove();
        continue;
      }
      if (entry.voice) {
        node.replaceWith(voiceLink(entry.source, entry.voice));
        continue;
      }
      const image = document.createElement("img");
      image.setAttribute("src", "#");
      image.setAttribute("data-src", entry.source);
      image.alt = node.textContent ?? "";
      node.replaceWith(image);
    }
    const result = document.createElement("div");
    result.append(copy);
    return result.innerHTML;
  }
  return { entries, render };
}
