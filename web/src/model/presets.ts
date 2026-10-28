// Style presets (catalog `presets`, docs/CONTRACT.md): named param sets per effect. Applying one sets only the keys it
// lists (null = back to the effect's default) and never touches the clip's id, timing, lane or text; swapping the
// effect of a clip (e.g. Whip -> Dissolve) keeps its timing, name, generic animation keys and content params.
import type { Clip, EffectSpec, ParamSpec, ParamValue, StylePreset } from '../api/types';
import { CLIP_KEYS, isUiKey } from '../api/types';

/** Section order in the Styles panel (unknown groups go last, in catalog order). */
export const GROUP_ORDER = ['Looks', 'Animations', 'Styles', 'Shapes', 'Drawings', 'Directions', 'Colours', 'Fonts', 'Sizes', 'Layout', 'Labels'];

/** Params a preset may never set (content and timing belong to the clip). */
const CONTENT_TYPES = new Set(['text', 'words', 'media', 'time', 'comments']);
/** ...except these labels, which are part of a look (the app name of a message stack). */
const CONTENT_OK = new Set(['messages:title']);
/** keys a swapped effect keeps besides its content params */
const KEEP_ON_SWAP = new Set(['opacity', 'fade_in', 'fade_out', 'sfx', 'sfx_gain']);

/** The presets of an effect, defensively parsed (AI-written or older catalogs may hold anything). */
export function presetsOf(spec: EffectSpec | undefined): StylePreset[] {
  const raw = (spec as { presets?: unknown } | undefined)?.presets;
  if (!Array.isArray(raw)) return [];
  const out: StylePreset[] = [];
  const seen = new Set<string>();
  for (const r of raw) {
    if (!r || typeof r !== 'object') continue;
    const o = r as Record<string, unknown>;
    if (typeof o.id !== 'string' || !o.id || seen.has(o.id) || !o.params || typeof o.params !== 'object') continue;
    const params: Record<string, ParamValue> = {};
    for (const [k, v] of Object.entries(o.params as Record<string, unknown>)) {
      if ((CLIP_KEYS as readonly string[]).includes(k) || isUiKey(k)) continue;
      if (v === null || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') params[k] = v;
    }
    if (!Object.keys(params).length) continue;
    seen.add(o.id);
    out.push({ id: o.id, label: typeof o.label === 'string' && o.label ? o.label : o.id, group: typeof o.group === 'string' && o.group ? o.group : 'Styles', params });
  }
  return out;
}

export interface PresetGroup {
  group: string;
  items: StylePreset[];
}

export function groupPresets(list: StylePreset[]): PresetGroup[] {
  const m = new Map<string, StylePreset[]>();
  for (const p of list) {
    if (!m.has(p.group)) m.set(p.group, []);
    m.get(p.group)!.push(p);
  }
  const rank = (g: string) => {
    const i = GROUP_ORDER.indexOf(g);
    return i < 0 ? GROUP_ORDER.length : i;
  };
  return [...m.entries()].map(([group, items]) => ({ group, items })).sort((a, b) => rank(a.group) - rank(b.group));
}

function specParam(spec: EffectSpec | undefined, key: string): ParamSpec | undefined {
  return spec?.params.find((p) => p.key === key);
}

/** what the effect sees for `key`: the clip's value, else the spec default ('' and null count as unset) */
function effective(clip: Clip, key: string, spec: EffectSpec | undefined): ParamValue {
  const v = clip[key];
  if (v !== undefined && v !== null && v !== '' && typeof v !== 'object') return v as ParamValue;
  const d = specParam(spec, key)?.default;
  return d === undefined || d === '' ? null : d;
}

const truthy = (v: ParamValue) => (typeof v === 'boolean' ? v : !['0', '', 'false', 'no', 'off', 'none', 'null'].includes(String(v ?? '').trim().toLowerCase()));

/** two param values the effect reads the same way */
export function sameValue(a: ParamValue, b: ParamValue, type?: string): boolean {
  const unset = (v: ParamValue) => v === null || v === undefined || v === '';
  if (unset(a) || unset(b)) return unset(a) && unset(b);
  if (type === 'bool' || typeof a === 'boolean' || typeof b === 'boolean') return truthy(a) === truthy(b);
  const na = Number(a);
  const nb = Number(b);
  if ((type === 'int' || type === 'float' || typeof a === 'number' || typeof b === 'number') && Number.isFinite(na) && Number.isFinite(nb)) return Math.abs(na - nb) < 1e-6;
  if (type === 'color') return String(a).replace(/^#/, '').toLowerCase() === String(b).replace(/^#/, '').toLowerCase();
  return String(a) === String(b);
}

/** the clip already looks like this preset (every key it sets has that value) */
export function presetMatches(clip: Clip, preset: StylePreset, spec: EffectSpec | undefined): boolean {
  for (const [k, v] of Object.entries(preset.params)) {
    const p = specParam(spec, k);
    const want = v === null ? (p?.default ?? null) : v;
    if (!sameValue(effective(clip, k, spec), want === undefined ? null : want, p?.type)) return false;
  }
  return true;
}

/** a key a preset is allowed to set on this effect */
export function presetMaySet(fx: string, key: string, spec: EffectSpec | undefined): boolean {
  if ((CLIP_KEYS as readonly string[]).includes(key) || isUiKey(key) || key === 'keyframes') return false;
  const p = specParam(spec, key);
  return !p || !CONTENT_TYPES.has(p.type) || CONTENT_OK.has(`${fx}:${key}`);
}

/**
 * The clip with the preset applied: its keys set (null removes the key: back to the default), keyframe tracks of
 * those keys dropped (they would override the new value). Same object when nothing changes.
 */
export function applyPreset(clip: Clip, preset: StylePreset, spec?: EffectSpec): Clip {
  const next: Clip = { ...clip };
  let changed = false;
  const keys = clip.keyframes && typeof clip.keyframes === 'object' ? { ...clip.keyframes } : null;
  for (const [k, v] of Object.entries(preset.params)) {
    if (!presetMaySet(clip.fx, k, spec)) continue;
    if (v === null) {
      if (k in next) {
        delete next[k];
        changed = true;
      }
    } else if (next[k] !== v) {
      next[k] = v;
      changed = true;
    }
    if (keys && k in keys) {
      delete keys[k];
      changed = true;
    }
  }
  if (keys) {
    if (Object.keys(keys).length) next.keyframes = keys;
    else delete next.keyframes;
  }
  return changed ? next : clip;
}

/**
 * The clip turned into another effect (swap transition): id, lane, timing, enabled, UI keys, generic opacity/fades,
 * per-clip sound and the content params the new effect also has (e.g. the cut time `at`) are kept; the old effect's
 * style params are dropped so the new one starts from its own defaults; then the optional preset is applied.
 */
export function swapEffect(clip: Clip, from: EffectSpec | undefined, to: EffectSpec, preset?: StylePreset): Clip {
  const next: Clip = { id: clip.id, track: clip.track, fx: to.name, start: clip.start, end: clip.end, enabled: clip.enabled };
  const toKeys = new Map(to.params.map((p) => [p.key, p]));
  for (const [k, v] of Object.entries(clip)) {
    if (k in next || v === undefined) continue;
    if (isUiKey(k) || KEEP_ON_SWAP.has(k)) next[k] = v;
    else if (k === 'keyframes' && v && typeof v === 'object') {
      const op = (v as Record<string, unknown>).opacity;
      if (Array.isArray(op)) next.keyframes = { opacity: op as NonNullable<Clip['keyframes']>['opacity'] };
    } else {
      const p = toKeys.get(k);
      const old = specParam(from, k);
      if (p && CONTENT_TYPES.has(p.type) && (!old || old.type === p.type)) next[k] = v;
    }
  }
  return preset ? applyPreset(next, preset, to) : next;
}

/** History label: "Changed style of Hook to Pop / Sunset" */
export function styleLabel(clipName: string, presetLabel: string): string {
  return `Changed style of ${clipName} to ${presetLabel}`;
}

/** Effects a clip can be swapped to in place: the ones that live in its lane (transitions, camera moves, grade
 *  looks, overlays, text...), the clip's own effect first. */
export function swapTargets(clip: Clip, effects: EffectSpec[]): EffectSpec[] {
  const list = effects.filter((e) => e.track === clip.track && e.track !== 'audio');
  const own = list.findIndex((e) => e.name === clip.fx);
  if (own > 0) list.unshift(...list.splice(own, 1));
  return list;
}

/** "Swap transition" / "Swap camera move" / ... for a lane */
export function swapTitle(track: string): string {
  return track === 'transitions' ? 'Swap transition' : track === 'camera' ? 'Swap camera move' : track === 'grade' ? 'Swap look' : track === 'text' ? 'Swap title' : 'Swap effect';
}

export function isTransition(spec: EffectSpec | undefined): boolean {
  return !!spec && (spec.category === 'transition' || spec.track === 'transitions');
}
