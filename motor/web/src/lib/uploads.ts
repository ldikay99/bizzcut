// Resumable chunked uploads (CONTRACT section 1 "Uploads"): 8 MB chunks with Content-Range, resume after a
// network drop (automatic, with backoff and on reconnect) or a page reload (upload state in localStorage; the
// file handle in IndexedDB where the browser supports it, otherwise the user re-selects the same file).
import { create } from 'zustand';
import { api } from '../api';
import type { Api } from '../api/api';
import { NotSupportedError } from '../api/api';
import { ApiError } from '../api/http';
import type { Asset, Job, UploadPurpose } from '../api/types';
import { AUDIO_EXT, extOf, IMAGE_EXT, isProjectSource, VIDEO_EXT } from './formats';
import { idbDel, idbGet, idbSet } from './idb';

export const CHUNK = 8 * 1024 * 1024;
const MAX_PARALLEL = 2;
const KEY = 'reel.uploads.v1';

export type UploadState =
  | 'queued'
  | 'uploading'
  | 'paused'
  | 'offline' // network dropped: retrying automatically
  | 'needs-file' // reloaded without access to the file: select it again
  | 'processing' // uploaded, the server is analysing (purpose project)
  | 'done'
  | 'error'
  | 'cancelled'
  | 'unsupported';

export interface UploadItem {
  key: string;
  name: string;
  size: number;
  type: string;
  lastModified: number;
  purpose: UploadPurpose;
  project?: string;
  serverId?: string;
  offset: number;
  state: UploadState;
  error?: string;
  /** bytes per second (smoothed) */
  speed: number;
  /** seconds left, null when unknown */
  eta: number | null;
  job?: Job | null;
  projectId?: string | null;
  asset?: Asset | null;
  /** asset uploads: the path the file will have (known as soon as the upload starts) */
  dest?: string | null;
  created: number;
}

interface UploadsStore {
  items: UploadItem[];
}

export const useUploads = create<UploadsStore>(() => ({ items: load() }));

const files = new Map<string, File>();
const running = new Map<string, AbortController>();
const retries = new Map<string, number>();
let seq = 0;

function load(): UploadItem[] {
  try {
    const arr = JSON.parse(localStorage.getItem(KEY) ?? '[]') as UploadItem[];
    // after a reload nothing is running: uploads wait for their file (or a resume click with a stored handle)
    return arr.map((u) =>
      ['uploading', 'queued', 'offline', 'paused'].includes(u.state) ? { ...u, state: 'needs-file' as const, speed: 0, eta: null } : u,
    );
  } catch {
    return [];
  }
}

function persist() {
  const keep = useUploads.getState().items.filter((u) => !['done', 'cancelled'].includes(u.state));
  localStorage.setItem(KEY, JSON.stringify(keep.map((u) => ({ ...u, speed: 0, eta: null }))));
}

function patch(key: string, p: Partial<UploadItem>, save = true) {
  useUploads.setState((s) => ({ items: s.items.map((u) => (u.key === key ? { ...u, ...p } : u)) }));
  if (save) persist();
}

function get(key: string) {
  return useUploads.getState().items.find((u) => u.key === key);
}

export interface AddOptions {
  purpose: UploadPurpose;
  project?: string;
  /** FileSystemFileHandle per file (same order), when the browser gave us one */
  handles?: (FileSystemFileHandleLike | null)[];
}

export function addFiles(list: File[], opts: AddOptions): string[] {
  const keys: string[] = [];
  const items: UploadItem[] = list.map((f, i) => {
    const key = `u${Date.now().toString(36)}${seq++}`;
    files.set(key, f);
    const h = opts.handles?.[i];
    if (h) void idbSet(key, h).catch(() => {});
    keys.push(key);
    return {
      key,
      name: f.name,
      size: f.size,
      type: f.type || guessType(f.name),
      lastModified: f.lastModified,
      purpose: opts.purpose,
      project: opts.project,
      offset: 0,
      state: 'queued',
      speed: 0,
      eta: null,
      created: Date.now(),
    };
  });
  useUploads.setState((s) => ({ items: [...s.items, ...items] }));
  persist();
  pump();
  return keys;
}

export function pause(key: string) {
  running.get(key)?.abort();
  patch(key, { state: 'paused', speed: 0, eta: null });
}

export async function resume(key: string) {
  const u = get(key);
  if (!u) return;
  if (!files.has(key)) {
    // after a reload: try the stored handle (needs this click as the permission gesture)
    const h = (await idbGet(key).catch(() => null)) as FileSystemFileHandleLike | null;
    if (h) {
      try {
        let perm = (await h.queryPermission?.({ mode: 'read' })) ?? 'granted';
        if (perm !== 'granted') perm = (await h.requestPermission?.({ mode: 'read' })) ?? 'denied';
        if (perm === 'granted') {
          const f = await h.getFile();
          if (!provideFile(key, f)) return;
          return;
        }
      } catch {
        /* fall through: ask for the file */
      }
    }
    patch(key, { state: 'needs-file' });
    return;
  }
  retries.delete(key);
  patch(key, { state: 'queued', error: undefined });
  pump();
}

/** Re-attach the local file after a reload; it must be the same file (name, size, date). */
export function provideFile(key: string, f: File): boolean {
  const u = get(key);
  if (!u) return false;
  if (f.size !== u.size || f.name !== u.name) {
    patch(key, { error: `That is not the same file (expected ${u.name}, ${formatBytes(u.size)})` });
    return false;
  }
  files.set(key, f);
  patch(key, { state: 'queued', error: undefined });
  pump();
  return true;
}

export async function cancel(key: string) {
  running.get(key)?.abort();
  const u = get(key);
  patch(key, { state: 'cancelled', speed: 0, eta: null });
  files.delete(key);
  void idbDel(key).catch(() => {});
  if (u?.serverId) await api().uploadAbort(u.serverId).catch(() => {});
}

export function dismiss(key: string) {
  useUploads.setState((s) => ({ items: s.items.filter((u) => u.key !== key) }));
  files.delete(key);
  void idbDel(key).catch(() => {});
  persist();
}

/** Retry: an upload that broke off resumes; one whose analysis failed (the file is on the server) is analysed again. */
export function retry(key: string) {
  const u = get(key);
  if (u && u.projectId && u.offset >= u.size && u.purpose === 'project') void retryAnalysis(key);
  else void resume(key);
}

export async function retryAnalysis(key: string) {
  const u = get(key);
  if (!u?.projectId) return;
  patch(key, { state: 'processing', error: undefined, job: null });
  try {
    const r = await api().retryProject(u.projectId);
    if (r.job) {
      patch(key, { job: r.job });
      followJob(key, r.job.id);
    } else patch(key, { state: 'done' });
  } catch (e) {
    patch(key, { state: 'error', error: (e as Error).message });
  }
}

function pump() {
  const items = useUploads.getState().items;
  const active = items.filter((u) => u.state === 'uploading').length;
  let free = MAX_PARALLEL - active;
  for (const u of items) {
    if (free <= 0) break;
    if (u.state === 'queued' && files.has(u.key) && !running.has(u.key)) {
      free--;
      void run(u.key);
    }
  }
}

async function run(key: string) {
  const ctrl = new AbortController();
  running.set(key, ctrl);
  const file = files.get(key)!;
  patch(key, { state: 'uploading', error: undefined }, false);
  try {
    let u = get(key)!;
    // a known upload: ask the server where it is; unknown (expired / never created): start one
    let offset: number | null = null;
    if (u.serverId) offset = await api().uploadOffset(u.serverId);
    if (offset === null) {
      const created = await api().uploadCreate({ name: u.name, size: u.size, type: u.type, purpose: u.purpose, project: u.project });
      patch(key, { serverId: created.id, offset: created.offset ?? 0, ...(created.dest ? { dest: created.dest } : {}) });
      offset = created.offset ?? 0;
    }
    u = get(key)!;
    // speed: bytes over a sliding window
    const samples: { t: number; b: number }[] = [];
    let lastUi = 0;
    let sent = offset;
    while (sent < u.size) {
      if (ctrl.signal.aborted) throw new DOMException('aborted', 'AbortError');
      const chunk = file.slice(sent, Math.min(u.size, sent + CHUNK));
      const start = sent;
      let st: Awaited<ReturnType<Api['uploadChunk']>>;
      try {
        st = await api().uploadChunk(u.serverId!, chunk, start, u.size, ({ loaded }) => {
        const now = performance.now();
        samples.push({ t: now, b: start + loaded });
        while (samples.length > 2 && now - samples[0].t > 4000) samples.shift();
        if (now - lastUi < 200) return; // keep re-renders cheap
        lastUi = now;
        const first = samples[0];
        const speed = now > first.t ? ((start + loaded - first.b) * 1000) / (now - first.t) : 0;
        const left = u.size - (start + loaded);
        patch(key, { offset: start + loaded, speed, eta: speed > 0 ? left / speed : null }, false);
        }, ctrl.signal);
      } catch (err) {
        // 409: the server has a different offset (a chunk landed but its answer was lost): resync and go on
        if (err instanceof ApiError && err.status === 409) {
          const at = (await api().uploadOffset(u.serverId!)) ?? 0;
          sent = at;
          patch(key, { offset: at });
          continue;
        }
        throw err;
      }
      retries.delete(key);
      sent = Math.max(st.offset, start + chunk.size);
      patch(key, { offset: sent });
      if (st.complete || sent >= u.size) {
        await finished(key, st);
        return;
      }
    }
    // the server already had every byte (resumed after the last chunk landed): ask it to finalise
    const st = await api().uploadChunk(u.serverId!, new Blob([]), u.size, u.size, () => {}, ctrl.signal);
    await finished(key, st);
  } catch (e) {
    const err = e as Error;
    if (err.name === 'AbortError') return; // paused / cancelled: state already set
    if (e instanceof NotSupportedError) patch(key, { state: 'unsupported', error: err.message, speed: 0, eta: null });
    else if (err instanceof TypeError || !navigator.onLine) {
      // network drop: retry with backoff (2, 4, 8 ... 30 s) and right away when the connection is back
      const n = (retries.get(key) ?? 0) + 1;
      retries.set(key, n);
      patch(key, { state: 'offline', error: 'Connection lost - retrying…', speed: 0, eta: null });
      const wait = Math.min(30000, 1000 * 2 ** n);
      window.setTimeout(() => {
        if (get(key)?.state === 'offline') {
          patch(key, { state: 'queued' });
          pump();
        }
      }, wait);
    } else patch(key, { state: 'error', error: err.message, speed: 0, eta: null });
  } finally {
    running.delete(key);
    pump();
  }
}

async function finished(key: string, st: { job?: Job | null; project?: string | null; asset?: Asset | null }) {
  files.delete(key);
  void idbDel(key).catch(() => {});
  const u = get(key)!;
  if (u.purpose === 'asset') {
    patch(key, { state: 'done', offset: u.size, speed: 0, eta: null, asset: st.asset ?? null });
    window.dispatchEvent(new CustomEvent(ASSET_EVENT, { detail: { project: u.project, asset: st.asset } }));
    return;
  }
  if (st.job && st.job.state !== 'done') {
    patch(key, { state: 'processing', offset: u.size, speed: 0, eta: null, job: st.job, projectId: st.project ?? st.job.project ?? null });
    followJob(key, st.job.id);
  } else patch(key, { state: 'done', offset: u.size, speed: 0, eta: null, job: st.job ?? null, projectId: st.project ?? null });
}

export const ASSET_EVENT = 'reel:asset-uploaded';

/** follow the analyze job of an uploaded video (events, plus polling while the socket is down) */
function followJob(key: string, jobId: string) {
  const onJob = (job: Job) => {
    if (job.id !== jobId) return;
    if (job.state === 'done') {
      const r = (job.result ?? {}) as Record<string, unknown>;
      patch(key, { state: 'done', job, projectId: (r.id as string) ?? (r.project as string) ?? job.project ?? get(key)?.projectId ?? null });
      stop();
    } else if (job.state === 'error' || job.state === 'cancelled') {
      // the server words the reason for people ("The file is damaged or incomplete ...")
      patch(key, { state: 'error', job, error: job.state === 'cancelled' ? 'The analysis was stopped.' : (job.error ?? 'The analysis did not finish.') });
      stop();
    } else patch(key, { job }, false);
  };
  const off = api().events.subscribe((e) => {
    if (e.type === 'job') onJob((e as { job: Job }).job);
  });
  const poll = window.setInterval(() => {
    if (api().events.state() === 'open') return;
    api().job(jobId).then(onJob).catch(gone);
  }, 2000);
  // the job may have ended (or the server restarted and forgot it) while nothing was listening
  api().job(jobId).then(onJob).catch(gone);
  function gone(e: unknown) {
    if (!(e instanceof ApiError) || e.status !== 404 || get(key)?.state !== 'processing') return;
    patch(key, { state: 'error', error: 'The analysis stopped (the server restarted). Analyse it again or dismiss it.' });
    stop();
  }
  function stop() {
    off();
    window.clearInterval(poll);
  }
}

/** Stop an analysis in progress and drop its card (the project itself stays, with Retry on the home page). */
export async function stopAnalysis(key: string) {
  const u = get(key);
  if (u?.job && !['done', 'error', 'cancelled'].includes(u.job.state)) await api().cancelJob(u.job.id).catch(() => {});
  dismiss(key);
}

/** After a reload: analyses that were running are followed again; cards of deleted projects go away. */
async function reattach() {
  const waiting = useUploads.getState().items.filter((u) => u.state === 'processing' || (u.state === 'error' && u.projectId));
  if (!waiting.length) return;
  const known = await api()
    .listProjects()
    .then((ps) => new Set(ps.map((p) => p.id)))
    .catch(() => null);
  for (const u of waiting) {
    if (known && u.projectId && !known.has(u.projectId)) dismiss(u.key);
    else if (u.state === 'processing' && u.job) followJob(u.key, u.job.id);
  }
}
if (typeof window !== 'undefined') queueMicrotask(() => void reattach());

// resume automatically when the connection comes back
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    for (const u of useUploads.getState().items) if (u.state === 'offline') patch(u.key, { state: 'queued' });
    pump();
  });
}

// ---------- helpers ----------
export interface FileSystemFileHandleLike {
  kind?: string;
  name: string;
  getFile(): Promise<File>;
  queryPermission?(o: { mode: 'read' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(o: { mode: 'read' }): Promise<'granted' | 'denied' | 'prompt'>;
}

const EXT_TYPES: Record<string, string> = {
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo',
  mts: 'video/mp2t', m2ts: 'video/mp2t', ts: 'video/mp2t', '3gp': 'video/3gpp', flv: 'video/x-flv', wmv: 'video/x-ms-wmv', mpg: 'video/mpeg',
  mpeg: 'video/mpeg', ogv: 'video/ogg',
  mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', ogg: 'audio/ogg', opus: 'audio/ogg', wma: 'audio/x-ms-wma',
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', cube: 'application/x-cube-lut',
};

export function guessType(name: string): string {
  return EXT_TYPES[name.split('.').pop()?.toLowerCase() ?? ''] ?? 'application/octet-stream';
}

/** Can a project start from this file (any video, or an audio file for a voice-over)? Decided by the extension:
 *  browsers report empty or odd types for MTS, MKV, WMV and others, and GIF reports image/gif. */
export function isVideo(f: { name: string; type?: string }) {
  return isProjectSource(f);
}

export type AssetKind = 'video' | 'image' | 'audio' | 'lut' | 'other';
export function assetKind(f: { name: string; type?: string }): AssetKind {
  const ext = extOf(f.name);
  if (IMAGE_EXT.includes(ext)) return 'image';
  if (VIDEO_EXT.includes(ext)) return 'video';
  if (AUDIO_EXT.includes(ext)) return 'audio';
  const t = f.type || guessType(f.name);
  if (t.startsWith('video/')) return 'video';
  if (t.startsWith('image/')) return 'image';
  if (t.startsWith('audio/')) return 'audio';
  if (/\.cube$/i.test(f.name) || t === 'application/x-cube-lut') return 'lut';
  return 'other';
}

export function formatBytes(n: number): string {
  if (!Number.isFinite(n)) return '-';
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < u.length - 1) {
    v /= 1024;
    i++;
  }
  return `${v < 10 ? v.toFixed(1) : Math.round(v)} ${u[i]}`;
}

export function formatEta(s: number | null): string {
  if (s === null || !Number.isFinite(s)) return '';
  if (s < 1) return 'almost done';
  if (s < 60) return `${Math.ceil(s)} s left`;
  if (s < 3600) return `${Math.floor(s / 60)} min ${Math.round(s % 60)} s left`;
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min left`;
}

/** The last path segment: the UI never shows absolute paths (the server may be remote). */
/** A media URL as a download: the server answers with Content-Disposition: attachment and the file's real name
 * (the `download` attribute alone is ignored by some browsers for large videos, and names the file after the URL). */
export function downloadHref(url: string): string {
  return `${url}${url.includes('?') ? '&' : '?'}download=1`;
}

export function baseName(p: string | null | undefined): string {
  if (!p) return '';
  return p.split('?')[0].split(/[\\/]/).filter(Boolean).pop() ?? p;
}

/** Upload files as assets of a project; resolves with the stored assets (in order) once all are done. */
export function uploadAssets(list: File[], project: string, handles?: (FileSystemFileHandleLike | null)[]): Promise<Asset[]> {
  const keys = addFiles(list, { purpose: 'asset', project, handles });
  return new Promise((resolve, reject) => {
    const check = (items: UploadItem[]) => {
      const mine = keys.map((k) => items.find((u) => u.key === k));
      const failed = mine.find((u) => !u || ['error', 'cancelled', 'unsupported'].includes(u.state));
      if (failed) {
        off();
        reject(new Error(failed?.error ?? `Upload of ${failed?.name ?? 'a file'} did not finish`));
      } else if (mine.every((u) => u!.state === 'done')) {
        off();
        resolve(mine.map((u) => u!.asset).filter((a): a is Asset => !!a));
      }
    };
    const off = useUploads.subscribe((s) => check(s.items));
    check(useUploads.getState().items);
  });
}

/** drag & drop of an asset from the Media panel onto a param field */
export const DND_ASSET = 'application/x-reel-asset';
