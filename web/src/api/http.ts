import type { Api, ConnectionState, EventChannel } from './api';
import type {
  Catalog, ExportPreset, Job, MusicTrack, Plan, Project, ProjectSummary, RevisionInfo, ServerEvent,
} from './types';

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

async function req<T>(method: string, path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: headers(body !== undefined),
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal,
  });
  const text = await res.text();
  let data: unknown = undefined;
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = text;
    }
  }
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

/** <video src> and WebSocket cannot send headers: the server also accepts ?token= (REEL_TOKEN). */
function withToken(url: string): string {
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token || /^(blob:|data:)/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}token=${enc(token)}`;
}

class SocketChannel implements EventChannel {
  private ws: WebSocket | null = null;
  private subs = new Set<(e: ServerEvent) => void>();
  private stateSubs = new Set<(s: ConnectionState) => void>();
  private st: ConnectionState = 'closed';
  private retry = 0;
  private timer: number | undefined;

  constructor(private url: string) {}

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
      this.setState('open');
    };
    ws.onmessage = (m) => {
      try {
        const e = JSON.parse(String(m.data)) as ServerEvent;
        this.subs.forEach((f) => f(e));
      } catch {
        /* ignore malformed */
      }
    };
    ws.onclose = () => {
      this.ws = null;
      this.setState('closed');
      if (!this.subs.size) return;
      const wait = Math.min(10000, 500 * 2 ** this.retry++);
      this.timer = window.setTimeout(() => this.connect(), wait);
    };
    ws.onerror = () => ws.close();
  }

  subscribe(fn: (e: ServerEvent) => void) {
    this.subs.add(fn);
    this.connect();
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
    putPlan: async (id, plan) => {
      const r = await req<unknown>('PUT', `${base}/api/projects/${enc(id)}/plan`, plan);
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
    putWords: async (id, words) => {
      await req('PUT', `${base}/api/projects/${enc(id)}/words`, words);
    },
    history: async (id) => asList<RevisionInfo>(await req('GET', `${base}/api/projects/${enc(id)}/history`), 'history'),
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
      return withToken(`${base}/media/${enc(id)}/${file.split('/').map(enc).join('/')}`);
    },
    events: new SocketChannel(wsUrl),
  };
}
