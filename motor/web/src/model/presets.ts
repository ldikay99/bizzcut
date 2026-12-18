// Style presets (catalog `presets`, docs/CONTRACT.md): named param sets per effect. Applying one sets only the keys it
// lists (null = back to the effect's default) and never touches the clip's id, timing, lane or text; swapping the
// effect of a clip (e.g. Whip -> Dissolve, Orbit -> Timeline) keeps its timing, name, generic animation keys and content.
import type { Clip, EffectSpec, ParamSpec, ParamValue, StylePreset, TrackId, TrackKind } from '../api/types';
import { kindOf } from './tracks';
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

/** lanes whose effects a clip can be swapped between (titles and overlays trade places; the rest stay in their lane) */
const SWAP_LANES: Partial<Record<TrackKind, TrackKind[]>> = { overlay: ['overlay', 'text'], text: ['overlay', 'text'] };

/** kinds a clip on this row can be swapped between */
function swapLanes(track: TrackId): TrackKind[] {
  const k = kindOf(track) ?? 'overlay';
  return k === 'audio' || k === 'video' ? [] : (SWAP_LANES[k] ?? [k]);
}

/** UI-only key holding the content (words, images, times) of earlier effects of a swapped clip that its current
 *  effect has no param for, so swapping on brings it back (Orbit -> Timeline -> Carousel gets its images back). */
export const KEPT_KEY = '_kept';

/** params named like a common one but meaning something only that effect understands: they never carry over to
 *  another effect (a big number is not a headline, an app name is not a title) */
const OWN_MEANING = new Set([
  'glass-widgets:text', 'glass-widgets:title', 'glass-widgets:label', 'glass-widgets:sub', 'shortcut-rain:text', 'reel-frame:text',
  'lineup:text', 'lower-third:title', 'messages:title', 'profile-wall:label', 'headline-wall:label',
]);

/** what a content param means across effects: the same key and type, unless the param is the effect's own */
function contentRole(fx: string, p: ParamSpec): string {
  if (OWN_MEANING.has(`${fx}:${p.key}`)) return `${fx}:${p.key}`;
  return p.type === 'text' ? p.key : `${p.key}/${p.type}`;
}

function readKept(v: Clip[string]): Record<string, ParamValue> {
  if (typeof v !== 'string' || !v) return {};
  try {
    const o = JSON.parse(v) as unknown;
    if (!o || typeof o !== 'object' || Array.isArray(o)) return {};
    const out: Record<string, ParamValue> = {};
    for (const [k, x] of Object.entries(o as Record<string, unknown>)) if (typeof x === 'string' || typeof x === 'number') out[k] = x;
    return out;
  } catch {
    return {};
  }
}

/** "row::meta" lines read as plain rows by effects that have no meta column */
function adaptContent(v: ParamValue, from: ParamSpec | undefined, to: ParamSpec): ParamValue {
  if (typeof v !== 'string' || !from?.help?.includes('::') || to.help?.includes('::')) return v;
  return v
    .split('|')
    .map((line) => line.split('::')[0].trim())
    .join('|');
}

/** the row a swapped clip goes to: a row of the new effect's own kind when the clip sat on a row of the old effect's
 *  own kind (the original row of that kind here: the caller picks the row, see rows.ts rowForKind) */
function swapLane(clip: Clip, from: EffectSpec | undefined, to: EffectSpec): TrackId {
  const kind = kindOf(clip.track);
  if (to.track === kind || !swapLanes(clip.track).includes(to.track)) return clip.track;
  return !from || from.track === kind ? to.track : clip.track;
}

/**
 * The clip turned into another effect (one-click swap): id, timing, enabled, UI keys, generic opacity/fades, per-clip
 * sound and opacity keyframes are kept. Content (words, images, times) moves to the new effect's param of the same
 * meaning; what it has no param for is kept aside in `_kept` for a later swap; sample content (an effect's default)
 * and the old effect's style params are dropped, so the new one starts from its own defaults. A title or overlay in
 * its effect's own lane moves to the new effect's lane. Then the optional preset is applied.
 */
export function swapEffect(clip: Clip, from: EffectSpec | undefined, to: EffectSpec, preset?: StylePreset): Clip {
  const next: Clip = { id: clip.id, track: swapLane(clip, from, to), fx: to.name, start: clip.start, end: clip.end, enabled: clip.enabled };
  const pool = readKept(clip[KEPT_KEY]);
  const origin = new Map<string, ParamSpec>();
  for (const [k, v] of Object.entries(clip)) {
    if (k in next || k === KEPT_KEY || v === undefined) continue;
    if (isUiKey(k) || KEEP_ON_SWAP.has(k)) next[k] = v;
    else if (k === 'keyframes' && v && typeof v === 'object') {
      const op = (v as Record<string, unknown>).opacity;
      if (Array.isArray(op)) next.keyframes = { opacity: op as NonNullable<Clip['keyframes']>['opacity'] };
    } else if (v !== null && typeof v !== 'object' && v !== '') {
      const old = specParam(from, k);
      if (from && (!old || !CONTENT_TYPES.has(old.type))) continue; // a style param, or a leftover the old effect does not read
      if (old && sameValue(v, old.default ?? null, old.type)) continue; // its sample content
      const p = old ?? specParam(to, k);
      if (!p || !CONTENT_TYPES.has(p.type)) continue;
      const role = contentRole(from?.name ?? clip.fx, p);
      pool[role] = v;
      origin.set(role, p);
    }
  }
  for (const p of to.params) {
    if (!CONTENT_TYPES.has(p.type)) continue;
    const role = contentRole(to.name, p);
    if (!(role in pool)) continue;
    next[p.key] = adaptContent(pool[role], origin.get(role), p);
    delete pool[role];
  }
  if (Object.keys(pool).length) next[KEPT_KEY] = JSON.stringify(pool);
  return preset ? applyPreset(next, preset, to) : next;
}

/** History label: "Changed style of Hook to Pop / Sunset" */
export function styleLabel(clipName: string, presetLabel: string): string {
  return `Changed style of ${clipName} to ${presetLabel}`;
}

/** Effects a clip can be swapped to in place, by lane: the effects of its lane (transitions, camera moves, grade
 *  looks...); titles and overlays list both lanes. Catalog order, so the cards never move when the clip changes
 *  effect; the clip's own effect is listed even when the clip sits in another lane than its effect's. */
export function swapGroups(clip: Clip, effects: EffectSpec[]): { lane: TrackKind; items: EffectSpec[] }[] {
  const lanes = swapLanes(clip.track);
  const own = kindOf(clip.track) ?? 'overlay';
  const laneOf = (e: EffectSpec) => (e.name === clip.fx && !lanes.includes(e.track) ? own : e.track);
  return lanes.map((lane) => ({ lane, items: effects.filter((e) => laneOf(e) === lane) })).filter((g) => g.items.length > 0);
}

export function swapTargets(clip: Clip, effects: EffectSpec[]): EffectSpec[] {
  return swapGroups(clip, effects).flatMap((g) => g.items);
}

/** "Swap transition" / "Swap camera move" / ... for a lane; `from`: the clip's lane, when the section is another one */
export function swapTitle(track: string, from = track): string {
  if (track !== from) return track === 'text' ? 'Turn into a title' : 'Turn into an overlay';
  return track === 'transitions' ? 'Swap transition' : track === 'camera' ? 'Swap camera move' : track === 'grade' ? 'Swap look' : track === 'text' ? 'Swap title' : 'Swap effect';
}

export function isTransition(spec: EffectSpec | undefined): boolean {
  return !!spec && (spec.category === 'transition' || spec.track === 'transitions');
}
