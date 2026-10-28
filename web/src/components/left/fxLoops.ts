// Engine-rendered looping previews (server /api/fx-thumbs, `python -m studio thumbs`) for every effect and preset the
// live WebGL thumbnails can't draw: the cards play these instead of a placeholder. One shared index per page; it is
// polled only while a card on screen waits for a loop that is being generated.
import { useEffect, useSyncExternalStore } from 'react';
import { MOCK } from '../../api';
import type { Clip, EffectSpec } from '../../api/types';
import { applyPreset, presetsOf } from '../../model/presets';
import { thumbLive } from '../../preview/thumbs';

const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';
const TOKEN_KEY = 'reel.token';
const POLL_MS = 2500;

export interface LoopIndex {
  /** false until the first answer (or when the server has no loops at all) */
  available: boolean;
  running: boolean;
  pending: number;
  entries: Record<string, { url: string }>;
  failed: Set<string>;
  /** the last generation failed as a whole (no engine, broken install): waiting cards fall back to their placeholder */
  broken: boolean;
}

export type LoopState = { kind: 'ready'; url: string } | { kind: 'waiting' } | { kind: 'none' };

let index: LoopIndex = { available: false, running: false, pending: 0, entries: {}, failed: new Set(), broken: false };
let unsupported = MOCK;
const subs = new Set<() => void>();
/** keys of cards on screen waiting for their loop (ref-counted) */
const waiting = new Map<string, number>();
const asked = new Set<string>();
let queued = new Set<string>();
let project: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let inflight: Promise<void> | null = null;

function headers(json: boolean): Record<string, string> {
  const h: Record<string, string> = {};
  if (json) h['Content-Type'] = 'application/json';
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

function withToken(url: string): string {
  const token = localStorage.getItem(TOKEN_KEY);
  const abs = /^https?:/.test(url) ? url : `${BASE}${url}`;
  return token ? `${abs}${abs.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}` : abs;
}

function take(raw: unknown) {
  const o = (raw ?? {}) as { running?: boolean; pending?: number; entries?: Record<string, { url?: string }>; failed?: string[]; error?: string | null };
  const broken = !o.running && !!o.error;
  const entries: Record<string, { url: string }> = {};
  for (const [k, v] of Object.entries(o.entries ?? {})) if (v && typeof v.url === 'string') entries[k] = { url: withToken(v.url) };
  const same =
    index.available &&
    index.running === !!o.running &&
    index.pending === (o.pending ?? 0) &&
    Object.keys(entries).length === Object.keys(index.entries).length &&
    Object.entries(entries).every(([k, v]) => index.entries[k]?.url === v.url) &&
    (o.failed ?? []).length === index.failed.size &&
    index.broken === broken;
  if (same) return;
  index = { available: true, running: !!o.running, pending: Number(o.pending ?? 0), entries, failed: new Set(o.failed ?? []), broken };
  subs.forEach((f) => f());
}

async function call(method: 'GET' | 'POST', body?: unknown): Promise<void> {
  if (unsupported) return;
  try {
    const res = await fetch(`${BASE}/api/fx-thumbs${method === 'POST' ? '/want' : ''}`, {
      method,
      headers: headers(body !== undefined),
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 404 || res.status === 405 || res.status === 501) {
      unsupported = true; // an older server: cards keep their plain placeholder
      subs.forEach((f) => f());
      return;
    }
    if (res.ok) take(await res.json());
  } catch {
    /* offline: the next poll tries again */
  }
}

function refresh(): Promise<void> {
  inflight ??= call('GET').finally(() => (inflight = null));
  return inflight;
}

/** poll while a visible card waits for a loop the server is still making */
function schedulePoll() {
  if (timer || unsupported) return;
  const wanted = !index.broken && [...waiting.keys()].some((k) => !index.entries[k] && !index.failed.has(k));
  if (!wanted) return;
  timer = setTimeout(() => {
    timer = null;
    void refresh().then(schedulePoll);
  }, POLL_MS);
}

function flush() {
  flushTimer = null;
  const keys = [...queued];
  queued = new Set();
  if (!keys.length) return;
  void call('POST', { keys, ...(project ? { project } : {}) }).then(schedulePoll);
}

/** ask the server for these loops (only keys it does not have yet, batched) */
export function wantLoops(keys: string[], projectId?: string | null) {
  if (unsupported) return;
  if (projectId) project = projectId;
  for (const k of keys) {
    if (asked.has(k)) continue;
    asked.add(k);
    queued.add(k);
  }
  if (queued.size && !flushTimer) flushTimer = setTimeout(flush, 120);
}

function subscribe(fn: () => void) {
  subs.add(fn);
  if (!index.available) void refresh();
  return () => subs.delete(fn);
}

const snapshot = () => index;

/** the loop of `key`: ready (url), waiting (generating) or none (no loop will come: failed / not supported) */
export function useLoop(key: string | undefined, enabled: boolean): LoopState {
  const idx = useSyncExternalStore(subscribe, snapshot, snapshot);
  useEffect(() => {
    if (!key || !enabled || unsupported) return;
    waiting.set(key, (waiting.get(key) ?? 0) + 1);
    wantLoops([key]);
    schedulePoll();
    return () => {
      const n = (waiting.get(key) ?? 1) - 1;
      if (n <= 0) waiting.delete(key);
      else waiting.set(key, n);
    };
  }, [key, enabled]);
  useEffect(() => {
    if (key && enabled) schedulePoll();
  }, [idx, key, enabled]);
  if (!key || unsupported) return { kind: 'none' };
  const e = idx.entries[key];
  if (e) return { kind: 'ready', url: e.url };
  if (idx.failed.has(key) || idx.broken) return { kind: 'none' };
  return { kind: 'waiting' };
}

/** the library card of an effect: its defaults (titles carry their sample words) */
function sample(e: EffectSpec, defaults: (e: EffectSpec) => Record<string, unknown>): Clip {
  return { id: `lib:${e.name}`, track: e.track, fx: e.name, start: 0, end: e.default_duration ?? 3, enabled: true, ...defaults(e) } as Clip;
}

let prefetched = '';
/**
 * Every effect and preset of the catalog the live thumbnails can't draw, asked for once per catalog, so the server
 * makes them in the background before they are scrolled to.
 */
export function prefetchLoops(effects: EffectSpec[], defaults: (e: EffectSpec) => Record<string, unknown>, projectId: string | null) {
  if (unsupported || !effects.length) return;
  const sig = `${effects.length}:${effects.map((e) => e.name).join(',').length}:${projectId ?? ''}`;
  if (sig === prefetched) return;
  prefetched = sig;
  const keys: string[] = [];
  const presets: string[] = [];
  for (const e of effects) {
    const base = sample(e, defaults);
    if (!thumbLive(base)) keys.push(e.name);
    for (const p of presetsOf(e)) if (!thumbLive(applyPreset(base, p, e))) presets.push(`${e.name}__${p.id}`);
  }
  wantLoops([...keys, ...presets], projectId);
}
