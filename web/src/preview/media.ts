// Media the compositor needs besides the base video:
//   Meta        /api/projects/:id/preview/meta: render size, face track, shots, base-grade LUTs, matte chunks
//   MatteStore  /api/projects/:id/preview/matte/<chunk>: 90-frame grayscale atlases (LRU, prefetched ahead)
//   VideoPool   extra muted <video> elements for live clip cards / B-roll / transition sides (capped, LRU)

export interface Meta {
  W: number;
  H: number;
  fps: number;
  n: number;
  src: [number, number];
  face: Float32Array;
  hasFace: Uint8Array;
  cuts: number[];
  shot: Int32Array;
  matte: { chunk: number; chunks: number[]; shape: [number, number] | null; cols: number };
  grade: { look: string; sat: number; shots: number; luts: Uint8Array } | null;
}

export async function loadMeta(base: string, id: string, look: string, signal?: AbortSignal): Promise<Meta> {
  const r = await fetch(`${base}/api/projects/${encodeURIComponent(id)}/preview/meta?look=${encodeURIComponent(look)}`, { signal });
  if (!r.ok) throw new Error(`preview meta: ${r.status}`);
  const d = (await r.json()) as {
    W: number; H: number; fps: number; n: number; src: [number, number]; face: number[]; has_face: number[]; cuts: number[];
    matte: { chunk: number; chunks: number[]; shape: [number, number] | null; cols: number };
    grade: { look: string; sat: number; shots: number; luts: string } | null;
  };
  const shot = new Int32Array(d.n);
  let s = 0;
  let k = 0;
  for (let i = 0; i < d.n; i++) {
    while (k < d.cuts.length && d.cuts[k] <= i) {
      s++;
      k++;
    }
    shot[i] = s;
  }
  let grade: Meta['grade'] = null;
  if (d.grade) {
    const bin = atob(d.grade.luts);
    const luts = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) luts[i] = bin.charCodeAt(i);
    grade = { look: d.grade.look, sat: d.grade.sat, shots: d.grade.shots, luts };
  }
  return {
    W: d.W, H: d.H, fps: d.fps, n: d.n, src: d.src, face: Float32Array.from(d.face), hasFace: Uint8Array.from(d.has_face),
    cuts: d.cuts, shot, matte: d.matte, grade,
  };
}

/** face of frame i in engine pixels (render.py Scene.ctx): fx, fy, fw (fw >= 5% of W) */
export function faceAt(m: Meta, i: number): [number, number, number] {
  const k = Math.max(0, Math.min(m.n - 1, i)) * 3;
  return [m.face[k] * m.W, m.face[k + 1] * m.H, Math.max(m.face[k + 2] * m.W, m.W * 0.05)];
}

export function shotAt(m: Meta, i: number): number {
  return m.shot[Math.max(0, Math.min(m.n - 1, i))] ?? 0;
}

// ---------- person matte ----------
export interface MatteChunk {
  a: number;
  bmp: ImageBitmap;
  frames: number;
  w: number;
  h: number;
  /** lazily read pixels (CPU occupancy tests, e.g. refs picking the emptiest zone) */
  pixels?: Uint8ClampedArray;
}

export class MatteStore {
  private chunks = new Map<number, MatteChunk>();
  private pending = new Map<number, Promise<void>>();
  private failed = new Set<number>();
  width = 288;
  constructor(private base: string, private id: string, private meta: Meta, private onLoad: () => void) {}

  private chunkOf(i: number) {
    return Math.floor(i / this.meta.matte.chunk) * this.meta.matte.chunk;
  }

  has(i: number): boolean {
    return this.meta.matte.chunks.includes(this.chunkOf(i));
  }

  /** chunk holding frame i, loading it (and the next one) when missing; null until loaded */
  get(i: number): { chunk: MatteChunk; k: number } | null {
    const a = this.chunkOf(i);
    this.request(a);
    this.request(a + this.meta.matte.chunk);
    const c = this.chunks.get(a);
    if (!c) return null;
    // LRU: most recent last
    this.chunks.delete(a);
    this.chunks.set(a, c);
    const k = i - a;
    return k < c.frames ? { chunk: c, k } : null;
  }

  request(a: number) {
    if (!this.meta.matte.chunks.includes(a) || this.chunks.has(a) || this.pending.has(a) || this.failed.has(a)) return;
    const p = (async () => {
      try {
        const r = await fetch(`${this.base}/api/projects/${encodeURIComponent(this.id)}/preview/matte/${a}?w=${this.width}`);
        if (!r.ok) throw new Error(String(r.status));
        const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const shape = this.meta.matte.shape ?? [512, 288];
        const w = this.width;
        const h = Math.round((w * shape[0]) / shape[1]);
        const cols = this.meta.matte.cols || 10;
        const frames = Math.min(this.meta.matte.chunk, cols * Math.round(bmp.height / h));
        this.chunks.set(a, { a, bmp, frames, w, h });
        while (this.chunks.size > 4) {
          const [k, old] = this.chunks.entries().next().value as [number, MatteChunk];
          old.bmp.close();
          this.chunks.delete(k);
          this.dropped.push(k);
        }
        this.onLoad();
      } catch {
        this.failed.add(a);
      } finally {
        this.pending.delete(a);
      }
    })();
    this.pending.set(a, p);
  }

  /** chunk starts evicted since the last call (their GL textures can be freed) */
  dropped: number[] = [];

  /** mean of the matte over an engine-pixel box at frame i (refs zone choice); null when not loaded */
  mean(i: number, box: [number, number, number, number], W: number, H: number): number | null {
    const g = this.get(i);
    if (!g) return null;
    const c = g.chunk;
    if (!c.pixels) {
      const cv = new OffscreenCanvas(c.bmp.width, c.bmp.height);
      const x = cv.getContext('2d', { willReadFrequently: true })!;
      x.drawImage(c.bmp, 0, 0);
      c.pixels = x.getImageData(0, 0, c.bmp.width, c.bmp.height).data;
    }
    const cols = this.meta.matte.cols || 10;
    const ox = (g.k % cols) * c.w;
    const oy = Math.floor(g.k / cols) * c.h;
    const x0 = Math.max(0, Math.floor((box[0] / W) * c.w));
    const x1 = Math.min(c.w, Math.ceil((box[2] / W) * c.w));
    const y0 = Math.max(0, Math.floor((box[1] / H) * c.h));
    const y1 = Math.min(c.h, Math.ceil((box[3] / H) * c.h));
    if (x1 <= x0 || y1 <= y0) return 0;
    let s = 0;
    const stride = c.bmp.width * 4;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += c.pixels[(oy + y) * stride + (ox + x) * 4];
    return s / 255 / ((x1 - x0) * (y1 - y0));
  }

  dispose() {
    for (const c of this.chunks.values()) c.bmp.close();
    this.chunks.clear();
  }
}

// ---------- extra videos ----------
let host: HTMLDivElement | null = null;
function hostEl(): HTMLDivElement {
  if (!host) {
    host = document.createElement('div');
    host.setAttribute('aria-hidden', 'true');
    host.style.cssText = 'position:fixed;left:-10px;top:-10px;width:4px;height:4px;overflow:hidden;opacity:0;pointer-events:none;z-index:-1';
    document.body.appendChild(host);
  }
  return host;
}

export interface Slot {
  key: string;
  url: string;
  v: HTMLVideoElement;
  used: number;
  /** media time the element was last asked for */
  want: number;
  ready: boolean;
  error: boolean;
  /** the frame the texture holds (media time), -1 none */
  texTime: number;
  tex: WebGLTexture | null;
}

/** Muted helper videos keyed by purpose ("clip:<id>:<j>"), at most `cap` alive (least recently used goes). */
export class VideoPool {
  private slots = new Map<string, Slot>();
  constructor(private cap: number, private onFrame: () => void, private freeTex: (t: WebGLTexture | null) => void) {}

  get(key: string, url: string): Slot {
    let s = this.slots.get(key);
    if (s && s.url !== url) {
      this.drop(key);
      s = undefined;
    }
    if (!s) {
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.crossOrigin = 'anonymous';
      v.disablePictureInPicture = true;
      v.src = url;
      hostEl().appendChild(v);
      const slot: Slot = { key, url, v, used: performance.now(), want: -1, ready: false, error: false, texTime: -1, tex: null };
      v.addEventListener('seeked', () => {
        slot.ready = true;
        this.onFrame();
      });
      v.addEventListener('loadeddata', () => this.onFrame());
      v.addEventListener('error', () => {
        slot.error = true;
        this.onFrame();
      });
      s = slot;
      this.slots.set(key, s);
      while (this.slots.size > this.cap) {
        let oldest: Slot | null = null;
        for (const x of this.slots.values()) if (x !== s && (!oldest || x.used < oldest.used)) oldest = x;
        if (!oldest) break;
        this.drop(oldest.key);
      }
    }
    s.used = performance.now();
    return s;
  }

  /**
   * Put the element on media time `t` (seconds). Paused: an exact seek (ready once 'seeked' fired). Playing:
   * play along at `rate`, nudging the rate for small drift and jumping for large drift.
   * Returns true when the element shows (about) that frame.
   */
  sync(s: Slot, t: number, playing: boolean, rate = 1, fps = 30): boolean {
    const v = s.v;
    if (s.error) return false;
    const dur = Number.isFinite(v.duration) ? v.duration : Infinity;
    const target = Math.max(0, Math.min(t, dur - 0.5 / fps));
    if (v.readyState < 1) {
      s.want = target;
      return false;
    }
    if (playing && rate > 0) {
      if (v.paused) {
        v.currentTime = target;
        v.playbackRate = rate;
        v.play().catch(() => {});
      }
      const d = v.currentTime - target;
      if (Math.abs(d) > 0.3) v.currentTime = target;
      const want = Math.abs(d) > 0.02 ? rate * (d > 0 ? 0.9 : 1.1) : rate;
      if (Math.abs(v.playbackRate - want) > 1e-3) v.playbackRate = want;
      s.want = target;
      return v.readyState >= 2;
    }
    if (!v.paused) v.pause();
    // the engine reads frame round(t * fps) (Python round: halves go to the even frame)
    const x = target * fps;
    let fi = Math.round(x);
    if (Math.abs(x % 1) === 0.5 && fi % 2 !== 0) fi -= 1;
    const frameT = (fi + 0.25) / fps;
    if (Math.abs(s.want - frameT) > 1e-4 || (Math.abs(v.currentTime - frameT) > 0.5 / fps && !v.seeking)) {
      s.want = frameT;
      s.ready = false;
      if (Math.abs(v.currentTime - frameT) > 1e-4) v.currentTime = frameT;
      else s.ready = true;
    }
    return s.ready && !v.seeking && v.readyState >= 2;
  }

  /** pause every element that was not used since `since` (clips that left the frame) */
  idle(since: number) {
    for (const s of this.slots.values()) if (s.used < since && !s.v.paused) s.v.pause();
  }

  drop(key: string) {
    const s = this.slots.get(key);
    if (!s) return;
    s.v.pause();
    s.v.removeAttribute('src');
    s.v.load();
    s.v.remove();
    this.freeTex(s.tex);
    this.slots.delete(key);
  }

  dispose() {
    for (const k of [...this.slots.keys()]) this.drop(k);
  }
}
