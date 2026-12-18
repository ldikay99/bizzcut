import type { Api, ConnectionState, EventChannel, RetakeCut, RetakeList } from './api';
import { NotSupportedError } from './api';
import { isUnreachable, onReconnect, reportNetworkError, reportOk, setHealthUrl } from '../state/connection';
import { versionHeader } from './tabVersion';
import type {
  Asset, Catalog, DeletePreview, ExportPreset, FontFamily, FontList, Job, MusicTrack, Plan, Project, ProjectSummary, RevisionInfo, SaveMeta, ServerEvent, StepResult,
  TrashEntry, UploadStatus, UserFont, VersionItem, VersionList, BrandView,
} from './types';
import { fontQueryString } from './fontRef';
import { sessionReady, signInNeeded } from './session';

export class ApiError extends Error {
  constructor(public status: number, message: string, public body?: unknown) {
    super(message);
  }
}

const TOKEN_KEY = 'reel.token';

function headers(json: boolean): HeadersInit {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

/** set while the page is being hidden / closed: small saves use keepalive so they still reach the server */
let unloading = false;
export function setUnloading(v: boolean) {
  unloading = v;
}

async function req<T>(method: string, path: string, body?: unknown, signal?: AbortSignal, extra?: Record<string, string>): Promise<T> {
  let res: Response;
  // a stored token becomes the session cookie first (api/session.ts)
  await sessionReady();
  try {
    const json = body !== undefined ? JSON.stringify(body) : undefined;
    res = await fetch(path, {
      method,
      // the open project's calls name this tab's version (saves, undo, stills, renders, exports)
      headers: { ...(headers(body !== undefined) as Record<string, string>), ...versionHeader(path), ...(extra ?? {}) },
      body: json,
      signal,
      keepalive: unloading && (json?.length ?? 0) < 60000,
    });
  } catch (e) {
    if ((e as Error).name !== 'AbortError') reportNetworkError();
    throw e;
  }
  const text = await res.text();
  if (isUnreachable(res.status, res.headers.get('content-type'), text)) {
    reportNetworkError();
    throw new TypeError(`server unreachable (${res.status})`);
  }
  reportOk();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
  if (res.status === 401) signInNeeded();
  if (!res.ok) {
    const msg =
      (data && typeof data === 'object' && ('error' in data || 'message' in data)
        ? String((data as Record<string, unknown>).error ?? (data as Record<string, unknown>).message)
        : '') || `${method} ${path} -> ${res.status}`;
    throw new ApiError(res.status, msg, data);
  }
  return data as T;
}

/** Accept `{job}` or a bare job. */
function asJob(x: unknown): Job {
  const o = (x && typeof x === 'object' && 'job' in x ? (x as { job: unknown }).job : x) as Job;
  return { ...o, state: o?.state ?? 'queued' };
}

function asList<T>(x: unknown, key: string): T[] {
  if (Array.isArray(x)) return x as T[];
  if (x && typeof x === 'object' && Array.isArray((x as Record<string, unknown>)[key])) return (x as Record<string, T[]>)[key];
  return [];
}

const enc = encodeURIComponent;

/** the editor's save headers: summary (URI-encoded), source, base revision */
/** This editor tab. Sent with every save (X-Reel-Client); the server's change event carries it back, so the tab knows
 *  the echo of its own save from a change made by the AI, the CLI, MCP or another tab. */
export const CLIENT_ID = `ed-${Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, '0')).join('')}`;

function saveHeaders(meta?: SaveMeta): Record<string, string> {
  const h: Record<string, string> = { 'X-Reel-Source': 'editor', 'X-Reel-Client': CLIENT_ID };
  if (meta?.summary) h['X-Reel-Summary'] = enc(meta.summary.slice(0, 280));
  if (meta?.baseRev !== undefined) h['If-Match'] = `"${meta.baseRev ?? 'none'}"`;
  return h;
}

/** server history state from a project detail (null when the server does not report it) */
export function historyOf(p: unknown): { cursor: number | null; canUndo: boolean; canRedo: boolean } | null {
  const o = (p && typeof p === 'object' ? p : {}) as Record<string, unknown>;
  const h = (o.history && typeof o.history === 'object' && !Array.isArray(o.history) ? o.history : null) as Record<string, unknown> | null;
  const revs = (o.revs && typeof o.revs === 'object' ? o.revs : null) as Record<string, unknown> | null;
  if (!h && !revs) return null;
  const cursor = typeof h?.cursor === 'number' ? h.cursor : typeof revs?.plan === 'number' ? revs.plan : null;
  return { cursor, canUndo: !!h?.canUndo, canRedo: !!h?.canRedo };
}

function asStep(r: unknown): StepResult {
  const o = (r && typeof r === 'object' ? r : {}) as Record<string, unknown>;
  return {
    ok: o.ok !== false,
    rev: typeof o.rev === 'number' ? o.rev : null,
    plan: (o.plan as Plan) ?? null,
    edlChanged: !!o.edlChanged,
    wordsChanged: !!o.wordsChanged,
    job: o.job ? asJob(o.job) : null,
  };
}

const missing = (e: unknown) => e instanceof ApiError && (e.status === 404 || e.status === 405 || e.status === 501);

/** run a call against an endpoint that may not exist yet */
async function maybe<T>(what: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (missing(e)) throw new NotSupportedError(what);
    throw e;
  }
}

/** {active, items|versions: [...]} with camelCase or snake_case fields (final_url, thumb_url) */
export function asVersionList(x: unknown, writable: boolean): VersionList | null {
  if (!x || typeof x !== 'object') return null;
  let o = x as Record<string, unknown>;
  if (!Array.isArray(o.items) && !Array.isArray(o.versions) && o.versions && typeof o.versions === 'object') o = o.versions as Record<string, unknown>;
  const raw = (Array.isArray(o.items) ? o.items : Array.isArray(o.versions) ? o.versions : []) as Record<string, unknown>[];
  if (!raw.length) return null;
  const items: VersionItem[] = raw.map((v) => ({
    id: String(v.id),
    name: String(v.name ?? v.id),
    created: v.created as string | number | undefined,
    updated: v.updated as string | number | undefined,
    final: (v.final as string | null) ?? null,
    finalUrl: ((v.finalUrl ?? v.final_url) as string | null) ?? null,
    thumb: ((v.thumbUrl ?? v.thumb_url ?? v.thumb) as string | null) ?? null,
    sheet: ((v.sheetUrl ?? v.sheet_url) as string | null) ?? null,
  }));
  // `active` is the project's default version as the server sends it; the editor puts its tab's version there
  const def = String(o.default ?? o.active ?? items[0].id);
  return { active: String(o.active ?? def), default: def, items, writable };
}

function asUploadStatus(x: unknown, fallbackId: string, headerOffset: number | null): UploadStatus {
  const o = (x && typeof x === 'object' ? x : {}) as Record<string, unknown>;
  // completion: {complete, result: {path, url?, project?, job?}} (or the fields at the top level)
  const res = (o.result && typeof o.result === 'object' ? o.result : {}) as Record<string, unknown>;
  const purpose = o.purpose as string | undefined;
  const asset =
    (o.asset as Asset | null) ??
    (purpose === 'asset' && typeof res.path === 'string'
      ? { name: String(o.name ?? res.path), path: res.path, url: (res.url as string) ?? null, size: o.size as number | undefined }
      : null);
  const jobRaw = o.job ?? res.job;
  const job = jobRaw ? asJob(jobRaw) : null;
  const pr = purpose === 'asset' ? null : (o.project ?? res.project);
  const project = (pr && typeof pr === 'object' ? (pr as { id?: string }).id : pr) as string | undefined;
  return {
    id: String(o.id ?? fallbackId),
    offset: typeof o.offset === 'number' ? o.offset : headerOffset ?? 0,
    complete: !!(o.complete ?? o.done),
    project: project ?? job?.project ?? null,
    job,
    asset: asset ?? (purpose !== 'project' && typeof o.path === 'string' ? { name: String(o.name ?? o.path), path: o.path, url: (o.url as string) ?? null } : null),
    dest: typeof o.dest === 'string' ? o.dest : null,
  };
}

/** GET /api/fonts answer: {total, families} (or a bare list) */
export function asFontList(x: unknown): FontList {
  const families = asList<FontFamily>(x, 'families').map((f) => ({
    ...f,
    scripts: Array.isArray(f.scripts) ? f.scripts : [],
    styles: Array.isArray(f.styles) ? f.styles : [],
    weights: Array.isArray(f.weights) && f.weights.length ? f.weights : [400],
    italics: Array.isArray(f.italics) ? f.italics : [],
  }));
  const total = x && typeof x === 'object' && typeof (x as { total?: unknown }).total === 'number' ? (x as { total: number }).total : families.length;
  return { total, families };
}

/** <video src>, <img> and the events socket send the session cookie (api/session.ts): a URL never carries a token. */
function withToken(url: string): string {
  return url;
}

/** a file name as the server shows it: "<root>:/path" (util/vpath.ts on the server), never a server path */
const ROOTED = /^[a-z][a-z0-9-]*:\//i;

class SocketChannel implements EventChannel {
  private ws: WebSocket | null = null;
  private subs = new Set<(e: ServerEvent) => void>();
  private stateSubs = new Set<(s: ConnectionState) => void>();
  private st: ConnectionState = 'closed';
  private retry = 0;
  private timer: number | undefined;
  /** the project open in this tab (its events come with the documents) */
  private open: string | null = null;
  /** this outage was already reported to the health probe */
  private reported = false;

  constructor(private url: string) {
    // the server answered again (health probe or any request): reconnect now instead of at the end of the backoff
    onReconnect(() => this.kick());
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') window.addEventListener('online', () => this.kick());
  }

  private kick() {
    if (this.ws || !this.subs.size) return;
    window.clearTimeout(this.timer);
    this.retry = 0;
    this.connect();
  }

  private setState(s: ConnectionState) {
    this.st = s;
    this.stateSubs.forEach((f) => f(s));
  }

  private connect() {
    if (this.ws) return;
    this.setState('connecting');
    const ws = new WebSocket(this.url);
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      reportOk();
      this.setState('open');
      if (this.open) ws.send(JSON.stringify({ type: 'subscribe', projects: [this.open] }));
    };
    ws.onmessage = (m) => {
      try {
        const e = JSON.parse(String(m.data)) as ServerEvent;
        this.subs.forEach((f) => f(e));
      } catch {
        /* ignore malformed */
      }
    };
    let opened = false;
    ws.addEventListener('open', () => {
      opened = true;
      this.reported = false;
    });
    ws.onclose = () => {
      this.ws = null;
      this.setState('closed');
      if (!this.subs.size) return;
      // the socket keeps failing to come back: let the API health probe decide whether the server is down (once:
      // if HTTP answers while only the socket fails, e.g. a proxy without WebSockets, it is not an outage)
      if (!opened && this.retry >= 1 && !this.reported) {
        this.reported = true;
        reportNetworkError();
      }
      const wait = Math.min(5000, 500 * 2 ** this.retry++);
      this.timer = window.setTimeout(() => this.connect(), wait);
    };
    ws.onerror = () => ws.close();
  }

  watch(projectId: string | null) {
    if (projectId === this.open) return;
    this.open = projectId;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ type: 'subscribe', projects: projectId ? [projectId] : [] }));
  }

  subscribe(fn: (e: ServerEvent) => void) {
    this.subs.add(fn);
    void sessionReady().then(() => this.subs.has(fn) && this.connect());
    return () => {
      this.subs.delete(fn);
      if (!this.subs.size) {
        window.clearTimeout(this.timer);
        this.ws?.close();
      }
    };
  }

  onState(fn: (s: ConnectionState) => void) {
    this.stateSubs.add(fn);
    fn(this.st);
    return () => void this.stateSubs.delete(fn);
  }

  state() {
    return this.st;
  }
}

export function createHttpApi(base = ''): Api {
  setHealthUrl(`${base}/api/health`);
  const wsUrl = withToken(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${base}/api/events`);
  return {
    mock: false,
    health: () => req('GET', `${base}/api/health`),
    catalog: async () => {
      const c = await req<Catalog>('GET', `${base}/api/catalog`);
      return { effects: c?.effects ?? [], templates: c?.templates ?? [] };
    },
    listProjects: async () => asList<ProjectSummary>(await req('GET', `${base}/api/projects`), 'projects'),
    createProject: async (source) => {
      // {id, created, job, project}; older shapes: a bare job or {job}
      const r = (await req<Record<string, unknown>>('POST', `${base}/api/projects`, { source })) ?? {};
      if ('state' in r && 'kind' in r) return { id: (r.project as string) ?? null, job: asJob(r) };
      const job = r.job ? asJob(r.job) : null;
      const id = (r.id as string | undefined) ?? ((r.project as { id?: string } | undefined)?.id ?? job?.project ?? null);
      return { id, job };
    },
    getProject: async (id) => {
      const p = await req<Project>('GET', `${base}/api/projects/${enc(id)}`);
      return { ...p, id: p.id ?? id, media: p.media ?? {} };
    },
    deletePreview: (id) => maybe('Deleting projects', () => req<DeletePreview>('GET', `${base}/api/projects/${enc(id)}/delete-preview`)),
    deleteProject: (id, opts) =>
      maybe('Deleting projects', () => req<{ trashId: string; name: string }>('DELETE', `${base}/api/projects/${enc(id)}`, { deleteSource: !!opts.deleteSource, deleteFinals: !!opts.deleteFinals })),
    transcribe: (id) =>
      maybe('Transcription', async () => {
        const r = await req<{ job?: unknown; state?: string }>('POST', `${base}/api/projects/${enc(id)}/transcribe`, {});
        return { job: r?.job ? asJob(r.job) : null, state: r?.state ?? 'running' };
      }),
    retakes: (id, opts = {}) => {
      const q = new URLSearchParams();
      if (opts.extra_fillers?.length) q.set('extra_fillers', opts.extra_fillers.join(','));
      if (opts.extra_meta?.length) q.set('extra_meta', opts.extra_meta.join(','));
      const qs = q.toString();
      return req<RetakeList>('GET', `${base}/api/projects/${enc(id)}/retakes${qs ? `?${qs}` : ''}`);
    },
    cutRetakes: (id, ids, opts) => req<RetakeCut>('POST', `${base}/api/projects/${enc(id)}/retakes/cut`, { ids, ...opts }, undefined, saveHeaders({ summary: 'Suggested cuts' })),
    retryProject: (id) =>
      maybe('Retry', async () => {
        const r = await req<{ job?: unknown }>('POST', `${base}/api/projects/${enc(id)}/retry`, {});
        return { job: r?.job ? asJob(r.job) : null };
      }),
    listTrash: async () => {
      try {
        return asList<TrashEntry>(await req('GET', `${base}/api/trash`), 'items');
      } catch (e) {
        if (missing(e)) return [];
        throw e;
      }
    },
    restoreProject: (trashId) => maybe('Restore', () => req<{ id: string; name: string }>('POST', `${base}/api/trash/${enc(trashId)}/restore`, {})),
    purgeTrash: (trashId) => maybe('Trash', async () => void (await req('DELETE', `${base}/api/trash/${enc(trashId)}`))),
    putPlan: async (id, plan, meta) => {
      const r = await req<unknown>('PUT', `${base}/api/projects/${enc(id)}/plan`, plan, undefined, saveHeaders(meta));
      if (r && typeof r === 'object') {
        const o = r as Record<string, unknown>;
        const rev = typeof o.rev === 'number' ? o.rev : null;
        if (o.plan && typeof o.plan === 'object') return { plan: o.plan as Plan, rev };
        if (Array.isArray(o.effects)) return { plan: o as unknown as Plan, rev };
      }
      return { plan: null, rev: null };
    },
    getPlan: async (id) => {
      try {
        const r = await req<unknown>('GET', `${base}/api/projects/${enc(id)}/plan`);
        if (r && typeof r === 'object' && 'effects' in r) return r as Plan;
        if (r && typeof r === 'object' && 'plan' in r) return (r as { plan: Plan }).plan;
      } catch (e) {
        if (!(e instanceof ApiError) || e.status !== 404) throw e;
      }
      return (await req<Project>('GET', `${base}/api/projects/${enc(id)}`)).plan;
    },
    putWords: async (id, words, meta) => {
      await req('PUT', `${base}/api/projects/${enc(id)}/words`, words, undefined, saveHeaders({ summary: meta?.summary }));
    },
    putEdl: async (id, edl, meta) => {
      const r = await req<Record<string, unknown>>('PUT', `${base}/api/projects/${enc(id)}/edl`, edl, undefined, saveHeaders({ summary: meta?.summary }));
      return { job: r?.job ? asJob(r.job) : null };
    },
    history: async (id) => {
      const r = await req<unknown>('GET', `${base}/api/projects/${enc(id)}/history`);
      const list = asList<RevisionInfo>(r, 'revisions');
      return list.length ? list : asList<RevisionInfo>(r, 'history');
    },
    historyState: async (id) => {
      // the cursor is part of the project detail: {history: {cursor, canUndo, canRedo}, revs: {plan, ...}}
      try {
        const r = await req<Record<string, unknown>>('GET', `${base}/api/projects/${enc(id)}`);
        return historyOf(r);
      } catch {
        return null;
      }
    },
    serverUndo: async (id) => asStep(await req('POST', `${base}/api/projects/${enc(id)}/undo`, {}, undefined, saveHeaders())),
    serverRedo: async (id) => asStep(await req('POST', `${base}/api/projects/${enc(id)}/redo`, {}, undefined, saveHeaders())),
    revert: async (id, rev) => asStep(await req('POST', `${base}/api/projects/${enc(id)}/revert`, { rev: Number(rev) }, undefined, saveHeaders())),
    revision: async (id, rev) => {
      const r = await req<unknown>('GET', `${base}/api/projects/${enc(id)}/history/${enc(String(rev))}`);
      return (r && typeof r === 'object' && 'plan' in r ? (r as { plan: Plan }).plan : r) as Plan;
    },
    preview: async (id) => asJob(await req('POST', `${base}/api/projects/${enc(id)}/preview`, {})),
    render: async (id) => asJob(await req('POST', `${base}/api/projects/${enc(id)}/render`, {})),
    still: async (id, t) => {
      const r = await req<{ url?: string } | null>('POST', `${base}/api/projects/${enc(id)}/still`, { t });
      return r?.url ? { url: r.url } : null;
    },
    job: async (jobId) => asJob(await req('GET', `${base}/api/jobs/${enc(jobId)}`)),
    cancelJob: async (jobId) => {
      await req('DELETE', `${base}/api/jobs/${enc(jobId)}`);
    },
    bodyFrames: async (id, from, to, src) => {
      try {
        const s = src ? `&src=${encodeURIComponent(src)}` : '';
        return await req<import('./api').BodyFrames>('GET', `${base}/api/projects/${enc(id)}/body?from=${from.toFixed(2)}&to=${to.toFixed(2)}${s}`);
      } catch {
        return null;
      }
    },
    exportPresets: async () => {
      const r = await req<unknown>('GET', `${base}/api/export/presets`);
      // accepted shapes: [{name, label, desc, options:{width,height,codec,...}}], [{id,...}], {"reels-1080": {...}}
      const list =
        r && typeof r === 'object' && !Array.isArray(r) && !('presets' in r)
          ? Object.entries(r as Record<string, ExportPreset>).map(([id, p]) => ({ ...p, id: p.id ?? id }))
          : asList<ExportPreset & { name?: string; options?: Record<string, unknown> }>(r, 'presets');
      return list.map((p) => {
        const o = ((p as { options?: Record<string, unknown> }).options ?? {}) as Record<string, unknown>;
        const id = String(p.id ?? (p as { name?: string }).name ?? '');
        const audioOnly = id.startsWith('audio') || (!o.width && !p.width && !!(o.audio_codec ?? p.audio_codec) && !(o.codec ?? p.codec));
        return { ...o, ...p, id, kind: p.kind ?? (audioOnly ? 'audio' : 'video') } as ExportPreset;
      });
    },
    exportProject: async (id, body) => asJob(await req('POST', `${base}/api/projects/${enc(id)}/export`, body)),
    listMusic: async () => {
      try {
        return asList<MusicTrack>(await req('GET', `${base}/api/music`), 'tracks');
      } catch {
        return [];
      }
    },
    waveform: async (id) => {
      try {
        const r = await req<{ rate?: number; peaks?: number[] }>('GET', `${base}/api/projects/${enc(id)}/waveform`);
        return r && Array.isArray(r.peaks) && r.rate ? { rate: r.rate, peaks: r.peaks } : null;
      } catch {
        return null;
      }
    },
    mediaUrl: (id, file) => {
      if (!file) return null;
      if (/^(https?:|blob:|data:)/.test(file)) return withToken(file);
      if (file.startsWith('/')) return withToken(`${file.startsWith(base) ? '' : base}${file}`);
      if (ROOTED.test(file)) return `${base}/api/projects/${enc(id)}/preview/file?path=${enc(file)}`;
      return withToken(`${base}/media/${enc(id)}/${file.split('/').map(enc).join('/')}`);
    },
    versions: async (id) => {
      try {
        return asVersionList(await req('GET', `${base}/api/projects/${enc(id)}/versions`), true);
      } catch (e) {
        if (!missing(e)) throw e;
      }
      // server without version endpoints yet: read versions.json (read-only)
      try {
        const res = await fetch(withToken(`${base}/media/${enc(id)}/versions.json`));
        if (!res.ok) return null;
        return asVersionList(await res.json(), false);
      } catch {
        return null;
      }
    },
    duplicateVersion: (id, from, name) =>
      maybe('Versions', async () => {
        const r = await req<Record<string, unknown>>('POST', `${base}/api/projects/${enc(id)}/versions`, { from, name });
        return ((r && 'version' in r ? r.version : r) ?? {}) as VersionItem;
      }),
    renameVersion: (id, v, name) => maybe('Versions', async () => void (await req('PATCH', `${base}/api/projects/${enc(id)}/versions/${enc(v)}`, { name }))),
    deleteVersion: (id, v) => maybe('Versions', async () => (await req<{ reset?: boolean } | null>('DELETE', `${base}/api/projects/${enc(id)}/versions/${enc(v)}`)) ?? undefined),
    activateVersion: (id, v) => maybe('Versions', async () => void (await req('POST', `${base}/api/projects/${enc(id)}/versions/${enc(v)}/activate`, {}))),
    uploadCreate: (meta) => maybe('Uploads', async () => asUploadStatus(await req('POST', `${base}/api/uploads`, meta), '', 0)),
    uploadChunk: (id, chunk, start, total, onProgress, signal) =>
      new Promise<UploadStatus>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('PATCH', `${base}/api/uploads/${enc(id)}`);
        xhr.setRequestHeader('Content-Type', 'application/offset+octet-stream');
        // an empty request (everything already received) asks the server to finalise: `bytes */total`
        xhr.setRequestHeader('Content-Range', chunk.size ? `bytes ${start}-${start + chunk.size - 1}/${total}` : `bytes */${total}`);
        const token = localStorage.getItem(TOKEN_KEY);
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = (e) => onProgress({ loaded: e.loaded });
        xhr.onload = () => {
          const h = xhr.getResponseHeader('Upload-Offset') ?? xhr.getResponseHeader('X-Upload-Offset');
          let body: unknown = null;
          try {
            body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          } catch {
            body = null;
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            reportOk();
            resolve(asUploadStatus(body, id, h ? Number(h) : start + chunk.size));
          }
          else if (xhr.status === 404 || xhr.status === 405 || xhr.status === 501) reject(new NotSupportedError('Uploads'));
          else reject(new ApiError(xhr.status, (body as { error?: string })?.error ?? `upload chunk failed (${xhr.status})`, body));
        };
        xhr.onerror = () => {
          reportNetworkError();
          reject(new TypeError('network error'));
        };
        xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'));
        signal.addEventListener('abort', () => xhr.abort(), { once: true });
        xhr.send(chunk);
      }),
    uploadOffset: async (id) => {
      const res = await fetch(`${base}/api/uploads/${enc(id)}`, { method: 'HEAD', headers: headers(false) });
      if (res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new ApiError(res.status, `upload status failed (${res.status})`);
      const h = res.headers.get('Upload-Offset') ?? res.headers.get('X-Upload-Offset');
      if (h !== null) return Number(h);
      const r = await req<{ offset?: number }>('GET', `${base}/api/uploads/${enc(id)}`);
      return typeof r?.offset === 'number' ? r.offset : 0;
    },
    uploadAbort: async (id) => {
      try {
        await req('DELETE', `${base}/api/uploads/${enc(id)}`);
      } catch (e) {
        if (!missing(e)) throw e;
      }
    },
    syncMedia: async (id, body) => (await req('POST', `${base}/api/projects/${enc(id)}/media/sync`, { ...body, apply: false })) as { offset: number; confidence: number },
    importAsset: async (id, body) => (await req('POST', `${base}/api/projects/${enc(id)}/assets/import`, body)) as Asset,
    assets: async (id) => {
      try {
        return asList<Asset>(await req('GET', `${base}/api/projects/${enc(id)}/assets`), 'assets');
      } catch (e) {
        if (!missing(e)) throw e;
        return [];
      }
    },
    fonts: (q, signal) => maybe('The font catalogue', async () => asFontList(await req('GET', `${base}/api/fonts${fontQueryString(q)}`, undefined, signal))),
    fontFile: async (ref, project, signal) => {
      const url =
        project && ref.toLowerCase().startsWith('user:')
          ? `${base}/api/projects/${enc(project)}/fonts/file?ref=${enc(ref)}`
          : `${base}/api/fonts/file?ref=${enc(ref)}`;
      const res = await fetch(url, { headers: headers(false), signal });
      if (!res.ok) return null;
      const w = res.headers.get('X-Reel-Font-Weight');
      const it = (res.headers.get('X-Reel-Font-Italic') ?? '').toLowerCase();
      return {
        data: await res.arrayBuffer(),
        ref: res.headers.get('X-Reel-Font-Ref') ?? ref,
        weight: w && Number.isFinite(Number(w)) ? Number(w) : null,
        italic: it === '1' || it === 'true' || it === 'yes',
        substitute: res.headers.get('X-Reel-Font-Substitute') || null,
      };
    },
    projectFonts: async (id) => {
      try {
        return asList<UserFont>(await req('GET', `${base}/api/projects/${enc(id)}/fonts`), 'fonts');
      } catch (e) {
        if (!missing(e)) throw e;
        return [];
      }
    },
    uploadFont: (id, file, name, onProgress, signal) =>
      new Promise<UserFont>((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open('POST', `${base}/api/projects/${enc(id)}/fonts?name=${enc(name)}`);
        xhr.setRequestHeader('Content-Type', 'application/octet-stream');
        const token = localStorage.getItem(TOKEN_KEY);
        if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
        xhr.upload.onprogress = (e) => onProgress(e.loaded, e.lengthComputable ? e.total : file.size);
        xhr.onload = () => {
          let body: unknown = null;
          try {
            body = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          } catch {
            body = null;
          }
          if (xhr.status >= 200 && xhr.status < 300) {
            reportOk();
            const o = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
            resolve(((o.font && typeof o.font === 'object' ? o.font : o) as UserFont) ?? { name, family: name });
          } else if (xhr.status === 404 || xhr.status === 405 || xhr.status === 501) reject(new NotSupportedError('Project fonts'));
          else if (xhr.status === 413) reject(new ApiError(413, 'The font is too big (up to 20 MB)', body));
          else reject(new ApiError(xhr.status, (body as { error?: string })?.error ?? `font upload failed (${xhr.status})`, body));
        };
        xhr.onerror = () => {
          reportNetworkError();
          reject(new TypeError('network error'));
        };
        xhr.onabort = () => reject(new DOMException('aborted', 'AbortError'));
        signal?.addEventListener('abort', () => xhr.abort(), { once: true });
        xhr.send(file);
      }),
    deleteFont: (id, name) => maybe('Project fonts', async () => void (await req('DELETE', `${base}/api/projects/${enc(id)}/fonts/${enc(name)}`))),
    brand: (id) => maybe('The brand kit', () => req<BrandView>('GET', `${base}/api/projects/${enc(id)}/brand`)),
    setBrand: (id, patch) => maybe('The brand kit', () => req<BrandView>('PATCH', `${base}/api/projects/${enc(id)}/brand`, patch)),
    events: new SocketChannel(wsUrl),
  };
}
