// Small frame thumbnails ("@t" media items) grabbed from the project video with one hidden <video>, one seek
// at a time. Cached as object URLs.
const cache = new Map<string, Promise<string | null>>();
let queue: Promise<unknown> = Promise.resolve();
let video: HTMLVideoElement | null = null;
let videoSrc = '';

function getVideo(src: string): Promise<HTMLVideoElement> {
  if (video && videoSrc === src && video.readyState >= 1) return Promise.resolve(video);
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
      v.src = src;
    } else if (v.readyState >= 1) ok();
  });
}

async function grab(src: string, t: number, w: number): Promise<string | null> {
  const v = await getVideo(src);
  await new Promise<void>((resolve) => {
    const done = () => {
      v.removeEventListener('seeked', done);
      resolve();
    };
    v.addEventListener('seeked', done);
    v.currentTime = Math.min(Math.max(0, t), Math.max(0, v.duration - 0.05));
  });
  const h = Math.round((w * v.videoHeight) / Math.max(1, v.videoWidth));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h || w;
  const g = c.getContext('2d');
  if (!g) return null;
  g.drawImage(v, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/jpeg', 0.75));
  return blob ? URL.createObjectURL(blob) : null;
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

export function thumbnail(src: string | null, t: number, w = 96): Promise<string | null> {
  if (!src || !Number.isFinite(t)) return Promise.resolve(null);
  const key = `${src}|${t.toFixed(2)}|${w}`;
  let p = cache.get(key);
  if (!p) {
    p = queue.then(() => grab(src, t, w)).catch(() => null);
    queue = p;
    cache.set(key, p);
  }
  return p;
}
