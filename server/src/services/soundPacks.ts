// Private sound packs: sounds a user (or their AI) uploads for their own project, assigned to sound events or used by
// free name (`pack:<sound>`). The engine owns the pack folder and its format (`python -m studio sound pack ...`): it
// decodes, trims and levels each sound and keeps pack.json. The server only checks who asks, which file is copied in
// (a file of this project's assets, never anything else) and writes the plan key `sound_pack` that turns a pack on.
// A pack belongs to its project: it is never listed, served or usable from another project, never copied anywhere
// shared and never written to the idea vault. Where packs live is decided in ONE place (soundPackStore): a later
// per-user store changes only that function.
import path from 'node:path';
import { EngineCommandMissing, type RunResult } from '../engine/engine.js';
import { HttpError, type ProjectRef } from '../types.js';
import { statOrNull } from '../util/fsx.js';
import { canonicalEvent, loadSoundVocab, SOUND_NAME } from './sceneSounds.js';
import { assertInScope, realInside, type Actor } from './scope.js';
import type { Studio } from './studio.js';

/** audio a pack takes (the engine decodes it with ffmpeg) */
export const PACK_AUDIO_EXT = ['.wav', '.mp3', '.flac', '.ogg', '.m4a'];
/** largest source file copied into a pack (the engine refuses sounds over 30 s anyway) */
export const MAX_PACK_SOURCE = 25 * 1024 ** 2;

/**
 * Where the private sound packs of a project live: `project` is the folder the engine is given (--project), `dir` the
 * folder of the packs in it (<project>.studio/sounds/<pack>/). The only place that decides it: a per-user store later
 * changes this function, nothing else.
 */
export function soundPackStore(ref: ProjectRef): { project: string; dir: string } {
  return { project: ref.dir, dir: path.join(ref.dir, 'sounds') };
}

export const soundPackDir = (ref: ProjectRef) => soundPackStore(ref).dir;

export interface PackSound {
  name: string;
  event: string | null;
  duration: number | null;
  [k: string]: unknown;
}

export interface SoundPack {
  name: string;
  sounds: PackSound[];
}

function checkName(v: unknown, what: string): string {
  if (typeof v !== 'string' || !SOUND_NAME.test(v)) throw new HttpError(400, `${what}: 1-40 characters a-z 0-9 _ - (starting with a letter or digit), got ${JSON.stringify(v)}`);
  return v;
}

/** A file of this project's assets/ by name or path; 400 / 403 / 404 / 413 / 415 for anything else. */
async function assetAudio(ref: ProjectRef, asset: unknown): Promise<string> {
  if (typeof asset !== 'string' || !asset.trim()) throw new HttpError(400, 'asset: the name (or path) of a sound uploaded into the project (import_asset, list_assets)');
  if (asset.includes('\0') || /(^|[\\/])\.\.([\\/]|$)/.test(asset)) throw new HttpError(400, 'asset: paths with ".." are not accepted');
  const dir = path.join(ref.dir, 'assets');
  const file = path.isAbsolute(asset) ? path.resolve(asset) : path.join(dir, asset.replace(/^assets[\\/]/, ''));
  if (!realInside([dir], file)) throw new HttpError(403, `${path.basename(asset)} is not a file of this project's assets: import it first (import_asset)`);
  const st = await statOrNull(file);
  if (!st?.isFile()) throw new HttpError(404, `no file "${asset}" in this project's assets (list_assets)`);
  const ext = path.extname(file).toLowerCase();
  if (!PACK_AUDIO_EXT.includes(ext)) throw new HttpError(415, `a pack takes ${PACK_AUDIO_EXT.join(' ')} files, not "${ext || 'no extension'}"`);
  if (st.size > MAX_PACK_SOURCE) throw new HttpError(413, `the file is ${Math.round(st.size / 1024 ** 2)} MB: at most ${MAX_PACK_SOURCE / 1024 ** 2} MB for one sound`);
  return file;
}

export class SoundPacks {
  constructor(private studio: Studio) {}

  private async ref(actor: Actor, id: string) {
    assertInScope(actor, id);
    return this.studio.projects.resolve(id);
  }

  /** `python -m studio sound pack <args>`: the result fields, or the engine's error as a 4xx. */
  private async engine(args: string[]): Promise<Record<string, unknown>> {
    let r: RunResult;
    try {
      r = await this.studio.engine.run('sound', ['pack', ...args]);
    } catch (err) {
      if (err instanceof EngineCommandMissing) throw new HttpError(501, 'this engine has no sound packs yet (python -m studio sound pack)');
      throw err;
    }
    if (!r.ok) throw new HttpError(422, `sound pack: ${r.error ?? 'the engine refused it'}`);
    return r.result;
  }

  /** An event for a pack sound: a name of the engine's list (aliases accepted) or '' (free: use it as pack:<sound>). */
  private async event(v: unknown): Promise<string> {
    if (v === undefined || v === null || v === '') return '';
    const vocab = await loadSoundVocab(this.studio.cfg.repoRoot);
    if (!vocab) throw new HttpError(503, 'the sound event list of the engine is missing (studio/sound/events.json)');
    const ev = canonicalEvent(vocab, v);
    if (!ev || ev.startsWith('pack:')) throw new HttpError(400, `event: ${JSON.stringify(v)} is not a sound event (get_scene_guide / the engine's events), or give "" for a free sound`);
    return ev;
  }

  private async packs(ref: ProjectRef): Promise<SoundPack[]> {
    const store = soundPackStore(ref);
    // no folder, no packs: nothing to ask the engine
    if (!(await statOrNull(store.dir))?.isDirectory()) return [];
    const r = await this.engine(['list', '--project', store.project]);
    const list = Array.isArray(r.packs) ? (r.packs as SoundPack[]) : [];
    return list
      .filter((p) => p && typeof p.name === 'string' && SOUND_NAME.test(p.name))
      .map((p) => ({
        name: p.name,
        sounds: (Array.isArray(p.sounds) ? p.sounds : []).map((s) => ({ name: String(s.name), event: typeof s.event === 'string' && s.event ? s.event : null, duration: typeof s.duration === 'number' ? s.duration : null })),
      }));
  }

  private async requirePack(ref: ProjectRef, pack: string): Promise<SoundPack> {
    const all = await this.packs(ref);
    const p = all.find((x) => x.name === pack);
    if (!p) throw new HttpError(404, `no sound pack "${pack}" in this project${all.length ? ` (its packs: ${all.map((x) => x.name).join(', ')})` : ' (it has none yet: sound_pack_add)'}`);
    return p;
  }

  /** The project's packs and their sounds, and the one the plan uses. */
  async list(actor: Actor, id: string) {
    const ref = await this.ref(actor, id);
    const plan = await this.studio.projects.readPlan(ref);
    const active = typeof plan.sound_pack === 'string' ? plan.sound_pack : null;
    return { packs: await this.packs(ref), active };
  }

  /** Copy a sound of the project's assets into a pack (made when missing), optionally assigned to an event. */
  async add(actor: Actor, id: string, input: { pack: string; asset: string; name?: string; event?: string }) {
    const ref = await this.ref(actor, id);
    const pack = checkName(input.pack, 'pack');
    const name = input.name === undefined || input.name === null || input.name === '' ? null : checkName(input.name, 'name');
    const event = await this.event(input.event);
    const src = await assetAudio(ref, input.asset);
    const store = soundPackStore(ref);
    const r = await this.engine(['add', '--project', store.project, '--pack', pack, '--src', src, ...(name ? ['--name', name] : []), ...(event ? ['--event', event] : [])]);
    const sound = { ...((r.sound as Record<string, unknown>) ?? {}) };
    // a file of the pack by its name only: where the store keeps it is the server's business
    if (typeof sound.file === 'string') sound.file = path.basename(sound.file);
    return {
      pack,
      sound,
      next: `set_sound_pack {id, pack: "${pack}"} turns the pack on for this version; a sound with an event replaces that event's sound, a free one is used as "pack:${String(sound.name ?? name ?? '<sound>')}" in scene_sound`,
    };
  }

  /** Assign a pack sound to an event ('' = free sound). */
  async assign(actor: Actor, id: string, input: { pack: string; sound: string; event: string }) {
    const ref = await this.ref(actor, id);
    const pack = checkName(input.pack, 'pack');
    const sound = checkName(input.sound, 'sound');
    const event = await this.event(input.event);
    const p = await this.requirePack(ref, pack);
    if (!p.sounds.some((s) => s.name === sound)) throw new HttpError(404, `no sound "${sound}" in pack ${pack} (its sounds: ${p.sounds.map((s) => s.name).join(', ') || 'none'})`);
    const r = await this.engine(['assign', '--project', soundPackStore(ref).project, '--pack', pack, '--sound', sound, '--event', event]);
    return { pack, sound: r.sound ?? { name: sound, event: event || null } };
  }

  /** Remove one sound of a pack, or the whole pack (the plan stops using a removed pack: one revision). */
  async remove(actor: Actor, id: string, input: { pack: string; sound?: string }) {
    const ref = await this.ref(actor, id);
    const pack = checkName(input.pack, 'pack');
    const sound = input.sound === undefined || input.sound === null || input.sound === '' ? null : checkName(input.sound, 'sound');
    const p = await this.requirePack(ref, pack);
    if (sound && !p.sounds.some((s) => s.name === sound)) throw new HttpError(404, `no sound "${sound}" in pack ${pack}`);
    const r = await this.engine(['remove', '--project', soundPackStore(ref).project, '--pack', pack, ...(sound ? ['--sound', sound] : [])]);
    let deactivated = false;
    if (!sound) {
      const plan = await this.studio.projects.readPlan(ref);
      if (plan.sound_pack === pack) {
        await this.studio.projects.updatePlan(ref, (pl) => void delete pl.sound_pack, `sound pack ${pack} removed`);
        deactivated = true;
      }
    }
    return { removed: Array.isArray(r.removed) ? r.removed : [sound ?? pack], pack, ...(sound ? { sound } : {}), deactivated };
  }

  /** Turn a pack of this project on for the plan (top-level `sound_pack`), or off with null: one plan revision. */
  async activate(actor: Actor, id: string, pack: string | null, baseRev?: number | null) {
    const ref = await this.ref(actor, id);
    if (pack !== null && pack !== '') {
      checkName(pack, 'pack');
      await this.requirePack(ref, pack);
    }
    const on = pack !== null && pack !== '' ? pack : null;
    const res = await this.studio.projects.updatePlan(
      ref,
      (plan) => {
        if (on) plan.sound_pack = on;
        else delete plan.sound_pack;
      },
      on ? `sound pack ${on}` : 'no sound pack',
      baseRev,
    );
    return { sound_pack: on, rev: res.rev };
  }
}
