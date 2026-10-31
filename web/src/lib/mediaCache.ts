// The editor's playback copy of the cut (cut.light.mp4: ~1 Mbps, a keyframe every half second) is downloaded whole in
// the background as soon as the project opens; once it is in memory the player plays it from there, so a seek never
// waits for the network (on the team VPS one range request costs ~0.2 s and a seek chained several: 0.8-2.3 s).
// Until then the network URL plays as before. Only light copies, only up to MAX_BYTES; the last few are kept.
const MAX_BYTES = 300 * 1024 * 1024;
const KEEP = 3;
/** the player's first frame goes first: on a slow link the whole-file download would hold it back (1.6 s -> 6.8 s) */
const START_AFTER_MS = 2500;

const ready = new Map<string, string>();
const pending = new Set<string>();
const subs = new Set<() => void>();

function isLight(url: string): boolean {
  return /\.light\.mp4(\?|$)/.test(url);
}

function start(url: string) {
  fetch(url, { credentials: 'include' })
    .then((r) => {
      const len = Number(r.headers.get('content-length') || 0);
      if (!r.ok || len > MAX_BYTES) throw new Error('not cached');
      return r.blob();
    })
    .then((b) => {
      if (b.size > MAX_BYTES) return;
      ready.set(url, URL.createObjectURL(new Blob([b], { type: 'video/mp4' })));
      while (ready.size > KEEP) {
        const [old, obj] = ready.entries().next().value as [string, string];
        URL.revokeObjectURL(obj);
        ready.delete(old);
      }
      for (const f of subs) f();
    })
    .catch(() => {
      /* the network URL keeps playing */
    })
    .finally(() => pending.delete(url));
}

/** The URL to play: the in-memory copy when it is downloaded, else the given URL (and the download starts). */
export function localMediaUrl(url: string | null): string | null {
  if (!url || !isLight(url)) return url;
  const hit = ready.get(url);
  if (hit) return hit;
  if (!pending.has(url)) {
    pending.add(url);
    setTimeout(() => start(url), START_AFTER_MS);
  }
  return url;
}

/** The network URL an in-memory copy stands for (blob: URL -> the light copy's URL), or the URL itself. */
export function mediaOrigin(url: string): string {
  if (!url.startsWith('blob:')) return url;
  for (const [net, obj] of ready) if (obj === url) return net;
  return url;
}

/** Called when a copy finished downloading (the player switches to it). */
export function onLocalMedia(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}
