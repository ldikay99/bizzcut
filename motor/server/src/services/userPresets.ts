// User presets: a clip's look saved under a name and reused like the catalog's style presets (apply_preset, the
// edit_clips "preset" op, swap_effect preset). Today they are stored per project (`<stem>.studio/presets.json`) and
// listed only to callers that reach that project; Phase 4 moves them to a per-user store - every caller goes through
// `presetStore` (PresetStore below) with the owner and the project, so swapping the store does not change the tools.
// A user preset never holds content (text, words, media, times): applying it restyles a clip, like a catalog preset.
import path from 'node:path';
import type { Catalog, Clip, EffectSpec, ProjectRef } from '../types.js';
import { HttpError } from '../types.js';
import { readJson, toJsonText, writeFileAtomic } from '../util/fsx.js';
import { didYouMean, findSpec, presetsOf, type Preset } from './fxcheck.js';
import { CLIP_KEYS, isUiKey } from './plan.js';
import type { Studio } from './studio.js';

export interface UserPreset extends Preset {
  fx: string;
  /** "Mine": shown after the catalog's groups */
  group: string;
  created: string;
  updated: string;
  /** where it lives today (project) - a per-user store answers "user" */
  scope: 'project' | 'user';
}

export interface PresetPlace {
  /** the tenant (scope.ts Actor.owner) */
  owner: string;
  project: ProjectRef;
}

/** Where user presets are kept. One implementation today (per project); a per-user store replaces it in Phase 4. */
export interface PresetStore {
  list(where: PresetPlace): Promise<UserPreset[]>;
  put(where: PresetPlace, preset: UserPreset): Promise<UserPreset>;
  remove(where: PresetPlace, id: string): Promise<boolean>;
}

const FILE = 'presets.json';
export const USER_GROUP = 'Mine';
/** user preset ids start with this, so they never collide with catalog ids */
export const USER_PREFIX = 'my-';

class ProjectPresetStore implements PresetStore {
  private file(where: PresetPlace) {
    return path.join(where.project.dir, FILE);
  }
  async list(where: PresetPlace): Promise<UserPreset[]> {
    const data = await readJson<{ items?: unknown }>(this.file(where)).catch(() => undefined);
    const items = Array.isArray(data?.items) ? data!.items : [];
    return items.filter(
      (p): p is UserPreset =>
        !!p && typeof p === 'object' && typeof (p as UserPreset).id === 'string' && typeof (p as UserPreset).fx === 'string' && !!(p as UserPreset).params && typeof (p as UserPreset).params === 'object',
    );
  }
  async put(where: PresetPlace, preset: UserPreset): Promise<UserPreset> {
    const all = (await this.list(where)).filter((p) => !(p.fx === preset.fx && p.id === preset.id));
    all.push(preset);
    await writeFileAtomic(this.file(where), toJsonText({ version: 1, items: all }));
    return preset;
  }
  async remove(where: PresetPlace, id: string): Promise<boolean> {
    const all = await this.list(where);
    const rest = all.filter((p) => p.id !== id);
    if (rest.length === all.length) return false;
    await writeFileAtomic(this.file(where), toJsonText({ version: 1, items: rest }));
    return true;
  }
}

export let presetStore: PresetStore = new ProjectPresetStore();
/** Swap the store (a per-user store, tests). */
export function setPresetStore(s: PresetStore): void {
  presetStore = s;
}

const CONTENT_TYPES = new Set(['text', 'words', 'media', 'time']);
/** generic keys a look carries (fades and sounds are timing, not look) */
const GENERIC_LOOK = ['opacity'];

const slug = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);

/** Look params of an effect: style params (catalog role "style", else not content), optionally position too. */
export function lookKeys(spec: EffectSpec | undefined, opts: { position?: boolean } = {}): string[] {
  const out: string[] = [];
  for (const p of spec?.params ?? []) {
    const role = typeof p.role === 'string' ? p.role : null;
    if (role) {
      if (role === 'style' || (opts.position && role === 'position')) out.push(p.key);
    } else if (!CONTENT_TYPES.has(p.type)) out.push(p.key);
  }
  return [...out, ...GENERIC_LOOK];
}

export interface SaveRequest {
  clipId: string;
  name: string;
  /** exactly these params (default: the look params of the effect) */
  keys?: string[];
  /** also save the position (x, y, pos, anchor...) */
  include_position?: boolean;
  /** true (default): look params the clip leaves at the default are saved as "back to the default" (null), so the
   *  preset reproduces the look exactly; false: only the params set on the clip */
  exact?: boolean;
  /** overwrite a preset of the same name */
  replace?: boolean;
}

/** Save a clip's look as a user preset of its effect. */
export async function saveUserPreset(studio: Studio, owner: string, id: string, req: SaveRequest) {
  const ref = await studio.projects.resolve(id);
  const plan = await studio.projects.readPlan(ref);
  const clip = plan.effects.find((c) => c.id === req.clipId);
  if (!clip) {
    const near = didYouMean(req.clipId, plan.effects.map((c) => c.id));
    throw new HttpError(404, `clip ${req.clipId} not found${near.length ? ` - did you mean ${near.join(' or ')}?` : ''} (get_plan lists clip ids)`);
  }
  const name = typeof req.name === 'string' ? req.name.trim().replace(/\s+/g, ' ') : '';
  if (!name || name.length > 60) throw new HttpError(400, 'name must be 1 to 60 characters, e.g. "Brand title"');
  const sl = slug(name);
  if (!sl) throw new HttpError(400, 'name needs at least one letter or digit');
  const catalog = await studio.catalog.get().catch(() => null);
  const { spec } = catalog ? findSpec(catalog, clip.fx) : { spec: undefined };
  const look = lookKeys(spec, { position: req.include_position });
  let keys: string[];
  if (req.keys?.length) {
    const known = new Set([...(spec?.params ?? []).map((p) => p.key), ...GENERIC_LOOK]);
    const bad = req.keys.filter((k) => CLIP_KEYS.has(k) || isUiKey(k) || k === 'keyframes' || (spec && !known.has(k)));
    if (bad.length) throw new HttpError(400, `cannot save ${bad.map((k) => `"${k}"`).join(', ')} in a preset`, { hint: `params of ${clip.fx}: ${[...known].join(', ')}` });
    const content = req.keys.filter((k) => CONTENT_TYPES.has(String(spec?.params.find((p) => p.key === k)?.type)));
    if (content.length) throw new HttpError(400, `${content.join(', ')} ${content.length === 1 ? 'is' : 'are'} content (text, words, media, times): presets only restyle a clip`);
    keys = req.keys;
  } else keys = look;
  const params: Record<string, unknown> = {};
  for (const k of keys) {
    const v = (clip as Clip)[k];
    if (v !== undefined && v !== null) params[k] = v;
    else if (req.exact !== false) params[k] = null;
  }
  if (!Object.values(params).some((v) => v !== null)) {
    throw new HttpError(400, `clip ${clip.id} has no look params set (every one is at its default): change its style first, or pass keys`, { hint: `look params of ${clip.fx}: ${look.join(', ')}` });
  }
  const where = { owner, project: ref };
  const presetId = `${USER_PREFIX}${sl}`;
  const existing = (await presetStore.list(where)).find((p) => p.fx === clip.fx && p.id === presetId);
  if (existing && !req.replace) throw new HttpError(409, `a preset "${existing.label}" of ${clip.fx} already exists: replace: true overwrites it, or pick another name`);
  if (presetsOf(spec).some((p) => p.id === presetId)) throw new HttpError(409, `"${presetId}" is a catalog preset id: pick another name`);
  const now = new Date().toISOString();
  const preset: UserPreset = { id: presetId, label: name, group: USER_GROUP, fx: clip.fx, params, created: existing?.created ?? now, updated: now, scope: 'project' };
  await presetStore.put(where, preset);
  return { preset, replaced: !!existing, use: `apply_preset {clipId, preset: "${presetId}"} on any ${clip.fx} clip of this project (also the edit_clips "preset" op and swap_effect preset)` };
}

export async function listUserPresets(studio: Studio, owner: string, id: string, fx?: string) {
  const ref = await studio.projects.resolve(id);
  const all = await presetStore.list({ owner, project: ref });
  const list = fx ? all.filter((p) => p.fx === fx) : all;
  return { scope: 'project', presets: list, count: list.length };
}

export async function deleteUserPreset(studio: Studio, owner: string, id: string, presetId: string) {
  const ref = await studio.projects.resolve(id);
  const where = { owner, project: ref };
  if (!(await presetStore.remove(where, presetId))) {
    const ids = (await presetStore.list(where)).map((p) => p.id);
    const near = didYouMean(presetId, ids);
    throw new HttpError(404, `no user preset "${presetId}"${near.length ? ` - did you mean ${near.join(' or ')}?` : ''}`, { hint: ids.length ? `user presets: ${ids.join(', ')}` : 'this project has no user presets (save_preset makes one)' });
  }
  return { deleted: presetId };
}

/** The catalog with the project's user presets added to their effects (group "Mine"), for the edit checks. */
export async function withUserPresets(catalog: Catalog, ref: ProjectRef, owner: string): Promise<Catalog> {
  const mine = await presetStore.list({ owner, project: ref }).catch(() => [] as UserPreset[]);
  if (!mine.length) return catalog;
  const byFx = new Map<string, UserPreset[]>();
  for (const p of mine) byFx.set(p.fx, [...(byFx.get(p.fx) ?? []), p]);
  return {
    ...catalog,
    effects: catalog.effects.map((e) => {
      const extra = byFx.get(e.name);
      return extra ? { ...e, presets: [...presetsOf(e), ...extra.map(({ id, label, group, params }) => ({ id, label, group, params }))] } : e;
    }),
  };
}
