import type { Clip, EffectSpec, ParamSpec, ParamValue, Plan, TrackId, Word } from '../api/types';
import { CLIP_KEYS, GENERIC_KEYS, isUiKey } from '../api/types';
import { trackForFx } from './tracks';
import { defaultRow, normalizeTracks, resolveTrack } from './rows';
import { r4 } from './time';

const KNOWN = new Set<string>(CLIP_KEYS);

function fnv1a(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

let counter = 0;
/** A new unique clip id (c_xxxxxx). */
export function newClipId(taken?: Set<string>): string {
  for (;;) {
    counter = (counter + 1) % 0xffffff;
    const rnd = Math.floor(Math.random() * 0xffffff) ^ (Date.now() & 0xfff) ^ counter;
    const id = `c_${(rnd >>> 0).toString(16).padStart(6, '0').slice(-6)}`;
    if (!taken || !taken.has(id)) {
      taken?.add(id);
      return id;
    }
  }
}

function num(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v) : NaN;
  return Number.isFinite(n) ? n : fallback;
}

function bool(v: unknown, fallback = true): boolean {
  if (v === undefined || v === null) return fallback;
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0;
  const s = String(v).trim().toLowerCase();
  return !(s === '' || s === '0' || s === 'false' || s === 'no' || s === 'off');
}

/**
 * Normalise a plan read from the server, a file or the AI: every clip gets an id, a lane, numeric times and
 * `enabled`. Clips without an id get a deterministic one (same file -> same ids), so repeated reads of an
 * id-less plan line up for merging.
 */
export function normalizePlan(raw: unknown, catalog?: Map<string, EffectSpec>): Plan {
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const list = Array.isArray(src.effects) ? src.effects : Array.isArray(raw) ? (raw as unknown[]) : [];
  const taken = new Set<string>();
  const seen = new Map<string, number>();
  const effects: Clip[] = [];
  const tracks = normalizeTracks(src.tracks);
  // rows as declared (clips on `video` go to the lowest declared video row)
  const rowsPlan = { version: 2, effects: [], ...(tracks ? { tracks } : {}) } as Plan;
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const d = item as Record<string, unknown>;
    const fx = String(d.fx ?? '').trim();
    if (!fx) continue;
    const start = r4(num(d.start, 0));
    const end = r4(Math.max(start, num(d.end, start + 1)));
    let id = typeof d.id === 'string' && d.id ? d.id : '';
    if (!id || taken.has(id)) {
      const sig = `${fx}|${start}|${end}`;
      const n = seen.get(sig) ?? 0;
      seen.set(sig, n + 1);
      id = `c_${fnv1a(`${sig}|${n}`).slice(0, 6)}`;
      while (taken.has(id)) id = `c_${fnv1a(id).slice(0, 6)}`;
    }
    taken.add(id);
    const track: TrackId = resolveTrack(rowsPlan, d.track) ?? defaultRow(rowsPlan, trackForFx(fx, catalog));
    const clip: Clip = { id, track, fx, start, end, enabled: bool(d.enabled, true) };
    for (const [k, v] of Object.entries(d)) {
      if (KNOWN.has(k) || v === undefined) continue;
      clip[k] = v as ParamValue;
    }
    effects.push(clip);
  }
  const out: Plan = { ...(src as Record<string, unknown>), version: 2, effects } as Plan;
  if (tracks) out.tracks = tracks;
  if (Array.isArray(raw)) return { version: 2, effects };
  return out;
}

/** Plan as written to disk: stable key order, no undefined, empty labels dropped. */
export function serializePlan(plan: Plan): Plan {
  const effects = plan.effects.map((c) => {
    const o: Record<string, unknown> = { id: c.id, track: c.track, fx: c.fx, start: r4(c.start), end: r4(c.end), enabled: c.enabled };
    // UI-only keys first (an empty name is dropped), then effect params
    for (const [k, v] of Object.entries(c)) {
      if (KNOWN.has(k) || v === undefined || !isUiKey(k)) continue;
      if (k === '_label' && !v) continue;
      o[k] = v;
    }
    for (const [k, v] of Object.entries(c)) {
      if (KNOWN.has(k) || v === undefined || isUiKey(k)) continue;
      o[k] = v;
    }
    return o as Clip;
  });
  const out: Record<string, unknown> = { version: 2 };
  for (const [k, v] of Object.entries(plan)) {
    if (k === 'effects' || k === 'version' || v === undefined) continue;
    out[k] = v;
  }
  out.effects = effects;
  return out as Plan;
}

function canonValue(v: unknown): unknown {
  if (typeof v === 'string') {
    const t = v.trim();
    if (t !== '' && /^-?\d+(\.\d+)?$/.test(t)) return r4(Number(t));
    return v;
  }
  if (typeof v === 'number') return r4(v);
  if (Array.isArray(v)) return v.map(canonValue);
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const k of Object.keys(v as object).sort()) {
      const x = (v as Record<string, unknown>)[k];
      if (x !== undefined) o[k] = canonValue(x);
    }
    return o;
  }
  return v;
}

/** Order-insensitive, type-tolerant fingerprint ("1.3" == 1.3) used to recognise echoes of our own saves. */
export function canonical(x: unknown): string {
  return JSON.stringify(canonValue(x));
}

export function samePlan(a: Plan, b: Plan): boolean {
  return canonical(serializePlan(a)) === canonical(serializePlan(b));
}

export function sameWords(a: Word[], b: Word[]): boolean {
  return canonical(a) === canonical(b);
}

export function normalizeWords(raw: unknown): Word[] {
  if (!Array.isArray(raw)) return [];
  const out: Word[] = [];
  for (const w of raw) {
    if (!w || typeof w !== 'object') continue;
    const d = w as Record<string, unknown>;
    const s = num(d.s ?? d.start, NaN);
    const e = num(d.e ?? d.end, NaN);
    if (!Number.isFinite(s) || !Number.isFinite(e)) continue;
    out.push({ w: String(d.w ?? d.word ?? ''), s, e });
  }
  return out;
}

const GENERIC = new Set<string>(GENERIC_KEYS);

/** Effect params of a clip (everything except reserved, generic animation and UI-only "_" keys). */
export function clipParams(c: Clip): Record<string, ParamValue> {
  const o: Record<string, ParamValue> = {};
  for (const [k, v] of Object.entries(c)) {
    if (KNOWN.has(k) || GENERIC.has(k) || isUiKey(k) || v === undefined) continue;
    if (v !== null && typeof v === 'object') continue;
    o[k] = v;
  }
  return o;
}

/** A clip value as a plain param value (objects such as keyframes are not params). */
export function paramValue(v: Clip[string]): ParamValue | undefined {
  return v !== null && typeof v === 'object' ? undefined : v;
}

/** Name shown for a clip: its `_label`, else the effect's label, else the effect name. */
export function clipName(c: Clip, spec?: EffectSpec): string {
  return (typeof c._label === 'string' && c._label) || spec?.label || c.fx;
}

export function specParam(spec: EffectSpec | undefined, key: string): ParamSpec | undefined {
  return spec?.params.find((p) => p.key === key);
}

/** Params holding absolute edit times: they move with the clip. */
export function timeParamKeys(spec: EffectSpec | undefined): string[] {
  return spec ? spec.params.filter((p) => p.type === 'time').map((p) => p.key) : [];
}

/** Shift a time-param value ("35.7" or "9.39|10.63") by delta seconds; non-numbers are kept. */
export function shiftTimeValue(v: ParamValue | undefined, delta: number): ParamValue | undefined {
  if (v === undefined || v === null || v === '' || typeof v === 'boolean') return v;
  if (typeof v === 'number') return r4(v + delta);
  const parts = String(v).split('|');
  const shifted = parts.map((p) => {
    const t = p.trim();
    if (t === '' || !Number.isFinite(Number(t))) return p;
    return String(r4(Number(t) + delta));
  });
  return shifted.join('|');
}

/** Offset a clip in time, including its time params. */
export function shiftClip(c: Clip, delta: number, spec: EffectSpec | undefined): Clip {
  if (delta === 0) return c;
  const out: Clip = { ...c, start: r4(c.start + delta), end: r4(c.end + delta) };
  for (const k of timeParamKeys(spec)) {
    if (k in out) out[k] = shiftTimeValue(paramValue(out[k]), delta);
  }
  return out;
}

/** Defaults for a new clip of an effect (params whose default is meaningful). */
export function defaultParams(spec: EffectSpec | undefined): Record<string, ParamValue> {
  const o: Record<string, ParamValue> = {};
  if (!spec) return o;
  for (const p of spec.params) {
    if (p.default === undefined || p.default === null || p.default === '') continue;
    if (p.type === 'time') continue;
    o[p.key] = p.type === 'bool' ? (p.default ? '1' : '0') : p.default;
  }
  return o;
}

export function planEnd(plan: Plan): number {
  let m = 0;
  for (const c of plan.effects) if (c.end > m) m = c.end;
  return m;
}
