// Scene sounds: the moments a scene template marks with S(event, t, opts) become sound events with exact times.
//  - the event vocabulary is the engine's (<repo>/studio/sound/events.json: events, aliases), read and cached here;
//  - a built scene's events are computed WITHOUT a browser: the template's scene.js runs in a Node vm against a stub
//    of the DOM / GSAP (every property and call is the same inert proxy) with the real params, colours, T and A of the
//    runtime (scenes/kit/runtime.js boot), and an S that records. Nothing is drawn, nothing leaves the server but the list;
//  - scene_sound attaches such a list to a placed media clip (clip param `scene_sounds`, compact JSON, t = seconds of
//    the clip's file): the engine mixes them as that take's sound effects.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { HttpError } from '../types.js';
import { readJson, statOrNull } from '../util/fsx.js';
import { applyEdits } from './assist.js';
import { didYouMean } from './fxcheck.js';
import { assertInScope, realInside, type Actor } from './scope.js';
import type { Studio } from './studio.js';

export interface SoundEvent {
  /** seconds: local scene time = time in the rendered file */
  t: number;
  event: string;
  gain_db?: number;
  pan?: number;
  dur?: number;
  serie?: boolean;
}

export interface SoundVocab {
  events: Set<string>;
  aliases: Map<string, string>;
}

/** Names of private pack sounds (and of packs): `pack:<sound>` names a sound of the project's active pack. */
export const SOUND_NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/;
/** events of one scene_sound call */
export const MAX_SCENE_SOUNDS = 400;
/** the stub run of a template */
const SIM_TIMEOUT_MS = 500;
/** longest event a template or a client may give (typing runs, risers) */
const MAX_EVENT_DUR = 30;
/** a scene's file is at most this long (SCENE_MAX_SECONDS, with room for any media file) */
const MAX_FILE_T = 3600;

const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x));
const r4 = (x: number) => Math.round(x * 10000) / 10000;

// ---------------------------------------------------------------------------------------------------------------
// vocabulary
// ---------------------------------------------------------------------------------------------------------------

let vocabCache: { file: string; mtime: number; vocab: SoundVocab } | null = null;

/** The engine's sound events (studio/sound/events.json), cached until the file changes; null when it is missing. */
export async function loadSoundVocab(repoRoot: string): Promise<SoundVocab | null> {
  const file = path.join(repoRoot, 'studio', 'sound', 'events.json');
  const st = await statOrNull(file);
  if (!st) return null;
  if (vocabCache && vocabCache.file === file && vocabCache.mtime === st.mtimeMs) return vocabCache.vocab;
  const raw = await readJson<{ events?: Record<string, unknown>; aliases?: Record<string, unknown> }>(file).catch(() => undefined);
  if (!raw || typeof raw.events !== 'object' || !raw.events) return null;
  const events = new Set(Object.keys(raw.events));
  const aliases = new Map<string, string>();
  for (const [a, to] of Object.entries(raw.aliases ?? {})) if (typeof to === 'string' && events.has(to)) aliases.set(a, to);
  const vocab = { events, aliases };
  vocabCache = { file, mtime: st.mtimeMs, vocab };
  return vocab;
}

/** The canonical event name of `name` (an event, an alias, or `pack:<sound>`), or null. */
export function canonicalEvent(vocab: SoundVocab, name: unknown): string | null {
  if (typeof name !== 'string') return null;
  const n = name.trim();
  if (vocab.events.has(n)) return n;
  const a = vocab.aliases.get(n);
  if (a) return a;
  if (n.startsWith('pack:') && SOUND_NAME.test(n.slice(5))) return n;
  return null;
}

/**
 * A list of sound events, cleaned: t clamped to [0, maxT] and rounded to 0.1 ms, events by their canonical name, only
 * the known option keys (gain_db -24..+6, pan -1..1, dur, serie), sorted by t. Unknown events are dropped with a
 * problem each; `strict` turns problems into a 400 instead (a list a client gave).
 */
export function cleanSounds(list: unknown, vocab: SoundVocab, opts: { maxT: number; strict?: boolean; what?: string }): { sounds: SoundEvent[]; problems: string[] } {
  const what = opts.what ?? 'sounds';
  if (!Array.isArray(list)) {
    if (opts.strict) throw new HttpError(400, `${what} must be a list of {t, event, gain_db?, pan?, dur?, serie?}`);
    return { sounds: [], problems: [`${what} is not a list`] };
  }
  if (opts.strict && list.length > MAX_SCENE_SOUNDS) throw new HttpError(400, `${what}: at most ${MAX_SCENE_SOUNDS} events (got ${list.length})`);
  const problems: string[] = [];
  const out: SoundEvent[] = [];
  const known = [...vocab.events, ...vocab.aliases.keys()];
  list.forEach((raw, i) => {
    const o = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
    if (!o) return void problems.push(`${what}[${i}]: an event is {t, event, ...}`);
    const ev = canonicalEvent(vocab, o.event);
    if (!ev) {
      const near = typeof o.event === 'string' ? didYouMean(o.event, known) : [];
      return void problems.push(`${what}[${i}]: unknown sound event ${JSON.stringify(o.event)}${near.length ? ` (did you mean ${near.map((x) => `"${x}"`).join(', ')}?)` : ''}`);
    }
    const t = typeof o.t === 'number' ? o.t : typeof o.t === 'string' && o.t.trim() ? Number(o.t) : NaN;
    if (!Number.isFinite(t) || (opts.strict && t < 0)) return void problems.push(`${what}[${i}]: t must be seconds >= 0`);
    const e: SoundEvent = { t: r4(clamp(t, 0, opts.maxT)), event: ev };
    const n = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : typeof v === 'string' && v.trim() && Number.isFinite(Number(v)) ? Number(v) : undefined);
    const g = n(o.gain_db);
    if (g !== undefined) e.gain_db = Math.round(clamp(g, -24, 6) * 100) / 100;
    const p = n(o.pan);
    if (p !== undefined) e.pan = Math.round(clamp(p, -1, 1) * 1000) / 1000;
    const d = n(o.dur);
    if (d !== undefined && d > 0) e.dur = r4(clamp(d, 0.05, MAX_EVENT_DUR));
    if (o.serie === true || o.serie === '1' || o.serie === 1) e.serie = true;
    out.push(e);
  });
  if (opts.strict && problems.length) throw new HttpError(400, `${problems.length} problem${problems.length > 1 ? 's' : ''} with ${what}, nothing was saved:\n${problems.join('\n')}`, { errors: problems });
  out.sort((a, b) => a.t - b.t);
  return { sounds: out, problems };
}

// ---------------------------------------------------------------------------------------------------------------
// the stub run of a template
// ---------------------------------------------------------------------------------------------------------------

/** One inert value for the whole DOM / GSAP surface: every property and call gives it back, it iterates as empty,
 *  reads as 0 or '' and takes any assignment. */
function inert(): unknown {
  // an arrow function: callable, and no non-configurable own keys (so ownKeys can answer nothing)
  const target = () => undefined;
  let self: unknown;
  const empty = function* () {
    /* nothing */
  };
  const handler: ProxyHandler<typeof target> = {
    get(_t, k) {
      if (k === Symbol.iterator) return empty;
      if (k === Symbol.toPrimitive) return (hint: string) => (hint === 'string' ? '' : 0);
      if (typeof k === 'symbol' || k === 'then') return undefined;
      if (k === 'length') return 0;
      if (k === 'toString') return () => '';
      if (k === 'valueOf') return () => 0;
      return self;
    },
    set: () => true,
    has: () => false,
    deleteProperty: () => true,
    defineProperty: () => true,
    ownKeys: () => [],
    getOwnPropertyDescriptor: () => undefined,
    apply: () => self,
  };
  self = new Proxy(target, handler);
  return self;
}

export interface SceneSoundInput {
  /** the template's scene.js: an arrow function expression taking the build api */
  source: string;
  /** the sources of the kit parts the template declares (scenes/kit/parts/<name>.js): each calls SceneKit.part(name,
   *  factory) and the factories get the same api, so the sounds a part marks (a tap, a sent message) are counted too */
  parts?: string[];
  spec: { base?: number; beats?: number[]; design?: [number, number] };
  /** checked params as the runtime gets them (with beats) */
  params: Record<string, unknown>;
  colors: Record<string, unknown>;
  /** seconds */
  duration: number;
}

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

/**
 * The sound events a template marks for these params, without a browser: its build runs once in a vm (500 ms at most)
 * with the runtime's own T and A. A template that throws or loops gives no events and a warning, never a failed build.
 */
export function sceneSounds(input: SceneSoundInput, vocab: SoundVocab | null): { sounds: SoundEvent[]; warnings: string[] } {
  if (!vocab) return { sounds: [], warnings: ['sounds: the sound event list of the engine is missing (studio/sound/events.json): no sound events'] };
  const dur = input.duration;
  const base = input.spec.base || dur;
  const T = (s: number) => (s * dur) / base;
  const B0 = input.spec.beats || [];
  const params = JSON.parse(JSON.stringify(input.params ?? {})) as Record<string, unknown>;
  const beats = (Array.isArray(params.beats) ? (params.beats as number[]) : null) || B0.map(T);
  const A = (i: number, s: number) => Math.max(0, Math.min(dur, beats[i]! + (s - B0[i]!)));
  const recorded: unknown[] = [];
  const S = (event: unknown, t: unknown, opts?: unknown) => {
    if (recorded.length < 5000) recorded.push({ ...(opts && typeof opts === 'object' && !Array.isArray(opts) ? (opts as object) : {}), t, event });
  };
  const x = inert();
  const [DW, DH] = input.spec.design || [1080, 1920];
  // the colour and fit helpers of the runtime (textOn / readable / fill / mix / contrast / fit / scaleText) only shape colours and
  // font sizes: plain stand-ins here
  const api: Record<string, unknown> = {
    root: x, tl: x, el: x, icon: x, drawLine: x, rgba: x, esc, P: params, C: JSON.parse(JSON.stringify(input.colors ?? {})), T, A, S, dur, W: DW, H: DH, gsap: x, $: x,
    textOn: () => '#ffffff', readable: (c: unknown) => c, fill: (c: unknown) => ({ fg: '#ffffff', edge: c, bg: c }), mix: (a: unknown) => a, contrast: () => 21, fit: () => 1, scaleText: () => undefined, emoji: x, emojiIn: x,
  };
  const quiet = { log() {}, warn() {}, error() {}, info() {}, debug() {} };
  const ctx = vm.createContext({ document: x, window: x, gsap: x, getComputedStyle: x, requestAnimationFrame: x, location: x, navigator: x, performance: x, console: quiet, __api: api });
  // the parts are built like the runtime does (one factory per part, given the same api), then the template, then the
  // parts' end-of-build work; their S() calls land in the same list
  const parts = (input.parts ?? []).join('\n');
  const run = `const SceneKit = { part: (n, f) => { __factories[n] = f; } }; const __factories = {};\n${parts}\n` +
    `__api.parts = {}; for (const n of Object.keys(__factories)) __api.parts[n] = __factories[n](__api);\n(${input.source})(__api);\n` +
    `for (const p of Object.values(__api.parts)) if (p && typeof p.finish === 'function') p.finish();`;
  try {
    vm.runInContext(`(() => {${run}})();`, ctx, { timeout: SIM_TIMEOUT_MS, filename: 'scene.js' });
  } catch (err) {
    const why = /timed out/i.test(String((err as Error)?.message)) ? 'it took too long' : 'it failed without a browser';
    return { sounds: [], warnings: [`sounds: the scene's sound events could not be computed (${why}): no sound events`] };
  }
  const { sounds, problems } = cleanSounds(recorded, vocab, { maxT: dur, what: 'scene sounds' });
  return { sounds, warnings: problems.length ? [`sounds: ${problems.length} event${problems.length > 1 ? 's' : ''} dropped (${problems.slice(0, 3).join('; ')})`] : [] };
}

// ---------------------------------------------------------------------------------------------------------------
// stored lists and scene_sound
// ---------------------------------------------------------------------------------------------------------------

/** `<project>/scenes/<name>.sounds.json` of a build name (the `scene` build_scene returns); 400 for anything else. */
export function sceneSoundsFile(projectDir: string, scene: unknown): string {
  if (typeof scene !== 'string' || !scene.trim()) throw new HttpError(400, 'scene: the name build_scene returned ("scene")');
  const name = scene.trim().replace(/^scenes[\\/]/, '').replace(/\.(html|sounds\.json)$/i, '');
  if (!/^[A-Za-z0-9_][\w.-]{0,47}$/.test(name) || name.includes('..')) throw new HttpError(400, `scene: ${JSON.stringify(scene)} is not a scene name of this project (build_scene returns it as "scene")`);
  const dir = path.join(projectDir, 'scenes');
  const file = path.join(dir, `${name}.sounds.json`);
  if (!realInside([dir], file)) throw new HttpError(400, 'scene: not a scene of this project');
  return file;
}

export interface SceneSoundRequest {
  id: string;
  clipId: string;
  scene?: string;
  sounds?: unknown;
  gain_db?: number;
  off?: boolean;
}

/**
 * Attach a scene's sound events to a media clip of the project (one validated plan edit: history, undo, versions):
 * clip param `scene_sounds` = the list as compact JSON (t = seconds of the clip's file; the engine maps them through
 * the clip's start, in and speed and skips the trimmed parts), `gain_db` as the clip's `sfx_gain`; `off` removes them.
 */
export async function attachSceneSounds(studio: Studio, actor: Actor, input: SceneSoundRequest) {
  assertInScope(actor, input.id);
  const ref = await studio.projects.resolve(input.id);
  const clip = (await studio.projects.readPlan(ref)).effects.find((c) => c.id === input.clipId);
  if (!clip) throw new HttpError(404, `no clip ${input.clipId} (list_clips / get_plan show the clips)`);
  if (clip.fx !== 'media') throw new HttpError(400, `${input.clipId} is a ${clip.fx} clip: scene sounds go on the media clip that shows the scene's video (place_media)`);
  const label = clip._label ?? path.basename(String(clip.src ?? input.clipId));
  if (input.off) {
    if (clip.scene_sounds === undefined) return { ok: true, clipId: clip.id, events: 0, note: 'this clip has no scene sounds' };
    const r = await applyEdits(studio, input.id, [{ op: 'update', clipId: clip.id, params: { scene_sounds: null } }], { summary: `${label}: scene sounds off` });
    return { ok: true, rev: r.rev, clipId: clip.id, events: 0, clip: r.clips[0] };
  }
  const given = (input.scene !== undefined && input.scene !== null ? 1 : 0) + (input.sounds !== undefined && input.sounds !== null ? 1 : 0);
  if (given !== 1) throw new HttpError(400, 'give exactly one of scene (the name build_scene returned) or sounds (a list of {t, event, ...})');
  const vocab = await loadSoundVocab(studio.cfg.repoRoot);
  if (!vocab) throw new HttpError(503, 'the sound event list of the engine is missing (studio/sound/events.json)');
  let sounds: SoundEvent[];
  let from: string;
  if (input.scene !== undefined && input.scene !== null) {
    const file = sceneSoundsFile(ref.dir, input.scene);
    const saved = await fs.readFile(file, 'utf8').then((t) => JSON.parse(t) as unknown).catch(() => undefined);
    if (saved === undefined) throw new HttpError(404, `no sound events of a scene "${input.scene}" in this project (build_scene returns "scene" and stores its sounds)`);
    const list = Array.isArray(saved) ? saved : (saved as { sounds?: unknown })?.sounds;
    sounds = cleanSounds(list, vocab, { maxT: MAX_FILE_T, what: 'scene sounds' }).sounds;
    from = `scene ${path.basename(file, '.sounds.json')}`;
  } else {
    sounds = cleanSounds(input.sounds, vocab, { maxT: MAX_FILE_T, strict: true }).sounds;
    from = 'given events';
  }
  const params: Record<string, string | number | null> = { scene_sounds: JSON.stringify(sounds) };
  if (input.gain_db !== undefined && input.gain_db !== null) {
    const g = Number(input.gain_db);
    if (!Number.isFinite(g) || g < -60 || g > 24) throw new HttpError(400, 'gain_db: dB on this take\'s sounds, -60 to 24');
    params.sfx_gain = Math.round(g * 100) / 100;
  }
  const r = await applyEdits(studio, input.id, [{ op: 'update', clipId: clip.id, params }], { summary: `${label}: ${sounds.length} scene sound${sounds.length === 1 ? '' : 's'} (${from})` });
  return {
    ok: true,
    rev: r.rev,
    clipId: clip.id,
    events: sounds.length,
    sounds,
    warnings: [...(sounds.length ? [] : ['the list is empty: the take stays silent (off: true removes scene_sounds)']), ...r.warnings.map((w) => `${w.path}: ${w.msg}`)],
    note: 'times are seconds of the clip\'s file: the mix follows the clip\'s start, in and speed and skips what is trimmed',
  };
}
