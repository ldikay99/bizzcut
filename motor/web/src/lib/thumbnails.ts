// Small frame thumbnails ("@t" media items, the timeline's filmstrip) grabbed from the project video with one hidden
// <video>, one seek at a time. Cached as object URLs for the page, and the JPEGs of a versioned video (`?v=`: the
// server's media URLs change with the file) in the browser's Cache API: a reload shows the filmstrip without grabbing
// a single frame again; a new cut has a new URL, so it never shows an old frame.
import { localIfReady } from './mediaCache';

const cache = new Map<string, Promise<string | null>>();

/** the part of the Cache API the kept thumbnails use (tests pass a stand-in) */
export interface ThumbStore {
  match(url: string): Promise<Response | undefined>;
  put(url: string, r: Response): Promise<void>;
  delete(url: string): Promise<boolean>;
  keys(): Promise<readonly { url: string }[]>;
}

const STORE = 'reel-thumbs-v1';
/** JPEGs kept in the browser (~2-4 KB each): the oldest go beyond this */
export const THUMBS_KEPT = 4000;
let storeP: Promise<ThumbStore | null> | null = null;
let pruned = false;

async function browserStore(): Promise<ThumbStore | null> {
  try {
    if (typeof caches === 'undefined') return null; // not a secure context (plain http on a LAN address)
    const c = await caches.open(STORE);
    return { match: (u) => c.match(u), put: (u, r) => c.put(u, r), delete: (u) => c.delete(u), keys: async () => (await c.keys()).map((r) => ({ url: r.url })) };
  } catch {
    return null;
  }
}

/** use another store (tests; null: the browser's) and forget the page's thumbnails */
export function setThumbStore(fn: (() => Promise<ThumbStore | null>) | null) {
  storeP = fn ? fn() : null;
  pruned = false;
  cache.clear();
}

const store = () => (storeP ??= browserStore());

/** the Cache API key of a thumbnail, null when the video URL names no version (its content could change) */
export function thumbKey(src: string, t: number, w: number, type = 'image/jpeg'): string | null {
  let u: URL;
  try {
    u = new URL(src, typeof location !== 'undefined' ? location.href : 'http://localhost/');
  } catch {
    return null;
  }
  if (!/^https?:$/.test(u.protocol) || !u.searchParams.get('v')) return null;
  u.searchParams.delete('token');
  return `${u.origin}/__reel/thumb?src=${encodeURIComponent(u.pathname + u.search)}&t=${t.toFixed(2)}&w=${w}${type === 'image/jpeg' ? '' : `&type=${encodeURIComponent(type)}`}`;
}

async function kept(key: string): Promise<Blob | null> {
  try {
    const st = await store();
    const r = st ? await st.match(key) : undefined;
    return r ? await r.blob() : null;
  } catch {
    return null;
  }
}

async function keep(key: string, blob: Blob) {
  try {
    const st = await store();
    if (!st) return;
    await st.put(key, new Response(blob, { headers: { 'Content-Type': blob.type || 'image/jpeg' } }));
    if (pruned) return;
    // once per page: the oldest go beyond the budget (keys come in insertion order)
    pruned = true;
    const keys = await st.keys();
    if (keys.length > THUMBS_KEPT) await Promise.all(keys.slice(0, keys.length - Math.floor(THUMBS_KEPT * 0.8)).map((k) => st.delete(k.url)));
  } catch {
    /* not kept: grabbed again next time */
  }
}
let queue: Promise<unknown> = Promise.resolve();
let video: HTMLVideoElement | null = null;
let videoSrc = '';

/**
 * A video of the page (the player's) still loading this very file: wait for its first frame (3 s at most) before
 * opening the file a second time. Two elements starting the same file at once both go to the network, and the
 * browser then keeps neither in its HTTP cache (a reload downloaded the whole cut again).
 */
async function afterPageVideo(src: string): Promise<void> {
  if (typeof document === 'undefined') return;
  let abs: string;
  try {
    abs = new URL(src, location.href).href;
  } catch {
    return;
  }
  const busy = [...document.querySelectorAll('video')].find((x) => x !== video && (x.currentSrc || x.src) === abs && x.readyState < 2 && !x.error);
  if (!busy) return;
  await new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      busy.removeEventListener('loadeddata', done);
      busy.removeEventListener('error', done);
      resolve();
    };
    const timer = setTimeout(done, 3000);
    busy.addEventListener('loadeddata', done);
    busy.addEventListener('error', done);
  });
}

async function getVideo(src: string): Promise<HTMLVideoElement> {
  if (video && videoSrc === src && video.readyState >= 1) return video;
  if (videoSrc !== src) await afterPageVideo(src);
  return new Promise((resolve, reject) => {
    const v = video ?? document.createElement('video');
    video = v;
    v.muted = true;
    v.preload = 'auto';
    v.crossOrigin = 'anonymous';
    const ok = () => {
      v.removeEventListener('loadedmetadata', ok);
      v.removeEventListener('error', bad);
      resolve(v);
    };
    const bad = () => {
      v.removeEventListener('loadedmetadata', ok);
      v.removeEventListener('error', bad);
      reject(new Error('video error'));
    };
    v.addEventListener('loadedmetadata', ok);
    v.addEventListener('error', bad);
    if (videoSrc !== src) {
      videoSrc = src;
      // the cut's playback copy kept in this browser plays from there (no range requests); the network URL still
      // names the frames (their keys in the Cache API stay the versioned URL)
      v.src = localIfReady(src) ?? src;
    } else if (v.readyState >= 1) ok();
  });
}

async function grab(src: string, t: number, w: number, type: string, quality: number): Promise<Blob | null> {
  const v = await getVideo(src);
  await new Promise<void>((resolve) => {
    const done = () => {
      v.removeEventListener('seeked', done);
      resolve();
    };
    v.addEventListener('seeked', done);
    v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.05));
  });
  // never wider than the video itself
  const cw = Math.min(w, v.videoWidth || w);
  const h = Math.round((cw * v.videoHeight) / Math.max(1, v.videoWidth));
  const c = document.createElement('canvas');
  c.width = cw;
  c.height = h || cw;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(v, 0, 0, c.width, c.height);
  return new Promise<Blob | null>((r) => c.toBlob(r, type, quality));
}

const sigCache = new Map<string, Promise<Float32Array | null>>();

/**
 * A tiny grey signature of the frame at t (12 x 20 luminance + 3 colour means, 0-255), for telling near-duplicate
 * frames apart ("fill from the video"). Uses the same hidden video and queue as the thumbnails.
 */
export function frameSignature(src: string | null, t: number): Promise<Float32Array | null> {
  if (!src || !Number.isFinite(t)) return Promise.resolve(null);
  const key = `${src}|${t.toFixed(2)}`;
  let p = sigCache.get(key);
  if (!p) {
    p = queue
      .then(async () => {
        const v = await getVideo(src);
        await new Promise<void>((resolve) => {
          const done = () => {
            v.removeEventListener('seeked', done);
            resolve();
          };
          v.addEventListener('seeked', done);
          v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.05));
        });
        const c = document.createElement('canvas');
        c.width = 12;
        c.height = 20;
        const g = c.getContext('2d', { willReadFrequently: true });
        if (!g) return null;
        g.drawImage(v, 0, 0, 12, 20);
        const d = g.getImageData(0, 0, 12, 20).data;
        const out = new Float32Array(12 * 20 + 3);
        for (let i = 0, k = 0; i < d.length; i += 4, k++) {
          out[k] = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
          for (let ch = 0; ch < 3; ch++) out[240 + ch] += d[i + ch] / 240;
        }
        return out;
      })
      .catch(() => null);
    queue = p;
    sigCache.set(key, p);
  }
  return p;
}

/**
 * The frame of `src` at t as an image file, `w` px wide at most (never wider than the video): from the browser's
 * Cache API when it was grabbed before (a versioned URL), else grabbed with the hidden video (one seek at a time).
 */
export function frameBlob(src: string, t: number, w: number, type = 'image/jpeg', quality = 0.75): Promise<Blob | null> {
  const stored = thumbKey(src, t, w, type);
  return (async () => {
    const b = stored ? await kept(stored) : null;
    if (b) return b;
    const job = queue.then(() => grab(src, t, w, type, quality));
    queue = job.catch(() => null);
    const blob = await job;
    if (blob && stored) void keep(stored, blob);
    return blob;
  })().catch(() => null);
}

export function thumbnail(src: string | null, t: number, w = 96): Promise<string | null> {
  if (!src || !Number.isFinite(t)) return Promise.resolve(null);
  const key = `${src}|${t.toFixed(2)}|${w}`;
  let p = cache.get(key);
  if (!p) {
    p = frameBlob(src, t, w).then((b) => (b ? URL.createObjectURL(b) : null));
    cache.set(key, p);
  }
  return p;
}
