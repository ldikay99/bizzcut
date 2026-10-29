// Where the live preview reads the media files the plan references (B-roll `file.mp4@t`, live cards, split screens,
// media clips, photos), and the light streaming copies of the videos among them.
//
// A plan stores files as paths on the server's disk: `C:/Users/me/clips/a.mp4` on Windows, `/host/extra/a.mp4` in a
// container (REEL_PATH_MAP). Every one of them is read through /api/projects/:id/preview/file?path=... - only the
// server's own URLs (/api/..., /media/...) and http(s) / blob / data URLs are used as they are. (A posix path used to
// be taken for a URL of the page: on a Linux server every B-roll was asked from the page's own site and never loaded.)
//
// Big videos get a light copy on the server (GET /api/projects/:id/preview/clips: 720 px, a keyframe every half
// second, ~2 Mbps, made once per file in the background). The preview plays the copy as soon as it exists; renders and
// exports keep the originals. Its URL is immutable; the editor downloads it once into the browser's Cache API and
// plays it from there (re-opening the project never downloads it again; in the same tab it is not even read again).
import type { Plan } from '../api/types';

const TOKEN_KEY = 'reel.token';

/** the API token (servers with REEL_TOKEN) for URLs a <video> / <img> loads (they cannot send headers) */
function withToken(url: string): string {
  let token: string | null = null;
  try {
    token = typeof localStorage !== 'undefined' ? localStorage.getItem(TOKEN_KEY) : null;
  } catch {
    token = null;
  }
  if (!token || /^(blob:|data:)/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`;
}

/** a URL as it is (not a file path): http(s), blob, data, or one of the server's own routes */
export function isUrl(p: string): boolean {
  return /^(https?:|blob:|data:)/i.test(p) || /^\/(api|media)\//.test(p);
}

/** URL the preview reads a plan path from (null without a project) */
export function mediaFileUrl(base: string, projectId: string | null, p: string): string | null {
  if (!p) return null;
  if (/^(blob:|data:)/i.test(p)) return p;
  if (isUrl(p)) return withToken(/^\//.test(p) ? `${base}${p}` : p);
  if (!projectId) return null;
  return withToken(`${base}/api/projects/${encodeURIComponent(projectId)}/preview/file?path=${encodeURIComponent(p)}`);
}

const VIDEO = /\.(mp4|m4v|mov|webm|mkv|avi|mts|m2ts|ts|3gp|wmv|flv|mpg|mpeg|ogv|mxf)$/i;
export const pathKey = (p: string) => p.replace(/\\/g, '/').toLowerCase();

/** every video file path a plan's clips play (media lists "a.mp4@3|b.png", media clips' src), each once */
export function planVideoPaths(plan: Plan | null | undefined): string[] {
  const out = new Map<string, string>();
  for (const c of plan?.effects ?? []) {
    if (c.enabled === false) continue;
    for (const [k, v] of Object.entries(c)) {
      if (k.startsWith('_') || typeof v !== 'string' || !v || /^\s*[[{]/.test(v)) continue;
      for (const part of v.split('|')) {
        const p = part.trim().replace(/@-?\d+(\.\d+)?$/, '');
        if (p && /[\\/]/.test(p) && VIDEO.test(p) && !isUrl(p)) out.set(pathKey(p), p);
      }
    }
  }
  return [...out.values()].sort();
}

interface ClipState {
  path: string;
  state: 'ready' | 'queued' | 'building' | 'original' | 'failed' | 'missing';
  url: string | null;
}

/** the part of the browser's Cache API LiteClips uses (tests pass a stand-in) */
export interface LiteStore {
  match(url: string): Promise<Response | undefined>;
  put(url: string, r: Response): Promise<void>;
  delete(url: string): Promise<boolean>;
  keys(): Promise<readonly { url: string }[]>;
}

const CACHE = 'reel-lite-v1';
/** copies kept in the browser: the most recently used ones, none unused for longer than KEEP_DAYS */
const KEEP = 48;
const KEEP_DAYS = 30;
const USED_KEY = 'reel.lite.used';
const MAP_KEY = (id: string) => `reel.lite.map.${id}`;

function readJson<T>(key: string, d: T): T {
  try {
    const v = typeof localStorage !== 'undefined' ? localStorage.getItem(key) : null;
    return v ? (JSON.parse(v) as T) : d;
  } catch {
    return d;
  }
}
function writeJson(key: string, v: unknown) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* storage full / unavailable: the copies are fetched again next time */
  }
}

async function browserStore(): Promise<LiteStore | null> {
  try {
    if (typeof caches === 'undefined') return null; // not a secure context (plain http on a LAN address)
    const c = await caches.open(CACHE);
    return {
      match: (u) => c.match(u),
      put: (u, r) => c.put(u, r),
      delete: (u) => c.delete(u),
      keys: async () => (await c.keys()).map((r) => ({ url: r.url })),
    };
  } catch {
    return null;
  }
}

const revoke = (u: string) => {
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function' && u.startsWith('blob:')) URL.revokeObjectURL(u);
};

/**
 * The copies this page already reads from the browser's Cache API (copy URL -> blob: URL), shared by every player of
 * the page: re-entering a project plays them at once (same blob: URL, so a parked <video> element is reused as it
 * is). The blobs are disk-backed (the Cache API's), so keeping their URLs costs next to no memory; beyond the budget
 * the least recently used one is let go.
 */
export class BlobUrls {
  private map = new Map<string, string>();
  constructor(private max = 24) {}
  get(src: string): string | undefined {
    const u = this.map.get(src);
    if (u === undefined) return undefined;
    this.map.delete(src);
    this.map.set(src, u);
    return u;
  }
  set(src: string, url: string) {
    const old = this.map.get(src);
    if (old && old !== url) revoke(old);
    this.map.delete(src);
    this.map.set(src, url);
    while (this.map.size > this.max) {
      const [k, u] = this.map.entries().next().value as [string, string];
      this.map.delete(k);
      revoke(u);
    }
  }
  get size() {
    return this.map.size;
  }
}
const pageBlobs = new BlobUrls();

/**
 * The light copies of the plan's videos: asked for when the set of videos changes, polled while the server makes
 * them. A ready copy is downloaded once into the browser's Cache API and then played from there (a disk-backed blob:
 * URL): re-opening the project, or another clip of the same file, never goes to the network again. The copies a
 * project played last time are remembered, so they play before the server has even answered.
 */
export class LiteClips {
  /** path key -> the copy's URL on the server (also the cache key: no token) */
  private urls = new Map<string, string>();
  private storing = new Set<string>();
  private asked = '';
  private project: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;
  private disposed = false;
  /** polls while copies are being made (s): quick at first (pollFirst), then slower */
  pollFirst = 1.5;
  private wait = 1.5;
  private store: Promise<LiteStore | null> | null = null;

  constructor(
    private base: string,
    private onChange: () => void,
    private fetcher: typeof fetch = (...a) => fetch(...a),
    private storeFn: () => Promise<LiteStore | null> = browserStore,
    private objectUrl: (b: Blob) => string = (b) => URL.createObjectURL(b),
    /** the preview needs the network now (playing, a helper video loading): background downloads wait / stop */
    private busy: () => boolean = () => false,
    /** the copies already read from the browser's cache (the page's, shared by its players) */
    private blobs: BlobUrls = pageBlobs,
  ) {}

  /** resolves once the preview has been idle for `ms` (checked every 250 ms); false when disposed */
  private async idle(ms: number): Promise<boolean> {
    let quiet = 0;
    while (!this.disposed && quiet < ms) {
      await new Promise((r) => setTimeout(r, 250));
      quiet = this.busy() ? 0 : quiet + 250;
    }
    return !this.disposed;
  }

  /** what plays a path: the copy kept in the browser, else the copy on the server, else null (the file itself) */
  url(p: string): string | null {
    const k = pathKey(p);
    const u = this.urls.get(k);
    if (!u) return null;
    return this.blobs.get(u) ?? withToken(u);
  }

  /** the plan (or project) changed: ask for the copies of its videos when that set is new */
  update(projectId: string | null, plan: Plan | null | undefined) {
    if (this.disposed) return;
    // ?nolite: play the original files (scripts/broll-check.mjs --no-lite measures that path)
    const off = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nolite');
    if (projectId !== this.project) {
      this.project = projectId;
      this.urls.clear();
      this.asked = '';
      // the copies this project played last time: from the browser's cache at once
      if (projectId && !off) for (const [k, u] of Object.entries(readJson<Record<string, string>>(MAP_KEY(projectId), {}))) this.ready(k, u);
    }
    const paths = projectId && !off ? planVideoPaths(plan) : [];
    const sig = paths.join('|');
    if (sig === this.asked) return;
    this.asked = sig;
    this.wait = this.pollFirst;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (paths.length) void this.ask(projectId!, paths);
  }

  /** ask the server again at the next update (a player that comes back: files may have changed meanwhile) */
  refresh() {
    this.asked = '';
  }

  /** a copy is ready on the server: use it, and keep it in the browser */
  private ready(k: string, url: string): boolean {
    if (this.urls.get(k) === url) return false;
    this.urls.set(k, url);
    void this.keep(k, url);
    return true;
  }

  private async ask(id: string, paths: string[]) {
    const seq = ++this.seq;
    const q = paths.map((p) => `path=${encodeURIComponent(p)}`).join('&');
    let clips: ClipState[] = [];
    try {
      const r = await this.fetcher(withToken(`${this.base}/api/projects/${encodeURIComponent(id)}/preview/clips?${q}`));
      if (!r.ok) return;
      clips = ((await r.json()) as { clips?: ClipState[] }).clips ?? [];
    } catch {
      return;
    }
    if (this.disposed || seq !== this.seq || id !== this.project) return;
    let changed = false;
    const map: Record<string, string> = {};
    for (const c of clips) {
      const k = pathKey(c.path);
      if (c.state !== 'ready' || !c.url) {
        // the file changed (its copy is being made again) or is gone: the file itself plays meanwhile
        if (this.urls.delete(k)) changed = true;
        continue;
      }
      const u = `${this.base}${c.url}`;
      map[k] = u;
      if (this.ready(k, u)) changed = true;
    }
    writeJson(MAP_KEY(id), map);
    if (changed) this.onChange();
    // copies on their way: ask again in a moment
    if (clips.some((c) => c.state === 'queued' || c.state === 'building')) {
      this.timer = setTimeout(() => {
        this.timer = null;
        if (this.project === id) void this.ask(id, paths);
      }, this.wait * 1000);
      this.wait = Math.min(6, this.wait * 1.4);
    }
  }

  /** the copy in the browser's Cache API (downloaded once, at low priority, when it is not there yet) */
  private async keep(k: string, url: string) {
    if (this.storing.has(url) || this.blobs.get(url)) return;
    this.storing.add(url);
    try {
      this.store ??= this.storeFn();
      const store = await this.store;
      if (!store) return;
      let r = await store.match(url);
      // downloaded while the preview is idle only (on a slow link it would starve the clips being shown), stopped
      // when it needs the network again and tried again later; never through the HTTP cache (its entry lock would
      // make the video elements reading the same URL wait for the whole download)
      for (let tries = 0; !r && tries < 20; tries++) {
        if (!(await this.idle(tries ? 3000 : 1500))) return;
        if (this.urls.get(k) !== url) return;
        const ac = new AbortController();
        const watch = setInterval(() => this.busy() && ac.abort(), 250);
        try {
          const got = await this.fetcher(withToken(url), { priority: 'low', cache: 'no-store', signal: ac.signal } as RequestInit);
          if (got.status !== 200) return;
          await store.put(url, got);
          r = await store.match(url);
        } catch {
          /* stopped (the preview needed the network) or failed: again later */
        } finally {
          clearInterval(watch);
        }
      }
      if (!r) return;
      const blob = await r.blob();
      if (this.disposed || this.urls.get(k) !== url) return;
      if (!this.blobs.get(url)) this.blobs.set(url, this.objectUrl(blob));
      this.touch(store, url);
      this.onChange();
    } catch {
      /* not kept: it plays from the server */
    } finally {
      this.storing.delete(url);
    }
  }

  /** remember when a copy was used; let go of the oldest beyond the budget */
  private touch(store: LiteStore, url: string) {
    const used = readJson<Record<string, number>>(USED_KEY, {});
    used[url] = Date.now();
    const old = Date.now() - KEEP_DAYS * 86400e3;
    const order = Object.entries(used).sort((a, b) => b[1] - a[1]);
    const keep = new Set(order.filter(([, t], i) => i < KEEP && t >= old).map(([u]) => u));
    for (const u of Object.keys(used)) if (!keep.has(u)) delete used[u];
    writeJson(USED_KEY, used);
    void store
      .keys()
      .then((ks) => Promise.all(ks.filter((x) => !keep.has(new URL(x.url, 'http://x').pathname) && !keep.has(x.url)).map((x) => store.delete(x.url))))
      .catch(() => undefined);
  }

  /** the blob: URLs stay (the page's, for the next player: BlobUrls) */
  dispose() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
