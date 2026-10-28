// Computes film-burn's noise fields (noise.ts fbm) off the main thread: ~150 ms of maths per clip that would
// otherwise stall a frame.
import { fbm } from './noise';

interface Req {
  id: number;
  h: number;
  w: number;
  seed: number;
  scales: number[];
}

self.onmessage = (ev: MessageEvent<Req>) => {
  const { id, h, w, seed, scales } = ev.data;
  const data = fbm(h, w, seed, scales);
  (self as unknown as Worker).postMessage({ id, data }, [data.buffer]);
};
