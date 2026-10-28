// Computes waveform peaks (max |sample| per bucket) off the main thread.
interface Req {
  channels: Float32Array[];
  sampleRate: number;
  rate: number;
}

self.onmessage = (ev: MessageEvent<Req>) => {
  const { channels, sampleRate, rate } = ev.data;
  const n = channels[0]?.length ?? 0;
  const per = Math.max(1, Math.floor(sampleRate / rate));
  const buckets = Math.ceil(n / per);
  const peaks = new Float32Array(buckets);
  let globalMax = 1e-6;
  for (let b = 0; b < buckets; b++) {
    const a = b * per;
    const e = Math.min(n, a + per);
    let m = 0;
    for (const ch of channels) {
      for (let i = a; i < e; i += 2) {
        const v = ch[i] < 0 ? -ch[i] : ch[i];
        if (v > m) m = v;
      }
    }
    peaks[b] = m;
    if (m > globalMax) globalMax = m;
  }
  // normalise with a soft curve so quiet speech is still visible
  for (let b = 0; b < buckets; b++) peaks[b] = Math.sqrt(peaks[b] / globalMax);
  (self as unknown as Worker).postMessage({ peaks, rate: sampleRate / per }, [peaks.buffer]);
};
