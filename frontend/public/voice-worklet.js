// The browser resamples the selected MediaStream into this 16 kHz context.
// Downmix once and post 200 ms signed PCM frames. No microphone playback.
class ShieldCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.chunk = new Int16Array(3200);
    this.at = 0;
  }
  process(inputs) {
    const channels = inputs[0];
    if (!channels.length) return true;
    for (let i = 0; i < channels[0].length; i++) {
      let v = 0;
      for (const channel of channels) v += channel[i] / channels.length;
      this.chunk[this.at++] = Math.max(
        -32768,
        Math.min(32767, Math.round(v * 32768)),
      );
      if (this.at === 3200) {
        this.port.postMessage(this.chunk.buffer, [this.chunk.buffer]);
        this.chunk = new Int16Array(3200);
        this.at = 0;
      }
    }
    return true;
  }
}
registerProcessor("shield-capture", ShieldCapture);
