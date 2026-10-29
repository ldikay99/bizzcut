// What the font picker needs from outside React: faces of fonts loaded on demand (FontFace API, a few at a time,
// most recently wanted first, cached for the session), the project's own fonts (refreshed on `fonts` / `assets`
// events), what the catalogue knows about a family, and the catalogue search (debounced, paged, cancellable).
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api } from '../api';
import type { FontFamily, FontList, FontQuery, ServerEvent, UserFont } from '../api/types';

// ---------- faces ----------
/** key -> CSS family of the loaded face; null = the server has no file for it (the UI font stays) */
const faces = new Map<string, string | null>();
const wants = new Map<string, number>();
/** most recently wanted last */
const queue: { key: string; ref: string; project: string | null }[] = [];
const MAX_LOADS = 3;
let loadingNow = 0;
let faceSeq = 0;
let faceVer = 0;
const faceSubs = new Set<() => void>();

const faceKey = (ref: string, project: string | null) => (ref.toLowerCase().startsWith('user:') ? `${project ?? ''}|${ref}` : ref);

function bumpFaces() {
  faceVer++;
  faceSubs.forEach((f) => f());
}

function pump() {
  while (loadingNow < MAX_LOADS) {
    let job: (typeof queue)[number] | undefined;
    // newest first: the rows the user is looking at now, not the ones scrolled past
    while (queue.length && !job) {
      const j = queue.pop()!;
      if ((wants.get(j.key) ?? 0) > 0 && !faces.has(j.key)) job = j;
    }
    if (!job) return;
    loadingNow++;
    const { key, ref, project } = job;
    faces.set(key, null); // in flight: not queued again
    void loadFace(ref, project)
      .then((family) => faces.set(key, family))
      .catch(() => faces.set(key, null))
      .finally(() => {
        loadingNow--;
        bumpFaces();
        pump();
      });
  }
}

async function loadFace(ref: string, project: string | null): Promise<string | null> {
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return null;
  const file = await api().fontFile(ref, project);
  // a stand-in for a family that could not be downloaded would show the name in the wrong font
  if (!file || file.substitute) return null;
  const family = `rs-face-${++faceSeq}`;
  const face = new FontFace(family, file.data);
  await face.load();
  document.fonts.add(face);
  return family;
}

/** ask for the face of a ref while a row shows it; the returned function says it is no longer needed */
export function wantFace(ref: string, project: string | null): () => void {
  const key = faceKey(ref, project);
  if (faces.has(key)) return () => {};
  wants.set(key, (wants.get(key) ?? 0) + 1);
  queue.push({ key, ref, project });
  // let the rows of one render all register before choosing what loads first
  queueMicrotask(pump);
  return () => wants.set(key, Math.max(0, (wants.get(key) ?? 1) - 1));
}

/** CSS family of a loaded face (undefined = not loaded yet, null = none) */
export function faceFamily(ref: string, project: string | null): string | null | undefined {
  return faces.get(faceKey(ref, project));
}

/** forget the faces of a project's fonts (they were replaced or removed) */
function dropUserFaces(project: string) {
  for (const k of [...faces.keys()]) if (k.startsWith(`${project}|`)) faces.delete(k);
  bumpFaces();
}

const subFaces = (fn: () => void) => {
  faceSubs.add(fn);
  return () => void faceSubs.delete(fn);
};

/** the CSS font-family to draw a ref with: its own face once loaded, else the UI font (never blocks) */
export function useFontFace(ref: string | null, project: string | null, enabled = true): string | null {
  useSyncExternalStore(subFaces, () => faceVer);
  useEffect(() => {
    if (!ref || !enabled) return;
    return wantFace(ref, project);
  }, [ref, project, enabled]);
  if (!ref) return null;
  return faceFamily(ref, project) ?? null;
}

// ---------- the project's own fonts ----------
interface ProjectFontsState {
  fonts: UserFont[] | null;
  error: string | null;
}
const projectFonts = new Map<string, ProjectFontsState>();
const pfSubs = new Set<() => void>();
let pfVer = 0;
const bumpPf = () => {
  pfVer++;
  pfSubs.forEach((f) => f());
};

export async function reloadProjectFonts(project: string): Promise<void> {
  try {
    const fonts = await api().projectFonts(project);
    projectFonts.set(project, { fonts, error: null });
  } catch (e) {
    projectFonts.set(project, { fonts: projectFonts.get(project)?.fonts ?? [], error: (e as Error).message });
  }
  bumpPf();
}

/** a change to the project's fonts: `{type: 'fonts' | 'assets', id}` or a project event with `changed: 'fonts'` */
export function isFontsEvent(e: ServerEvent, project: string): boolean {
  const o = e as { type: string; id?: unknown; project?: unknown; changed?: unknown };
  const id = o.id ?? o.project;
  if (id !== project) return false;
  return o.type === 'fonts' || o.type === 'assets' || (o.type === 'project' && o.changed === 'fonts');
}

export function useProjectFonts(project: string | null): ProjectFontsState & { reload(): void } {
  useSyncExternalStore(
    (fn) => {
      pfSubs.add(fn);
      return () => void pfSubs.delete(fn);
    },
    () => pfVer,
  );
  useEffect(() => {
    if (!project) return;
    void reloadProjectFonts(project);
    return api().events.subscribe((e) => {
      if (!isFontsEvent(e, project)) return;
      dropUserFaces(project);
      void reloadProjectFonts(project);
    });
  }, [project]);
  const reload = useCallback(() => void (project && reloadProjectFonts(project)), [project]);
  const st = project ? projectFonts.get(project) : undefined;
  return { fonts: st?.fonts ?? null, error: st?.error ?? null, reload };
}

// ---------- what the catalogue knows about a family ----------
const families = new Map<string, FontFamily | null>();
const familyLoads = new Map<string, Promise<void>>();

function rememberFamilies(list: FontFamily[]) {
  for (const f of list) families.set(f.family.toLowerCase(), f);
}

/** the catalogue entry of a family (weights, italics), looked up once; undefined while loading, null if unknown */
export function useFamilyInfo(family: string | null): FontFamily | null | undefined {
  const key = family?.toLowerCase() ?? '';
  const [, force] = useState(0);
  useEffect(() => {
    if (!key || families.has(key)) return;
    let alive = true;
    let p = familyLoads.get(key);
    if (!p) {
      p = api()
        .fonts({ q: family!, limit: 20 })
        .then((r) => {
          rememberFamilies(r.families);
          if (!families.has(key)) families.set(key, null);
        })
        .catch(() => void 0)
        .finally(() => familyLoads.delete(key));
      familyLoads.set(key, p);
    }
    void p.then(() => alive && force((n) => n + 1));
    return () => {
      alive = false;
    };
  }, [key, family]);
  if (!key) return null;
  return families.get(key);
}

// ---------- catalogue search ----------
export interface SearchFilters {
  q: string;
  /** sans | serif | display | handwriting | mono, '' = any */
  category: string;
  /** a subset name, '' = any */
  script: string;
}

export interface SearchState {
  filters: SearchFilters;
  families: FontFamily[];
  total: number;
  loading: boolean;
  error: string | null;
}

export const searchKey = (f: SearchFilters) => JSON.stringify([f.q.trim().toLowerCase(), f.category, f.script]);

/** results already fetched this session, per search (reopening the picker shows them at once) */
const searchCache = new Map<string, { families: FontFamily[]; total: number }>();

/**
 * The catalogue search behind the "All fonts" list: typing waits `delay` ms before asking (each new keystroke restarts
 * the wait), a filter change asks at once, a newer request aborts the older one, `more()` fetches the next page.
 */
export class FontSearcher {
  state: SearchState;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private ctl: AbortController | null = null;
  private disposed = false;

  constructor(
    private fetcher: (q: FontQuery, signal: AbortSignal) => Promise<FontList>,
    private onChange: (s: SearchState) => void,
    private opts: { delay?: number; page?: number; cache?: Map<string, { families: FontFamily[]; total: number }> } = {},
    initial: SearchFilters = { q: '', category: '', script: '' },
  ) {
    this.state = { filters: initial, families: [], total: 0, loading: false, error: null };
  }

  private get cache() {
    return this.opts.cache ?? searchCache;
  }

  private emit(patch: Partial<SearchState>) {
    if (this.disposed) return;
    this.state = { ...this.state, ...patch };
    this.onChange(this.state);
  }

  /** start (or restart) the search with these filters; text changes wait for the debounce */
  set(patch: Partial<SearchFilters>, immediate = false) {
    const prev = this.state.filters;
    const filters = { ...prev, ...patch };
    const textOnly = patch.category === undefined && patch.script === undefined;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const cached = this.cache.get(searchKey(filters));
    if (cached) {
      this.ctl?.abort();
      this.emit({ filters, families: cached.families, total: cached.total, loading: false, error: null });
      return;
    }
    this.emit({ filters, loading: true, error: null });
    if (immediate || !textOnly) void this.fetch(0);
    else this.timer = setTimeout(() => void this.fetch(0), this.opts.delay ?? 250);
  }

  /** the next page, if there is one */
  more() {
    const s = this.state;
    if (s.loading || s.families.length >= s.total) return;
    this.emit({ loading: true });
    void this.fetch(s.families.length);
  }

  private async fetch(offset: number) {
    this.timer = null;
    this.ctl?.abort();
    const ctl = new AbortController();
    this.ctl = ctl;
    const f = this.state.filters;
    const page = this.opts.page ?? 60;
    try {
      const r = await this.fetcher(
        { q: f.q.trim() || undefined, category: f.category || undefined, script: f.script || undefined, limit: page, offset },
        ctl.signal,
      );
      if (ctl.signal.aborted || this.disposed) return;
      rememberFamilies(r.families);
      const list = offset ? [...this.state.families.slice(0, offset), ...r.families] : r.families;
      this.cache.set(searchKey(f), { families: list, total: r.total });
      this.emit({ families: list, total: r.total, loading: false, error: null });
    } catch (e) {
      if (ctl.signal.aborted || (e as Error).name === 'AbortError') return;
      this.emit({ loading: false, error: (e as Error).message || 'search failed' });
    }
  }

  /** (re)start: the first search, or the current one again after a dispose (React may mount twice) */
  start() {
    this.disposed = false;
    this.set({}, true);
  }

  dispose() {
    this.disposed = true;
    if (this.timer) clearTimeout(this.timer);
    this.ctl?.abort();
  }
}

/** the search of an open picker */
export function useFontSearch(initial?: Partial<SearchFilters>): [SearchState, FontSearcher] {
  const ref = useRef<FontSearcher | null>(null);
  const [state, setState] = useState<SearchState>(() => ({
    filters: { q: '', category: '', script: '', ...initial },
    families: [],
    total: 0,
    loading: false,
    error: null,
  }));
  if (!ref.current) ref.current = new FontSearcher((q, signal) => api().fonts(q, signal), setState, {}, { q: '', category: '', script: '', ...initial });
  useEffect(() => {
    const s = ref.current!;
    s.start();
    return () => s.dispose();
  }, []);
  return [state, ref.current];
}
