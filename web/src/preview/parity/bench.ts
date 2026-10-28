// Playback benchmark shared by the parity page and the all-effects check: play the cut from a to b with the
// compositor drawing every presented frame at player size, timing each drawFrame (CPU) and, with sync, the frame
// until the GPU finished it (a 1-pixel readback after the draw - only here, never in the player).
import type { Preview, PreviewStats } from '../api';

export interface BenchResult {
  range: [number, number];
  seconds: number;
  drawn: number;
  presented: number;
  fps: number;
  expected: number;
  msMedian: number;
  msP95: number;
  /** CPU + GPU per frame (sync only) */
  syncMedian?: number;
  syncP95?: number;
  /** render size the compositor ended at (it lowers it by itself when frames are slow) */
  size: [number, number];
  renderW: number;
}

const pct = (a: number[], q: number) => (a.length ? a[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);

export async function runBench(pv: Preview, canvas: HTMLCanvasElement, [a, b]: number[], cutUrl: string, fps: number, o: { cssW?: number; dpr?: number; sync?: boolean } = {}): Promise<BenchResult> {
  const v = document.createElement('video');
  v.muted = true;
  v.playsInline = true;
  v.crossOrigin = 'anonymous';
  v.src = cutUrl;
  document.body.appendChild(v);
  v.style.cssText = 'position:fixed;left:-2000px;width:4px;height:4px';
  await new Promise((r) => (v.onloadeddata = r));
  const cssW = o.cssW ?? 405;
  const dpr = o.dpr ?? 1;
  // warm-up on the compositor's own video: load fonts / matte / helper videos of the range
  for (let t = a; t < b; t += 0.5) await pv.capture(t, { timeoutMs: 6000 });
  canvas.style.cssText = `position:static;width:${cssW}px;height:auto`;
  pv.setInputs({ baseVideo: v });
  pv.resize(cssW, Math.round((cssW * 16) / 9), dpr);
  v.currentTime = a;
  await new Promise((r) => (v.onseeked = r));
  let renderW = 0;
  const off = pv.on('stats', (s: PreviewStats) => (renderW = s.w));
  pv.setInputs({ playing: true, rate: 1 });
  const gl = o.sync ? canvas.getContext('webgl2') : null;
  const px = new Uint8Array(4);
  const ms: number[] = [];
  const sync: number[] = [];
  let drawn = 0;
  let presented0 = -1;
  let presented = 0;
  let resolve!: () => void;
  const done = new Promise<void>((r) => (resolve = r));
  const t0 = performance.now();
  const cb = (_now: number, md: VideoFrameCallbackMetadata) => {
    if (presented0 < 0) presented0 = md.presentedFrames;
    presented = md.presentedFrames - presented0;
    const s = performance.now();
    pv.drawFrame(md.mediaTime);
    ms.push(performance.now() - s);
    if (gl) {
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      sync.push(performance.now() - s);
    }
    drawn++;
    if (md.mediaTime >= b || v.ended) {
      resolve();
      return;
    }
    v.requestVideoFrameCallback(cb);
  };
  v.requestVideoFrameCallback(cb);
  await v.play();
  await done;
  v.pause();
  const secs = (performance.now() - t0) / 1000;
  off();
  pv.setInputs({ playing: false, baseVideo: null });
  v.removeAttribute('src');
  v.load();
  v.remove();
  ms.sort((x, y) => x - y);
  sync.sort((x, y) => x - y);
  return {
    range: [a, b],
    seconds: secs,
    drawn,
    presented,
    fps: drawn / secs,
    expected: fps,
    msMedian: pct(ms, 0.5),
    msP95: pct(ms, 0.95),
    ...(gl ? { syncMedian: pct(sync, 0.5), syncP95: pct(sync, 0.95) } : {}),
    size: [canvas.width, canvas.height],
    renderW,
  };
}
