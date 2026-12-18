// Voice waveform: server peaks when available, else decode the media with WebAudio and reduce to peaks
// in a worker. Cached per URL for the session.
import { api } from '../api';

export interface Peaks {
  /** buckets per second */
  rate: number;
  peaks: Float32Array;
}

const cache = new Map<string, Promise<Peaks | null>>();
/** decoding a whole file in memory: skip very large media (server peaks needed for those) */
const MAX_DECODE_BYTES = 400 * 1024 * 1024;

async function decode(url: string): Promise<Peaks | null> {
  try {
    const head = await fetch(url, { method: 'HEAD' });
    const len = Number(head.headers.get('content-length') ?? 0);
    if (!head.ok || (len && len > MAX_DECODE_BYTES)) return null;
  } catch {
    /* some servers reject HEAD; try anyway */
  }
  const res = await fetch(url);
  if (!res.ok) return null;
  const buf = await res.arrayBuffer();
  const Ctx: typeof AudioContext =
    window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const audio = await ctx.decodeAudioData(buf);
    const channels = Array.from({ length: Math.min(2, audio.numberOfChannels) }, (_, i) => audio.getChannelData(i).slice());
    const worker = new Worker(new URL('./peaks.worker.ts', import.meta.url), { type: 'module' });
    return await new Promise<Peaks>((resolve, reject) => {
      worker.onmessage = (e: MessageEvent<{ peaks: Float32Array; rate: number }>) => {
        resolve({ peaks: e.data.peaks, rate: e.data.rate });
        worker.terminate();
      };
      worker.onerror = (e) => {
        reject(e);
        worker.terminate();
      };
      worker.postMessage({ channels, sampleRate: audio.sampleRate, rate: 200 }, channels.map((c) => c.buffer));
    });
  } finally {
    void ctx.close();
  }
}

export function loadPeaks(projectId: string, mediaUrl: string | null): Promise<Peaks | null> {
  const key = `${projectId}|${mediaUrl ?? ''}`;
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      const server = await api().waveform(projectId);
      if (server) return { rate: server.rate, peaks: Float32Array.from(server.peaks) };
      if (!mediaUrl) return null;
      return decode(mediaUrl);
    })().catch(() => null);
    cache.set(key, p);
  }
  return p;
}
