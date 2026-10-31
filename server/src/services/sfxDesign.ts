// Frame-exact sound design of an edit, the user's own sound library and the CC0 interface set. The engine does the
// work (`python -m studio sound sfx ...`: studio/sound/sfx_*.py, uiset.py); this service checks who asks and what,
// hands the engine the plan of the version being edited, and saves the result through the validated path
// (ProjectStore.updatePlan: lock, history, undo, the version's file, live editors).
//  - moments: what in the edit may want a sound, on which frame, and what already sounds there;
//  - place: cues for plan.audio.sounds (`by: "sfx"`: a new run replaces only its own), the library turned on when used;
//  - verify: the effects bus mixed like the export and measured (sync in frames, true peak, loudness, pace);
//  - library import / search: many sounds of the project's assets into a private pack, indexed, searchable by words.
// A library is a private pack of ONE project (soundPacks.ts soundPackStore): another project or tenant can neither
// list, search, place nor play it. Results name sounds and clips, never a server path.
import { promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { EngineCommandMissing, type RunResult } from '../engine/engine.js';
import { HttpError, type ProjectRef } from '../types.js';
import { statOrNull } from '../util/fsx.js';
import { assertInScope, realInside, type Actor } from './scope.js';
import { MAX_PACK_SOURCE, PACK_AUDIO_EXT, soundPackStore } from './soundPacks.js';
import type { Studio } from './studio.js';

export const DENSITIES = ['minimal', 'balanced', 'rich'] as const;
export type Density = (typeof DENSITIES)[number];
export const UI_FAMILIES = ['minimal', 'soft', 'glass', 'arcade', 'mechanical', 'organic', 'dreamy', 'scifi', 'rubber', 'cinematic', 'studio', 'zen'] as const;
/** files of one library_import call */
export const MAX_IMPORT = 200;
const NAME = /^[a-z0-9][a-z0-9_-]{0,39}$/;
/** decisions returned by place (the full list stays in the engine's answer) */
const MAX_DECISIONS = 80;

export interface PlaceInput {
  density?: Density;
  library?: string | null;
  ui_family?: string;
  ui_source?: 'bank' | 'set';
  duck_db?: number;
  max_per_10s?: number;
  skip?: string[];
  dry_run?: boolean;
}

function name(v: unknown, what: string): string {
  if (typeof v !== 'string' || !NAME.test(v)) throw new HttpError(400, `${what}: 1-40 characters a-z 0-9 _ - (starting with a letter or digit), got ${JSON.stringify(v)}`);
  return v;
}

/** `*` and `?` of a file-name pattern as a RegExp (case-insensitive, whole name, / allowed inside). */
function globRx(glob: string): RegExp {
  const esc = glob.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.');
  return new RegExp(`^${esc}$`, 'i');
}

async function listFiles(dir: string, rel = '', depth = 0, out: string[] = []): Promise<string[]> {
  if (depth > 4 || out.length > 5000) return out;
  for (const e of await fs.readdir(path.join(dir, rel), { withFileTypes: true }).catch(() => [])) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) await listFiles(dir, r, depth + 1, out);
    else if (e.isFile()) out.push(r);
  }
  return out;
}

export class SfxDesign {
  constructor(private studio: Studio) {}

  private async ref(actor: Actor, id: string): Promise<ProjectRef> {
    assertInScope(actor, id);
    return this.studio.projects.resolve(id);
  }

  private async engine(args: string[]): Promise<Record<string, unknown>> {
    let r: RunResult;
    try {
      r = await this.studio.engine.run('sound', ['sfx', ...args]);
    } catch (err) {
      if (err instanceof EngineCommandMissing) throw new HttpError(501, 'this engine has no sound design yet (python -m studio sound sfx)');
      throw err;
    }
    if (!r.ok) throw new HttpError(422, `sound design: ${r.error ?? 'the engine refused it'}`);
    return r.result;
  }

  /** the plan of the version being edited, in a temp file the engine reads; removed by `done` */
  private async planFile(ref: ProjectRef): Promise<{ file: string; plan: Record<string, unknown>; done: () => Promise<void> }> {
    const plan = (await this.studio.projects.readPlan(ref)) as unknown as Record<string, unknown>;
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'reel-sfx-'));
    const file = path.join(dir, 'plan.json');
    await fs.writeFile(file, JSON.stringify(plan), 'utf8');
    return { file, plan, done: () => fs.rm(dir, { recursive: true, force: true }).catch(() => undefined) };
  }

  /** the library pack must exist in THIS project (404 otherwise, like any missing pack) */
  private async requireLibrary(ref: ProjectRef, pack: string): Promise<void> {
    const dir = path.join(soundPackStore(ref).dir, pack);
    if (!(await statOrNull(path.join(dir, 'pack.json')))?.isFile()) {
      throw new HttpError(404, `no sound library "${pack}" in this project (sound_library_import makes one from the project's assets; list_sound_packs lists them)`);
    }
  }

  async moments(actor: Actor, id: string) {
    const ref = await this.ref(actor, id);
    const p = await this.planFile(ref);
    try {
      const r = await this.engine(['moments', '--project', ref.dir, '--plan', p.file]);
      return { moments: r.moments ?? [], summary: r.summary ?? {}, next: 'sfx_place {id} voices the holes (covered moments are never doubled); sfx_verify measures the result' };
    } finally {
      await p.done();
    }
  }

  async place(actor: Actor, id: string, input: PlaceInput = {}, baseRev?: number | null) {
    const ref = await this.ref(actor, id);
    const density = input.density ?? 'balanced';
    if (!DENSITIES.includes(density)) throw new HttpError(400, `density: one of ${DENSITIES.join(', ')} (balanced = the default: entrances, transitions and beats; minimal = only the big moments; rich = exits too)`);
    if (input.ui_family !== undefined && !UI_FAMILIES.includes(input.ui_family as (typeof UI_FAMILIES)[number])) throw new HttpError(400, `ui_family: one of ${UI_FAMILIES.join(', ')} (list_interface_sounds describes them)`);
    if (input.ui_source !== undefined && input.ui_source !== 'bank' && input.ui_source !== 'set') throw new HttpError(400, 'ui_source: "bank" (the product bank first, the default) or "set" (the CC0 interface set for interface moments)');
    const duck = input.duck_db ?? 4;
    if (!Number.isFinite(duck) || duck < 0 || duck > 18) throw new HttpError(400, 'duck_db: dB a sound under speech is lowered by, 0-18 (default 4)');
    const plan0 = await this.studio.projects.readPlan(ref);
    let library = input.library === undefined ? (typeof plan0.sound_pack === 'string' ? plan0.sound_pack : null) : input.library;
    if (library !== null && library !== '') {
      library = name(library, 'library');
      await this.requireLibrary(ref, library);
    } else library = null;
    const skip = (input.skip ?? []).filter((x) => typeof x === 'string' && /^[\w.:-]{1,64}$/.test(x)).slice(0, 200);
    const p = await this.planFile(ref);
    let r: Record<string, unknown>;
    try {
      r = await this.engine([
        'place', '--project', ref.dir, '--plan', p.file, '--density', density, '--duck-db', String(duck),
        ...(library ? ['--pack', library] : []), ...(input.ui_family ? ['--family', input.ui_family] : []), ...(input.ui_source ? ['--ui-source', input.ui_source] : []),
        ...(input.max_per_10s ? ['--max-per-10s', String(Math.max(1, Math.min(20, Math.round(input.max_per_10s))))] : []), ...(skip.length ? ['--skip', ...skip] : []),
      ]);
    } finally {
      await p.done();
    }
    const cues = (Array.isArray(r.cues) ? r.cues : []) as Record<string, unknown>[];
    const report = { ...((r.report as Record<string, unknown>) ?? {}) };
    const decisions = Array.isArray(report.decisions) ? (report.decisions as unknown[]) : [];
    report.decisions = decisions.slice(0, MAX_DECISIONS);
    if (decisions.length > MAX_DECISIONS) report.more_decisions = decisions.length - MAX_DECISIONS;
    const usesLibrary = cues.some((c) => typeof c.event === 'string' && (c.event as string).startsWith('pack:')) || (library !== null && cues.some((c) => c.src === 'library'));
    if (input.dry_run) return { dry_run: true, cues, report, seconds: r.seconds };
    const saved = await this.studio.projects.updatePlan(
      ref,
      (plan) => {
        const audio = plan.audio && typeof plan.audio === 'object' && !Array.isArray(plan.audio) ? { ...(plan.audio as Record<string, unknown>) } : {};
        const keep = (Array.isArray(audio.sounds) ? audio.sounds : []).filter((s) => !(s && typeof s === 'object' && (s as Record<string, unknown>).by === 'sfx'));
        const all = [...keep, ...cues].sort((a, b) => Number((a as Record<string, unknown>).t ?? 0) - Number((b as Record<string, unknown>).t ?? 0));
        if (all.length) audio.sounds = all;
        else delete audio.sounds;
        if (Object.keys(audio).length) plan.audio = audio;
        else delete plan.audio;
        if (usesLibrary && library) plan.sound_pack = library;
      },
      `Sound design: ${cues.length} sound${cues.length === 1 ? '' : 's'} (${density}${library ? `, library ${library}` : ''})`,
      baseRev,
    );
    return {
      rev: saved.rev,
      placed: cues.length,
      cues,
      report,
      ...(usesLibrary && library ? { sound_pack: library } : {}),
      seconds: r.seconds,
      next: 'sfx_verify {id} measures sync (frames), true peak and loudness; run sfx_place again after editing (it replaces only its own sounds); remove them all with sfx_clear',
    };
  }

  /** Remove every sound the sound design placed (`by: "sfx"`), nothing else: one revision. */
  async clear(actor: Actor, id: string, baseRev?: number | null) {
    const ref = await this.ref(actor, id);
    let removed = 0;
    const saved = await this.studio.projects.updatePlan(
      ref,
      (plan) => {
        const audio = plan.audio && typeof plan.audio === 'object' && !Array.isArray(plan.audio) ? { ...(plan.audio as Record<string, unknown>) } : null;
        if (!audio || !Array.isArray(audio.sounds)) return;
        const keep = audio.sounds.filter((s) => !(s && typeof s === 'object' && (s as Record<string, unknown>).by === 'sfx'));
        removed = audio.sounds.length - keep.length;
        if (keep.length) audio.sounds = keep;
        else delete audio.sounds;
        if (Object.keys(audio).length) plan.audio = audio;
        else delete plan.audio;
      },
      'Sound design removed',
      baseRev,
    );
    return { rev: saved.rev, removed };
  }

  async verify(actor: Actor, id: string) {
    const ref = await this.ref(actor, id);
    const plan = await this.studio.projects.readPlan(ref);
    const pack = typeof plan.sound_pack === 'string' && NAME.test(plan.sound_pack) ? plan.sound_pack : null;
    const p = await this.planFile(ref);
    try {
      const r = await this.engine(['verify', '--project', ref.dir, '--plan', p.file, ...(pack ? ['--pack', pack] : [])]);
      return r;
    } finally {
      await p.done();
    }
  }

  /** Files of the project's assets for a library: by names, or by a name pattern ("sfx/*.wav"). */
  private async libraryFiles(ref: ProjectRef, assets?: unknown, match?: unknown): Promise<{ files: string[]; refused: { asset: string; why: string }[] }> {
    const dir = path.join(ref.dir, 'assets');
    const refused: { asset: string; why: string }[] = [];
    let names: string[] = [];
    if (Array.isArray(assets)) names = assets.filter((a): a is string => typeof a === 'string');
    else if (assets !== undefined && assets !== null) throw new HttpError(400, 'assets: a list of file names of the project\'s assets (list_assets)');
    if (typeof match === 'string' && match.trim()) {
      if (match.includes('..') || match.includes('\0')) throw new HttpError(400, 'match: a file name pattern inside the project\'s assets ("sfx/*.wav", "*whoosh*"), no ".."');
      const rx = globRx(match.trim().replace(/^assets[\\/]/, '').replace(/\\/g, '/'));
      names.push(...(await listFiles(dir)).filter((f) => rx.test(f) && PACK_AUDIO_EXT.includes(path.extname(f).toLowerCase())));
    }
    if (!names.length) throw new HttpError(400, 'give assets (names of sounds already in the project: import_asset / start_upload, list_assets) or match (a name pattern such as "sfx/*")');
    names = [...new Set(names)];
    if (names.length > MAX_IMPORT) throw new HttpError(413, `${names.length} files: at most ${MAX_IMPORT} per call (split them by folder or pattern; a library holds up to 600 sounds)`);
    const files: string[] = [];
    for (const a of names) {
      if (a.includes('\0') || /(^|[\\/])\.\.([\\/]|$)/.test(a)) { refused.push({ asset: path.basename(a), why: 'paths with ".." are not accepted' }); continue; }
      const file = path.isAbsolute(a) ? path.resolve(a) : path.join(dir, a.replace(/^assets[\\/]/, ''));
      if (!realInside([dir], file)) { refused.push({ asset: path.basename(a), why: 'not a file of this project\'s assets (import it first)' }); continue; }
      const st = await statOrNull(file);
      if (!st?.isFile()) { refused.push({ asset: path.basename(a), why: 'no such file in the project\'s assets (list_assets)' }); continue; }
      const ext = path.extname(file).toLowerCase();
      if (!PACK_AUDIO_EXT.includes(ext)) { refused.push({ asset: path.basename(a), why: `a library takes ${PACK_AUDIO_EXT.join(' ')} files` }); continue; }
      if (st.size > MAX_PACK_SOURCE) { refused.push({ asset: path.basename(a), why: `larger than ${MAX_PACK_SOURCE / 1024 ** 2} MB` }); continue; }
      files.push(file);
    }
    return { files, refused };
  }

  async libraryImport(actor: Actor, id: string, input: { library: string; assets?: unknown; match?: unknown }) {
    const ref = await this.ref(actor, id);
    const lib = name(input.library, 'library');
    const { files, refused } = await this.libraryFiles(ref, input.assets, input.match);
    if (!files.length) throw new HttpError(400, `none of the files can go into a library: ${refused.slice(0, 5).map((r) => `${r.asset}: ${r.why}`).join('; ')}`, { refused });
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'reel-sfxlib-'));
    try {
      const list = path.join(dir, 'files.txt');
      await fs.writeFile(list, files.join('\n'), 'utf8');
      const r = await this.engine(['library', 'import', '--project', soundPackStore(ref).project, '--pack', lib, '--list', list]);
      return {
        library: lib,
        added: r.added ?? [],
        failed: [...refused.map((x) => ({ file: x.asset, why: x.why })), ...((r.failed as unknown[]) ?? [])],
        summary: r.summary ?? {},
        seconds: r.seconds,
        next: `sound_library_search {id, library: "${lib}", query: "<what you need>"} finds sounds by description; sfx_place {id, library: "${lib}"} uses it first (it turns the pack on); sound_pack_assign pins a sound to an event`,
      };
    } finally {
      await fs.rm(dir, { recursive: true, force: true }).catch(() => undefined);
    }
  }

  async librarySearch(actor: Actor, id: string, input: { library?: string; query?: string; role?: string; event?: string; min_dur?: number; max_dur?: number; target_dur?: number; limit?: number }) {
    const ref = await this.ref(actor, id);
    let lib = input.library;
    if (!lib) {
      const plan = await this.studio.projects.readPlan(ref);
      lib = typeof plan.sound_pack === 'string' ? plan.sound_pack : undefined;
      if (!lib) throw new HttpError(400, 'library: the name of a sound library of this project (list_sound_packs), or turn one on with set_sound_pack');
    }
    lib = name(lib, 'library');
    await this.requireLibrary(ref, lib);
    const q = typeof input.query === 'string' ? input.query.slice(0, 200) : '';
    const num = (k: string, v: unknown) => {
      if (v === undefined || v === null) return [];
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0 || n > 60) throw new HttpError(400, `${k}: seconds, 0-60`);
      return [`--${k.replace('_', '-')}`, String(n)];
    };
    const word = (k: string, v: unknown) => {
      if (v === undefined || v === null || v === '') return [];
      if (typeof v !== 'string' || !/^[a-z_]{1,24}$/.test(v)) throw new HttpError(400, `${k}: a word such as "whoosh", "hit", "click" (a-z, _)`);
      return [`--${k}`, v];
    };
    const r = await this.engine([
      'library', 'search', '--project', soundPackStore(ref).project, '--pack', lib, '--query', q,
      ...word('role', input.role), ...word('event', input.event), ...num('min_dur', input.min_dur), ...num('max_dur', input.max_dur), ...num('target_dur', input.target_dur),
      '--limit', String(Math.max(1, Math.min(50, Math.round(Number(input.limit ?? 12)) || 12))),
    ]);
    return { ...r, use: 'place a result with plan.audio.sounds {t, event: "pack:<name>"} (the library must be the active sound_pack), or pin it to an event with sound_pack_assign' };
  }

  async uiSounds(input: { family?: string; category?: string } = {}) {
    if (input.family !== undefined && !UI_FAMILIES.includes(input.family as (typeof UI_FAMILIES)[number])) throw new HttpError(400, `family: one of ${UI_FAMILIES.join(', ')}`);
    if (input.category !== undefined && !/^[a-z]{1,20}$/.test(input.category)) throw new HttpError(400, 'category: input, selection, editing, navigation, movement, communication, feedback, progress, media, system, reward or commerce');
    return this.engine(['uiset', 'list', ...(input.family ? ['--family', input.family] : []), ...(input.category ? ['--category', input.category] : [])]);
  }
}

const cache = new WeakMap<Studio, SfxDesign>();
/** The sound design service of a studio (made on first use). */
export function sfxDesign(studio: Studio): SfxDesign {
  let s = cache.get(studio);
  if (!s) cache.set(studio, (s = new SfxDesign(studio)));
  return s;
}
