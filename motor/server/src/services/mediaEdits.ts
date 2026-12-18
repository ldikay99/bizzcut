// Media clips for clients (MCP tools, REST, CLI): import a file into a project, place it on a video row with a layout,
// line a second recording up with the main video by sound, and switch the main picture to another recording for a
// section. Every edit is a validated batch through applyEdits (one plan revision, one undo step, live in open editors);
// nothing here can reach outside the project: clips only use files inside the project folder (fxcheck `inside`), and
// imports only read the server's media folders (scope.assetSource: never another project).
import path from 'node:path';
import { HttpError, type Clip, type ProjectRef } from '../types.js';
import { isInside, slashPath, statOrNull } from '../util/fsx.js';
import { addAsset, applyEdits, type EditOp } from './assist.js';
import { isEnabled } from './plan.js';
import { mediaDir, type AssetMedia } from './media.js';
import type { Studio } from './studio.js';
import type { Actor } from './scope.js';

export const LAYOUTS = ['custom', 'full', 'pip-br', 'pip-bl', 'pip-tr', 'pip-tl', 'top', 'bottom', 'left', 'right'] as const;
export type Layout = (typeof LAYOUTS)[number];

/** Look params a placement may set directly (same names as the media effect's params). */
const LOOK_KEYS = ['x', 'y', 'w', 'h', 'fit', 'crop_l', 'crop_t', 'crop_r', 'crop_b', 'radius', 'border', 'border_color', 'shadow', 'bg', 'push', 'volume', 'mute', 'match', 'in', 'speed'] as const;

/** A picture in picture looks like a card: rounded, soft shadow (when the caller sets nothing of its own). */
const PIP_LOOK = { radius: 0.12, shadow: 0.5 };

const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** A file of the project from a path or a bare name (looked up in assets/); 404 with the files there when missing. */
export async function projectFile(studio: Studio, ref: ProjectRef, asset: string): Promise<string> {
  if (!asset || typeof asset !== 'string') throw new HttpError(400, 'asset: the path (or name) of a file of the project (list_assets)');
  const cands = path.isAbsolute(asset) ? [asset] : [path.join(ref.dir, 'assets', asset), path.join(ref.dir, asset)];
  for (const c of cands) {
    const st = await statOrNull(c);
    if (st?.isFile()) {
      const abs = path.resolve(c);
      if (!isInside(ref.dir, abs) && !(ref.source && path.resolve(ref.source).toLowerCase() === abs.toLowerCase())) {
        throw new HttpError(403, `${path.basename(asset)} is not a file of this project: import it first (import_asset)`);
      }
      return abs;
    }
  }
  const names = (await studio.listAssets(ref.id)).map((a) => a.name);
  throw new HttpError(404, `no file "${asset}" in the project${names.length ? ` (its files: ${names.join(', ')})` : ' (it has no files yet: import_asset)'}`);
}

/** Import a file into the project's assets (data, url or a path in the server's media folders) and wait until it is
 *  placeable (probed: kind, length, size). */
export async function importAsset(studio: Studio, id: string, input: { name?: string; data?: string; url?: string; path?: string }, actor?: Actor) {
  const a = await addAsset(studio, id, input, { actor });
  const ref = await studio.projects.resolve(id);
  const media = ['video', 'image', 'audio'].includes(a.kind) ? await probed(studio, ref, a.path) : null;
  return { ...a, media, next: media ? 'place it with place_media {asset: path, layout}' : undefined };
}

/** the media of a file once it is probed (the waveform / filmstrip / proxy go on in the background) */
async function probed(studio: Studio, ref: ProjectRef, file: string): Promise<AssetMedia> {
  const end = Date.now() + 60_000;
  for (;;) {
    const m = await studio.media.info(ref, file);
    if (m.state !== 'pending' || Date.now() > end) return m;
    await new Promise((r) => setTimeout(r, 120));
  }
}

export interface PlaceInput {
  asset: string;
  /** edit time (default 0) */
  start?: number;
  /** edit time (default: the end of the file at its speed, inside the video) */
  end?: number;
  layout?: Layout;
  /** a video row: video-2 (default), video-3 ... (higher rows draw on top) */
  row?: string;
  /** file seconds where the clip stops showing its file (end = start + (out - in) / speed when end is not given) */
  out?: number;
  /** follow the edit like a second camera of the same moment: the offset is found by sound unless given */
  sync?: boolean;
  offset?: number;
  label?: string;
  params?: Record<string, unknown>;
  [k: string]: unknown;
}

/** Place a file of the project on a video row (one validated edit). */
export async function placeMedia(studio: Studio, id: string, input: PlaceInput, summary?: string) {
  const ref = await studio.projects.resolve(id);
  const file = await projectFile(studio, ref, input.asset);
  const m = await probed(studio, ref, file);
  if (m.state === 'failed') throw new HttpError(422, `${path.basename(file)} cannot be read: ${m.error ?? 'damaged or unsupported file'}`);
  const tl = await studio.projects.readTimeline(ref);
  const total = tl?.duration ?? null;
  const layout: Layout = input.layout && (LAYOUTS as readonly string[]).includes(input.layout) ? input.layout : m.kind === 'audio' ? 'custom' : 'pip-br';
  const params: Record<string, unknown> = { src: slashPath(file), ...(layout !== 'custom' ? { layout } : {}) };
  if (layout.startsWith('pip-')) Object.assign(params, PIP_LOOK);
  for (const k of LOOK_KEYS) if (input[k] !== undefined) params[k] = input[k];
  Object.assign(params, input.params ?? {});
  const start = Math.max(0, Number(input.start ?? 0));
  let sync: { offset: number; confidence: number } | null = null;
  if (input.sync) {
    if (m.kind !== 'video' && m.kind !== 'audio') throw new HttpError(400, 'only a recording (video or sound) can follow the edit');
    sync = typeof input.offset === 'number' ? { offset: input.offset, confidence: 1 } : await studio.media.sync(ref, file);
    params.sync = '1';
    params.offset = r3(sync.offset);
    if (input.mute === undefined && params.mute === undefined) params.mute = '1';   // the main video already carries this voice
    delete params.in;
  }
  const speed = Math.max(0.05, Number(params.speed ?? 1) || 1);
  const inn = Number(params.in ?? 0) || 0;
  if (m.duration && !sync && m.kind !== 'image') checkFileRange(path.basename(file), m.duration, inn, input.out);
  const fileLeft = m.kind === 'image' || !m.duration ? null : sync ? null : (m.duration - inn) / speed;
  let end = input.end !== undefined ? Number(input.end) : input.out !== undefined && !sync ? start + (Number(input.out) - inn) / speed : start + (fileLeft ?? (m.kind === 'image' ? 5 : total ?? 5));
  if (total !== null) end = Math.min(end, total);
  if (!(end > start)) throw new HttpError(400, `the clip would have no length (start ${start}, end ${end})`);
  const op: EditOp = { op: 'add', fx: 'media', start: r3(start), end: r3(end), track: input.row ?? 'video', params: params as Record<string, string | number | boolean | null>, ...(input.label ? { _label: input.label } : {}) };
  const r = await applyEdits(studio, id, [op], { summary: summary ?? `Placed ${path.basename(file)}${layout !== 'custom' ? ` (${layout})` : ''}` });
  return { ...r, media: m, ...(sync ? { sync } : {}) };
}

/** in / out (file seconds) inside the file, in before out: 400 explaining the valid range otherwise. */
function checkFileRange(name: string, duration: number, inn: number, out: number | undefined) {
  const d = r3(duration);
  if (inn < 0 || inn >= duration) throw new HttpError(400, `in = ${inn} s is outside ${name} (the file is ${d} s long: in is 0..${d} s)`);
  if (out === undefined) return;
  if (!Number.isFinite(Number(out))) throw new HttpError(400, 'out must be a number (file seconds)');
  if (out > duration + 1e-3) throw new HttpError(400, `out = ${out} s is past the end of ${name} (the file is ${d} s long)`);
  if (out <= inn) throw new HttpError(400, `out (${out} s) must be after in (${inn} s): in / out are the part of the file the clip shows`);
}

/**
 * Set a media clip by its two ranges: start / end = where it is on the timeline (edit seconds), in / out = the part of
 * its file it shows (file seconds). The speed is kept: a new out (or in) changes the clip's end on the timeline
 * (end = start + (out - in) / speed); a new start moves the clip keeping its length; a new end changes its length (and
 * so its out). A synced clip follows the edit: only start / end apply.
 */
export async function setMediaRange(studio: Studio, id: string, input: { clipId: string; start?: number; end?: number; in?: number; out?: number; dry_run?: boolean }) {
  const ref = await studio.projects.resolve(id);
  const clip = (await studio.projects.readPlan(ref)).effects.find((c) => c.id === input.clipId);
  if (!clip) throw new HttpError(404, `no clip ${input.clipId} (list_clips shows the clips)`);
  if (clip.fx !== 'media') throw new HttpError(400, `${input.clipId} is a ${clip.fx} clip: in / out only apply to media clips (start / end: move_clip)`);
  const synced = ['1', 'true'].includes(String(clip.sync ?? '').toLowerCase());
  if (synced && (input.in !== undefined || input.out !== undefined)) throw new HttpError(400, `${input.clipId} follows the edit (synced): the file time comes from the cut (+ offset); change offset (update_clip) or stop the sync to set in / out`);
  const file = await projectFile(studio, ref, String(clip.src ?? ''));
  const m = await probed(studio, ref, file);
  const speed = Math.max(0.05, Number(clip.speed ?? 1) || 1);
  let start = clip.start;
  let end = clip.end;
  let inn = Number(clip.in ?? 0) || 0;
  let out = inn + (end - start) * speed;
  if (input.in !== undefined) inn = Number(input.in);
  if (input.out !== undefined) out = Number(input.out);
  if (m.duration && m.kind !== 'image') checkFileRange(path.basename(file), m.duration, inn, out);
  else if (out <= inn) throw new HttpError(400, `out (${out} s) must be after in (${inn} s)`);
  if (input.start !== undefined) {
    if (!(Number(input.start) >= 0)) throw new HttpError(400, 'start must be >= 0 (edit seconds)');
    end = Number(input.start) + (end - start);
    start = Number(input.start);
  }
  if (input.in !== undefined || input.out !== undefined) end = start + (out - inn) / speed;
  if (input.end !== undefined) {
    if (!(Number(input.end) > start)) throw new HttpError(400, `end (${input.end} s) must be after start (${r3(start)} s) on the timeline`);
    end = Number(input.end);
    if (m.duration && m.kind !== 'image' && !synced && inn + (end - start) * speed > m.duration + 1e-3) {
      throw new HttpError(400, `the clip would run past the end of ${path.basename(file)}: from in ${r3(inn)} s at ${speed}x it can last at most ${r3((m.duration - inn) / speed)} s on the timeline`);
    }
  }
  const params: Record<string, string | number | boolean | null> = synced ? {} : { in: inn ? r3(inn) : null };
  const r = await applyEdits(studio, id, [{ op: 'update', clipId: clip.id, start: r3(start), end: r3(end), params }], {
    dry_run: input.dry_run,
    summary: `${clip._label ?? path.basename(file)}: ${r3(start)}-${r3(end)} s on the timeline${synced ? '' : `, file ${r3(inn)}-${r3(inn + (end - start) * speed)} s`}`,
  });
  return { ...r, timeline: { start: r3(start), end: r3(end) }, file: synced ? { synced: true } : { in: r3(inn), out: r3(inn + (end - start) * speed), speed } };
}

/** Line a media clip (or a file of the project) up with the main video by sound; `apply` writes it into the clip. */
export async function syncMedia(studio: Studio, id: string, input: { clipId?: string; asset?: string; apply?: boolean; min_confidence?: number }) {
  const ref = await studio.projects.resolve(id);
  let file: string;
  let clip: Clip | undefined;
  if (input.clipId) {
    clip = (await studio.projects.readPlan(ref)).effects.find((c) => c.id === input.clipId);
    if (!clip) throw new HttpError(404, `no clip ${input.clipId}`);
    if (clip.fx !== 'media') throw new HttpError(400, `${input.clipId} is a ${clip.fx} clip: only media clips can be synced`);
    file = await projectFile(studio, ref, String(clip.src ?? ''));
  } else file = await projectFile(studio, ref, input.asset ?? '');
  const s = await studio.media.sync(ref, file);
  const min = input.min_confidence ?? 0.25;
  const out: Record<string, unknown> = { ...s, file: slashPath(file), meaning: 'file time = source time + offset' };
  if (clip && input.apply !== false) {
    if (s.confidence < min) {
      out.applied = false;
      out.hint = `the sound did not match clearly (confidence ${s.confidence}): check that both recordings are of the same moment, or set offset by hand (update_clip params.offset)`;
      return out;
    }
    const r = await applyEdits(studio, id, [{ op: 'update', clipId: clip.id, params: { sync: '1', offset: r3(s.offset), in: null } }], { summary: `Synced ${path.basename(file)} by sound (${s.offset >= 0 ? '+' : ''}${r3(s.offset)} s)` });
    out.applied = true;
    out.rev = r.rev;
    out.clip = r.clips[0];
  }
  return out;
}

/**
 * Switch the main picture for a section [start, end): `to` a file of the project (a full-frame clip that follows the edit,
 * synced by sound unless an offset is given; its sound muted - the main video keeps the voice) or back `to: "main"`
 * (full-frame media clips there are cut out of the section).
 */
export async function switchSource(studio: Studio, id: string, input: { start: number; end: number; to: string; offset?: number; row?: string }) {
  const ref = await studio.projects.resolve(id);
  const start = Number(input.start);
  const end = Number(input.end);
  if (!(end > start) || start < 0) throw new HttpError(400, 'give a section: start < end (edit time)');
  const plan = await studio.projects.readPlan(ref);
  const full = (c: Clip) => c.fx === 'media' && isEnabled(c) && String(c.layout ?? '') === 'full' && c.start < end && c.end > start;
  const ops: EditOp[] = [];
  // whatever full-frame media covers the section now is cut out of it
  for (const c of plan.effects.filter(full)) {
    if (c.start >= start && c.end <= end) ops.push({ op: 'remove', clipId: c.id });
    else if (c.start < start && c.end > end) {
      ops.push({ op: 'move', clipId: c.id, start: c.start, end: start });
      const rest: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(c)) if (!['id', 'fx', 'start', 'end', 'track', 'enabled'].includes(k) && !k.startsWith('_')) rest[k] = v;
      if (String(c.sync ?? '') !== '1') rest.in = r3(Number(c.in ?? 0) + (end - c.start) * Number(c.speed ?? 1));
      ops.push({ op: 'add', fx: 'media', start: end, end: c.end, track: c.track, params: rest as Record<string, string | number | boolean | null> });
    } else if (c.start < start) ops.push({ op: 'move', clipId: c.id, start: c.start, end: start });
    else {
      const shift = end - c.start;
      ops.push({ op: 'move', clipId: c.id, start: end, end: c.end });
      if (String(c.sync ?? '') !== '1') ops.push({ op: 'update', clipId: c.id, params: { in: r3(Number(c.in ?? 0) + shift * Number(c.speed ?? 1)) } });
    }
  }
  let sync: { offset: number; confidence: number } | null = null;
  if (input.to !== 'main') {
    const file = await projectFile(studio, ref, input.to);
    // a synced clip of the same file already knows the offset
    const known = plan.effects.find((c) => c.fx === 'media' && String(c.sync ?? '') === '1' && path.resolve(String(c.src ?? '')) === path.resolve(file));
    sync = typeof input.offset === 'number' ? { offset: input.offset, confidence: 1 } : known ? { offset: Number(known.offset ?? 0), confidence: 1 } : await studio.media.sync(ref, file);
    ops.push({
      op: 'add', fx: 'media', start: r3(start), end: r3(end), track: input.row ?? 'video',
      params: { src: slashPath(file), layout: 'full', sync: '1', offset: r3(sync.offset), mute: '1' },
    });
  }
  if (!ops.length) return { ok: true, results: [], note: 'the main video already shows there' };
  const r = await applyEdits(studio, id, ops, { summary: input.to === 'main' ? `Main video from ${r3(start)} to ${r3(end)} s` : `Switched to ${path.basename(input.to)} from ${r3(start)} to ${r3(end)} s` });
  return { ...r, ...(sync ? { sync } : {}) };
}

/** where a file's prepared media lives (for tests and tools) */
export const preparedDir = mediaDir;
