// Media the compositor needs besides the base video:
//   Meta        /api/projects/:id/preview/meta: render size, face track, shots, base-grade LUTs, matte chunks
//   MatteStore  /api/projects/:id/preview/matte/<chunk>: 90-frame grayscale atlases (decoded in a worker, kept
//               around the playhead, prefetched nearest first)
//   VideoPool   extra muted <video> elements for live clip cards / B-roll / transition sides (capped, LRU)
//
// What was loaded outlives the player: a new player (the project opened again after a page reload, or another project
// and back) reuses the parsed meta (drawn at once, revalidated right after) and the matte atlases as they came over
// the wire (versioned URLs: exact).
import { ByteLru } from './audio/sync';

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
  /** v: the matte version the server named (X-Reel-Matte): atlas URLs with it never change */
  matte: { chunk: number; chunks: number[]; shape: [number, number] | null; cols: number; v?: string | null };
  grade: { look: string; sat: number; shots: number; luts: Uint8Array } | null;
}

interface MetaDoc {
  raw: unknown;
  /** the response's validator (the meta file changes with the cut and the tracking) */
  tag: string;
  matteV: string | null;
}

/**
 * Raw meta documents being fetched (or fetched in the last few seconds): the player prefetches it as soon as the
 * project is known, the compositor and the library thumbnails ask for it too - one request serves them all.
 */
const metaFetches = new Map<string, { at: number; p: Promise<MetaDoc> }>();
function fetchMetaJson(url: string): Promise<MetaDoc> {
  const hit = metaFetches.get(url);
  if (hit && performance.now() - hit.at < 4000) return hit.p;
  const p = fetch(url).then(async (r) => {
    if (!r.ok) throw new Error(`preview meta: ${r.status}`);
    return { raw: (await r.json()) as unknown, tag: r.headers.get('etag') ?? '', matteV: r.headers.get('x-reel-matte') };
  });
  const e = { at: performance.now(), p };
  metaFetches.set(url, e);
  // failures are not kept; successes only for a moment (a re-cut changes the meta behind the same URL)
  p.then(
    () => (e.at = performance.now()),
    () => metaFetches.get(url) === e && metaFetches.delete(url),
  );
  return p;
}

/** the parsed metas of the last projects opened, by URL and validator (a few: each holds a face track per frame) */
const METAS_KEPT = 3;
const metaParsed = new Map<string, { tag: string; meta: Meta }>();

/** start fetching the preview meta early (the compositor's own request then reuses it) */
export function prefetchMeta(base: string, id: string, look: string): void {
  void fetchMetaJson(metaUrl(base, id, look)).catch(() => undefined);
}

const metaUrl = (base: string, id: string, look: string) => `${base}/api/projects/${encodeURIComponent(id)}/preview/meta?look=${encodeURIComponent(look)}`;

/**
 * The meta this tab parsed last time for this project (re-entering the editor draws with it at once, while loadMeta
 * asks the server whether it is still current), null when there is none.
 */
export function cachedMeta(base: string, id: string, look: string): Meta | null {
  return metaParsed.get(metaUrl(base, id, look))?.meta ?? null;
}

/** forget the parsed metas (tests) */
export function clearMetaCache(): void {
  metaParsed.clear();
  metaFetches.clear();
}

export async function loadMeta(base: string, id: string, look: string, signal?: AbortSignal): Promise<Meta> {
  const url = metaUrl(base, id, look);
  const json = fetchMetaJson(url);
  const doc = await (signal
    ? Promise.race([
        json,
        new Promise<never>((_, rej) => {
          if (signal.aborted) rej(new DOMException('aborted', 'AbortError'));
          signal.addEventListener('abort', () => rej(new DOMException('aborted', 'AbortError')), { once: true });
        }),
      ])
    : json);
  // unchanged since this tab parsed it: the same object (the compositor keeps everything built on it)
  const kept = metaParsed.get(url);
  if (kept && doc.tag && kept.tag === doc.tag && (kept.meta.matte.v ?? null) === doc.matteV) {
    metaParsed.delete(url);
    metaParsed.set(url, kept);
    return kept.meta;
  }
  const meta = parseMeta(doc.raw, doc.matteV);
  if (doc.tag) {
    metaParsed.delete(url);
    metaParsed.set(url, { tag: doc.tag, meta });
    while (metaParsed.size > METAS_KEPT) metaParsed.delete(metaParsed.keys().next().value as string);
  }
  return meta;
}

function parseMeta(raw: unknown, matteV: string | null): Meta {
  const d = raw as {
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
    cuts: d.cuts, shot, matte: { ...d.matte, v: matteV }, grade,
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
  /** atlas pixels, one byte per pixel (bw x bh), row-major */
  data: Uint8Array;
  /** atlas size */
  bw: number;
  bh: number;
  frames: number;
  /** one frame cell */
  w: number;
  h: number;
}

/** chunks kept decoded (CPU bytes + the compositor's R8 texture): ~13 MB each at the default 288 px width */
const MATTE_KEEP = 6;

/**
 * The matte atlases as they came over the wire (gzip, ~0.3-1.2 MB a chunk where the decoded one is ~13 MB), for the
 * versioned URLs only (`&v=`: the bytes under them never change): re-entering the editor decodes them again without
 * asking the server. Kept for the page's life, the least recently used go beyond the budget.
 */
const MATTE_GZ_BUDGET = 48 * 1024 * 1024;
export const matteBytes = new ByteLru<ArrayBuffer>(MATTE_GZ_BUDGET);
const versioned = (url: string) => /[?&]v=[^&]/.test(url);

/** two decoders: the chunk under the playhead never waits behind a prefetch */
const matteWorkers: { w: Worker; busy: number }[] = [];
let workerSeq = 1;
type MatteReply = { w: number; h: number; data: Uint8Array; gz?: ArrayBuffer } | { error: string };
const workerWait = new Map<number, (r: MatteReply) => void>();
function decodeMatte(url: string): Promise<{ w: number; h: number; data: Uint8Array }> {
  if (!matteWorkers.length) {
    for (let i = 0; i < 2; i++) {
      const w = new Worker(new URL('./matte.worker.ts', import.meta.url), { type: 'module' });
      const slot = { w, busy: 0 };
      w.onmessage = (ev: MessageEvent<{ id: number } & MatteReply>) => {
        slot.busy--;
        const fn = workerWait.get(ev.data.id);
        workerWait.delete(ev.data.id);
        fn?.(ev.data);
      };
      matteWorkers.push(slot);
    }
  }
  const slot = matteWorkers.reduce((a, b) => (b.busy < a.busy ? b : a));
  const id = workerSeq++;
  slot.busy++;
  const kept = versioned(url) ? matteBytes.get(url) : undefined;
  return new Promise((res, rej) => {
    workerWait.set(id, (r) => {
      if ('error' in r) return rej(new Error(r.error));
      // the compressed bytes came back with the pixels: kept for the next time (a copy went to the worker)
      if (r.gz && versioned(url)) matteBytes.set(url, r.gz, r.gz.byteLength);
      res(r);
    });
    if (kept) {
      const gz = kept.slice(0);
      slot.w.postMessage({ id, url, gz }, [gz]);
    } else slot.w.postMessage({ id, url });
  });
}

/**
 * The person matte, 90-frame atlases fetched and decoded off the main thread, one at a time (nearest to the
 * playhead first): the chunk of the playhead, then its neighbours (scrubbing and seeking stay on cached chunks).
 */
export class MatteStore {
  private chunks = new Map<number, MatteChunk>();
  private queue: number[] = [];
  private busy = 0;
  private inflight = new Set<number>();
  private failed = new Set<number>();
  private disposed = false;
  private focus = 0;
  width = 288;
  /** called with every chunk that arrived (upload it now, not in the middle of a seek) */
  onChunk: ((c: MatteChunk) => void) | null = null;
  constructor(private base: string, private id: string, private meta: Meta, private onLoad: () => void) {}

  private chunkOf(i: number) {
    return Math.floor(i / this.meta.matte.chunk) * this.meta.matte.chunk;
  }

  has(i: number): boolean {
    return this.meta.matte.chunks.includes(this.chunkOf(i));
  }

  /** chunk holding frame i, loading it (and its neighbours) when missing; null until loaded */
  get(i: number): { chunk: MatteChunk; k: number } | null {
    const a = this.chunkOf(i);
    this.prefetch(i);
    const c = this.chunks.get(a);
    if (!c) return null;
    // LRU: most recent last
    this.chunks.delete(a);
    this.chunks.set(a, c);
    const k = i - a;
    return k < c.frames ? { chunk: c, k } : null;
  }

  /** the playhead is at frame i: fetch its chunk first, then the ones around it */
  prefetch(i: number) {
    const a = this.chunkOf(i);
    const C = this.meta.matte.chunk;
    if (a === this.focus && (this.chunks.has(a) || this.inflight.has(a) || this.queue[0] === a)) return;
    this.focus = a;
    const want = [a, a + C, a - C, a + 2 * C, a + 3 * C, a - 2 * C].filter((x) => this.meta.matte.chunks.includes(x)).slice(0, MATTE_KEEP);
    this.queue = want.filter((x) => !this.chunks.has(x) && !this.inflight.has(x) && !this.failed.has(x));
    this.pump();
  }

  request(a: number) {
    if (!this.meta.matte.chunks.includes(a) || this.chunks.has(a) || this.inflight.has(a) || this.failed.has(a) || this.queue.includes(a)) return;
    this.queue.unshift(a);
    this.pump();
  }

  private pump() {
    // one prefetch at a time; the chunk under the playhead may start next to it
    while (this.queue.length && !this.disposed && (this.busy < 1 || (this.busy < 2 && this.queue[0] === this.focus))) {
      const a = this.queue.shift()!;
      if (this.chunks.has(a) || this.inflight.has(a) || this.failed.has(a)) continue;
      this.busy++;
      this.inflight.add(a);
      const v = this.meta.matte.v;
      const url = new URL(`${this.base}/api/projects/${encodeURIComponent(this.id)}/preview/matte/${a}?w=${this.width}&fmt=r8${v ? `&v=${encodeURIComponent(v)}` : ''}`, location.href).href;
      decodeMatte(url)
        .then(({ w: bw, h: bh, data }) => {
          if (this.disposed) return;
          const shape = this.meta.matte.shape ?? [512, 288];
          const w = this.width;
          const h = Math.round((w * shape[0]) / shape[1]);
          const cols = this.meta.matte.cols || 10;
          const frames = Math.min(this.meta.matte.chunk, cols * Math.round(bh / h));
          const c: MatteChunk = { a, data, bw, bh, frames, w, h };
          this.chunks.set(a, c);
          this.evict();
          this.onChunk?.(c);
          this.onLoad();
        })
        .catch(() => this.failed.add(a))
        .finally(() => {
          this.busy--;
          this.inflight.delete(a);
          this.pump();
        });
    }
  }

  private evict() {
    const C = this.meta.matte.chunk;
    while (this.chunks.size > MATTE_KEEP) {
      // the farthest from the playhead goes
      let far = -1;
      let dist = -1;
      for (const k of this.chunks.keys()) {
        const d = Math.abs(k - this.focus) / C;
        if (d > dist) {
          dist = d;
          far = k;
        }
      }
      this.chunks.delete(far);
      this.dropped.push(far);
    }
  }

  /** chunk starts evicted since the last call (their GL textures can be freed) */
  dropped: number[] = [];

  /** mean of the matte over an engine-pixel box at frame i (refs zone choice); null when not loaded */
  mean(i: number, box: [number, number, number, number], W: number, H: number): number | null {
    const g = this.get(i);
    if (!g) return null;
    const c = g.chunk;
    const cols = this.meta.matte.cols || 10;
    const ox = (g.k % cols) * c.w;
    const oy = Math.floor(g.k / cols) * c.h;
    const x0 = Math.max(0, Math.floor((box[0] / W) * c.w));
    const x1 = Math.min(c.w, Math.ceil((box[2] / W) * c.w));
    const y0 = Math.max(0, Math.floor((box[1] / H) * c.h));
    const y1 = Math.min(c.h, Math.ceil((box[3] / H) * c.h));
    if (x1 <= x0 || y1 <= y0) return 0;
    let s = 0;
    const stride = c.bw;
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) s += c.data[(oy + y) * stride + (ox + x)];
    return s / 255 / ((x1 - x0) * (y1 - y0));
  }

  /** chunks that failed (not tracked yet, the server busy) are asked for again */
  retry() {
    this.failed.clear();
  }

  dispose() {
    this.disposed = true;
    this.queue = [];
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

/** the parts of a <video> the pool drives (tests use a stand-in) */
export type PoolVideo = Pick<HTMLVideoElement, 'currentTime' | 'duration' | 'readyState' | 'seeking' | 'paused' | 'playbackRate' | 'play' | 'pause'>;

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
  /** paused: the element follows `want` exactly (a scrub's seeks are chained, never stacked); playing: it plays along */
  mode: 'paused' | 'playing';
  /** when the running seek started (performance.now), 0 none */
  seekAt: number;
  /** how long a seek of this element takes (s, smoothed): playing, a jump lands that far ahead of the playhead */
  seekCost: number;
  /** when it last jumped while playing (no new jump right after one: the element is still catching up) */
  jumpedAt: number;
  /** seeks issued (tests, checks) */
  seeks: number;
  /** paused because it ran ahead of the playhead (the player stalled): it waits instead of seeking back */
  ahead: boolean;
}

/** the frame of media time t the engine reads: round(t * fps), Python round (halves go to the even frame) */
export function engineFrameTime(t: number, fps: number): number {
  const x = t * fps;
  let fi = Math.round(x);
  if (Math.abs(x % 1) === 0.5 && fi % 2 !== 0) fi -= 1;
  return (fi + 0.25) / fps;
}

/**
 * Muted helper videos keyed by purpose ("clip:<id>:<j>"), at most `cap` alive (least recently used goes).
 *
 * Seeks are never stacked: a new target while a seek runs is only remembered, and the element goes there when that
 * seek is done (the next sync after 'seeked') (a scrub shows frames along the way and lands on the last one; before, every redraw restarted the seek
 * and a big file - or a slow link - never finished one). Playing, the element runs at the player's rate times the
 * clip's speed, and a jump lands where the playhead will be once the seek is done.
 */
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
      const slot = VideoPool.slot(key, url, v);
      v.addEventListener('loadedmetadata', () => {
        this.started(slot);
        this.onFrame();
      });
      v.addEventListener('seeked', () => {
        this.seeked(slot);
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

  /** a fresh slot record (no element events: get() wires those; tests call started / seeked themselves) */
  static slot(key: string, url: string, v: HTMLVideoElement | PoolVideo): Slot {
    return { key, url, v: v as HTMLVideoElement, used: performance.now(), want: -1, ready: false, error: false, texTime: -1, tex: null, mode: 'paused', seekAt: 0, seekCost: 0.2, jumpedAt: 0, seeks: 0, ahead: false };
  }

  private seekTo(s: Slot, t: number) {
    s.seekAt = performance.now();
    s.seeks++;
    s.ready = false;
    s.v.currentTime = t;
  }

  /** metadata is in: go where the element was asked to be meanwhile */
  started(s: Slot) {
    if (s.want >= 0 && Math.abs(s.v.currentTime - s.want) > 1e-4) this.seekTo(s, s.mode === 'playing' ? s.want + s.seekCost * Math.max(0, s.v.playbackRate || 1) : s.want);
  }

  /**
   * a seek is done: learn its cost. When the target moved meanwhile (paused), the redraw this triggers shows the frame
   * that landed and then asks for the next one (sync): a scrub shows frames along the way
   */
  seeked(s: Slot) {
    if (s.seekAt) s.seekCost = Math.max(0.03, Math.min(1.5, 0.6 * s.seekCost + 0.4 * ((performance.now() - s.seekAt) / 1000)));
    s.seekAt = 0;
    s.ready = s.mode !== 'paused' || s.want < 0 || Math.abs(s.v.currentTime - s.want) <= 1e-4;
  }

  /**
   * Put the element on media time `t` (seconds). Paused: an exact seek (ready once 'seeked' fired). Playing: play
   * along at `rate` (the player's rate times the clip's speed), nudging the rate for small drift and jumping ahead for
   * large drift. Returns true when the element shows (about) that frame.
   */
  sync(s: Slot, t: number, playing: boolean, rate = 1, fps = 30): boolean {
    const v = s.v;
    if (s.error) return false;
    const dur = Number.isFinite(v.duration) ? v.duration : Infinity;
    const target = Math.max(0, Math.min(t, dur - 0.5 / fps));
    if (playing && rate > 0) return this.play(s, target, rate, fps);
    return this.hold(s, Math.min(engineFrameTime(target, fps), Math.max(0, dur - 0.25 / fps)), 0.5 / fps);
  }

  /**
   * Put the element on file time `t` the way the engine reads a media clip (studio/media_clip.py): the frame shown is
   * the last one whose timestamp is <= t, so paused it seeks to t itself (+ a hair under the engine's tolerance).
   * Playing: like sync() (plays along, nudges the rate, jumps on large drift). True when it shows that frame.
   */
  syncTime(s: Slot, t: number, playing: boolean, rate = 1, eps = 2e-4): boolean {
    const v = s.v;
    if (s.error) return false;
    const dur = Number.isFinite(v.duration) ? v.duration : Infinity;
    if (playing && rate > 0) return this.sync(s, t, playing, rate);
    return this.hold(s, Math.max(0, Math.min(t + eps, dur)), 1e-3);
  }

  /** paused on media time `at`: one seek at a time, the latest target wins */
  private hold(s: Slot, at: number, tol: number): boolean {
    const v = s.v;
    if (s.mode !== 'paused') {
      s.mode = 'paused';
      s.want = -1;
      s.ahead = false;
    }
    if (!v.paused) v.pause();
    if (Math.abs(s.want - at) > 1e-5) {
      s.want = at;
      s.ready = false;
    }
    if (v.readyState < 1) return false;
    if (v.seeking) return false; // 'seeked' goes on to s.want
    if (Math.abs(v.currentTime - at) > 1e-5) {
      this.seekTo(s, at);
      return false;
    }
    if (!s.seekAt) s.ready = true;
    return s.ready && Math.abs(v.currentTime - at) <= tol && v.readyState >= 2;
  }

  private play(s: Slot, target: number, rate: number, fps: number): boolean {
    const v = s.v;
    const now = performance.now();
    if (s.mode !== 'playing') {
      s.mode = 'playing';
      s.jumpedAt = 0;
      s.want = -1;
    }
    // the playhead moved back (a seek while playing): never wait for it, go there
    const back = s.want >= 0 && target < s.want - 1e-3;
    s.want = target;
    if (v.readyState < 1) return false;
    // a seek on its way: never another one on top of it (it would restart, and on a slow link never end)
    if (v.seeking) return false;
    const d = v.currentTime - target;
    const near = Math.max(0.05, 1.5 / fps);
    if (v.paused && s.ahead && !back && d > -near && d < 2) {
      // it ran ahead while the player stalled: wait (paused, no seek) until the playhead is back on it
      if (d <= 0.02) {
        s.ahead = false;
        v.playbackRate = rate;
        v.play().catch(() => {});
      }
      return v.readyState >= 2 && Math.abs(d) <= near;
    }
    s.ahead = false;
    if (v.paused) {
      // an element put there ahead of time (warmed up) starts without a seek
      if (Math.abs(d) > near) {
        s.jumpedAt = now;
        this.seekTo(s, target + s.seekCost * rate);
      }
      v.playbackRate = rate;
      v.play().catch(() => {});
      return v.readyState >= 2 && Math.abs(d) <= near;
    }
    if (d > 0.3 && d < 2 && !back) {
      // ahead of a stalled player: wait for it rather than seek back (a seek costs a download on a slow link)
      s.ahead = true;
      v.pause();
      return false;
    }
    if (Math.abs(d) > 0.3 && now - s.jumpedAt > 1000 * Math.max(0.5, 2 * s.seekCost)) {
      // far off: jump to where the playhead will be once the seek is done
      s.jumpedAt = now;
      this.seekTo(s, target + s.seekCost * rate);
      return false;
    }
    // close: catch up / wait by nudging the rate (small drift never seeks)
    const want = Math.abs(d) > 0.02 ? rate * (d > 0 ? 0.9 : 1.1) : rate;
    if (Math.abs(v.playbackRate - want) > 1e-3) v.playbackRate = want;
    return v.readyState >= 2 && Math.abs(d) <= Math.max(0.1, 3 / fps) * Math.max(1, rate);
  }

  /** put a clip's element on its first frame ahead of time (paused): no load and no seek wait when the clip begins */
  warm(key: string, url: string, t: number, fps = 30) {
    const cur = this.slots.get(key);
    // playing through it right now: leave it alone
    if (cur && cur.url === url && cur.mode === 'playing' && !cur.v.paused) return;
    const s = this.get(key, url);
    this.sync(s, t, false, 1, fps);
  }

  /** pause every element that was not used since `since` (clips that left the frame) */
  idle(since: number) {
    for (const s of this.slots.values()) if (s.used < since && !s.v.paused) s.v.pause();
  }

  /** let go of the elements (decoders) not used since `since` */
  dropIdle(since: number) {
    for (const s of [...this.slots.values()]) if (s.used < since) this.drop(s.key);
  }

  /** an element is still loading its first frame or seeking (it needs the network now) */
  loading(): boolean {
    for (const s of this.slots.values()) if (!s.error && (s.v.readyState < 2 || s.v.seeking)) return true;
    return false;
  }

  /** the element of a key, if alive */
  peek(key: string): Slot | undefined {
    return this.slots.get(key);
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
