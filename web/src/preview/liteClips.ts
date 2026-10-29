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
// exports keep the originals. Its URL is immutable (the browser keeps it: re-opening the project reads it from cache).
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

/** the light copies of the plan's videos: asked for when the set of videos changes, polled while the server makes them */
export class LiteClips {
  private urls = new Map<string, string>();
  private asked = '';
  private project: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private seq = 0;
  private disposed = false;
  /** polls while copies are being made (s): quick at first, then slower */
  private wait = 1.5;

  constructor(private base: string, private onChange: () => void, private fetcher: typeof fetch = (...a) => fetch(...a)) {}

  /** the light copy of a path (null: none yet / not needed: play the file) */
  url(p: string): string | null {
    return this.urls.get(pathKey(p)) ?? null;
  }

  /** the plan (or project) changed: ask for the copies of its videos when that set is new */
  update(projectId: string | null, plan: Plan | null | undefined) {
    if (this.disposed) return;
    if (projectId !== this.project) {
      this.project = projectId;
      this.urls.clear();
      this.asked = '';
    }
    // ?nolite: play the original files (scripts/broll-check.mjs --no-lite measures that path)
    const off = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nolite');
    const paths = projectId && !off ? planVideoPaths(plan) : [];
    const sig = paths.join('|');
    if (sig === this.asked) return;
    this.asked = sig;
    this.wait = 1.5;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (paths.length) void this.ask(projectId!, paths);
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
    for (const c of clips) {
      if (c.state !== 'ready' || !c.url) continue;
      const k = pathKey(c.path);
      const u = withToken(`${this.base}${c.url}`);
      if (this.urls.get(k) !== u) {
        this.urls.set(k, u);
        changed = true;
      }
    }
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

  dispose() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
  }
}
