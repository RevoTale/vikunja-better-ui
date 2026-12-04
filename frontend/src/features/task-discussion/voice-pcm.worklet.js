class VoicePCM extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.buffer = new Int16Array(4096);
    this.length = 0;
    this.rate = processorOptions.rate;
    this.phase = 0;
    this.sum = 0;
    this.count = 0;
    this.port.onmessage = () => {
      if (this.count) this.writeSample();
      this.flush();
      this.port.postMessage(null);
    };
  }

  flush() {
    if (!this.length) return;
    const samples = this.buffer.slice(0, this.length);
    this.port.postMessage(samples.buffer, [samples.buffer]);
    this.length = 0;
  }

  writeSample() {
    const sample = (this.sum / this.count) * 32768;
    this.buffer[this.length++] = Math.max(-32768, Math.min(32767, sample));
    this.sum = 0;
    this.count = 0;
    if (this.length === this.buffer.length) this.flush();
  }

  process(inputs) {
    for (const sample of inputs[0]?.[0] ?? []) {
      this.sum += sample;
      this.count++;
      this.phase += this.rate;
      if (this.phase < sampleRate) continue;
      this.phase -= sampleRate;
      this.writeSample();
    }
    return true;
  }
}
registerProcessor("voice-pcm", VoicePCM);
