const maxRecordingBytes = 20 * 1024 * 1024 - 44;

export function voiceLimit(bytes: number) {
  return bytes >= maxRecordingBytes;
}

export function voiceWAV(id: string, sampleRate: number, chunks: readonly ArrayBuffer[]) {
  const size = chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0);
  if (!size || size > maxRecordingBytes) return null;
  const header = new ArrayBuffer(44);
  const view = new DataView(header);
  view.setUint32(0, 0x52494646);
  view.setUint32(4, size + 36, true);
  view.setUint32(8, 0x57415645);
  view.setUint32(12, 0x666d7420);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  view.setUint32(36, 0x64617461);
  view.setUint32(40, size, true);
  return new File([header, ...chunks], `voice-${id}.wav`, { type: "audio/wav" });
}
