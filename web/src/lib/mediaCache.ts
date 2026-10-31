// The editor's playback copy of the cut (cut.light.mp4: ~1 Mbps, a keyframe every half second) is played from the
// browser once downloaded, so a seek never waits for the network (on the team VPS one range request costs ~0.2 s and a
// seek chained several: 0.8-2.3 s).
// - The copy is kept in the browser's Cache API under its versioned URL (`?v=`: a new cut has a new URL), not only in
//   memory: a reload, a new tab or tomorrow's visit plays it at once with no download (measured on the VPS: a reload
//   downloaded the 17.9 MB copy again, 28.6 MB with the player's own range requests; the browser's HTTP cache does not
//   keep a file that size).
// - `warmLocalMedia(url)` looks it up as soon as the project's media is known, before the player mounts, so the
//   player starts on the kept copy instead of switching to it later.
// - Not kept yet: the network URL plays first and the whole-file download starts after the first frame.
// Only light copies, only up to MAX_BYTES; the last few are kept (memory and Cache API).
const MAX_BYTES = 300 * 1024 * 1024;
const KEEP = 3;
/** the player's first frame goes first: on a slow link the whole-file download would hold it back (1.6 s -> 6.8 s) */
const START_AFTER_MS = 2500;
const CACHE = 'reel-cut-v1';

const ready = new Map<string, string>();
const pending = new Set<string>();
/** Cache API lookups in flight (url -> found) */
const lookups = new Map<string, Promise<boolean>>();
const subs = new Set<() => void>();

function isLight(url: string): boolean {
  return /\.light\.mp4(\?|$)/.test(url);
}

/** versioned: its content never changes under this URL, so it may be kept */
function isVersioned(url: string): boolean {
  return /[?&]v=\d+/.test(url);
}

async function store(): Promise<Cache | null> {
  try {
    if (typeof caches === 'undefined') return null; // not a secure context (plain http on a LAN address)
    return await caches.open(CACHE);
  } catch {
    return null;
  }
}

function keep(url: string, b: Blob) {
  ready.set(url, URL.createObjectURL(b.type ? b : new Blob([b], { type: 'video/mp4' })));
  while (ready.size > KEEP) {
    const [old, obj] = ready.entries().next().value as [string, string];
    URL.revokeObjectURL(obj);
    ready.delete(old);
  }
  for (const f of subs) f();
}

/** the kept copy in the Cache API, made ready (true) or not there (false) */
function lookup(url: string): Promise<boolean> {
  let p = lookups.get(url);
  if (p) return p;
  p = (async () => {
    if (!isVersioned(url)) return false;
    const c = await store();
    const r = c ? await c.match(url).catch(() => undefined) : undefined;
    if (!r) return false;
    const b = await r.blob().catch(() => null);
    if (!b || !b.size) return false;
    if (!ready.has(url)) keep(url, b);
    return true;
  })();
  lookups.set(url, p);
  return p;
}

async function prune(c: Cache, keepUrl: string) {
  try {
    // older versions of the same file go (a new cut replaces the old one), then the oldest beyond KEEP
    const mine = new URL(keepUrl, location.href);
    for (const k of await c.keys()) {
      const u = new URL(k.url);
      if (u.pathname === mine.pathname && u.href !== mine.href) await c.delete(k);
    }
    const left = await c.keys();
    for (const k of left.slice(0, Math.max(0, left.length - KEEP))) await c.delete(k);
  } catch {
    /* best effort */
  }
}

function start(url: string) {
  fetch(url, { credentials: 'include' })
    .then((r) => {
      const len = Number(r.headers.get('content-length') || 0);
      if (!r.ok || len > MAX_BYTES) throw new Error('not cached');
      return r.blob();
    })
    .then(async (b) => {
      if (b.size > MAX_BYTES) return;
      const blob = new Blob([b], { type: 'video/mp4' });
      keep(url, blob);
      if (isVersioned(url)) {
        const c = await store();
        if (c) {
          await c.put(url, new Response(blob, { headers: { 'content-type': 'video/mp4', 'content-length': String(blob.size) } })).catch(() => undefined);
          await prune(c, url);
        }
      }
    })
    .catch(() => {
      /* the network URL keeps playing */
    })
    .finally(() => pending.delete(url));
}

/** Look the copy up in the Cache API now (the project opened): the player then starts on it. Resolves when known. */
export function warmLocalMedia(url: string | null): Promise<boolean> {
  if (!url || !isLight(url)) return Promise.resolve(false);
  if (ready.has(url)) return Promise.resolve(true);
  return lookup(url);
}

/** The URL to play: the kept copy when it is there, else the given URL (and the download starts after a moment). */
export function localMediaUrl(url: string | null): string | null {
  if (!url || !isLight(url)) return url;
  const hit = ready.get(url);
  if (hit) return hit;
  if (!pending.has(url)) {
    pending.add(url);
    void lookup(url).then((found) => {
      if (found) pending.delete(url);
      else setTimeout(() => start(url), START_AFTER_MS);
    });
  }
  return url;
}

/** The copy playable from this browser for a network URL, if it is already here (never starts a download). */
export function localIfReady(url: string): string | null {
  return ready.get(url) ?? null;
}

/** The network URL an in-memory copy stands for (blob: URL -> the light copy's URL), or the URL itself. */
export function mediaOrigin(url: string): string {
  if (!url.startsWith('blob:')) return url;
  for (const [net, obj] of ready) if (obj === url) return net;
  return url;
}

/** Called when a copy became playable from the browser (the player switches to it). */
export function onLocalMedia(fn: () => void): () => void {
  subs.add(fn);
  return () => subs.delete(fn);
}
