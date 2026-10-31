// Objects for the AI (studio/objects.py): cut out and follow any object of the edited video from a click or a box,
// list the tracked ones, see them outlined, forget them; and the masks for the editor's live preview. Computed on
// demand by the engine (nothing runs when a project opens), cached next to the cut. Project-scoped like body.ts:
// the project is resolved for the caller, the answers carry no server paths.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError } from '../types.js';
import { FILES } from './projects.js';
import type { Studio } from './studio.js';

/** Longest stretch one track_object call follows (s), as the engine (objects.MAX_RANGE). */
export const OBJECT_MAX_RANGE = 60;
/** Longest range the editor's AI view asks outlines for at once (s). */
export const OBJECT_VIEW_RANGE = 60;
const ID = /^[a-z0-9][a-z0-9_-]{0,31}$/;

export async function cutOf(studio: Studio, id: string) {
  const ref = await studio.projects.resolve(id);
  const cut = path.join(ref.dir, FILES.cut);
  if (!(await fs.stat(cut).catch(() => null))) throw new HttpError(409, 'this project has no cut yet (open the video or set the edl first)');
  const tl = await studio.projects.readTimeline(ref).catch(() => null);
  return { ref, cut, duration: (tl?.duration as number | undefined) ?? null };
}

export function checkTime(t: number, duration: number | null, what = 't') {
  if (!Number.isFinite(t) || t < 0) throw new HttpError(400, `${what} must be seconds of the edit (>= 0)`);
  if (duration !== null && t > duration + 0.05) throw new HttpError(400, `${t} s is after the end of the video (${duration} s)`);
}

function checkObjectId(o: string | undefined) {
  if (o !== undefined && !ID.test(o)) throw new HttpError(400, 'object id: lower-case letters, digits, - and _ (up to 32), as track_object returned it');
}

async function run(studio: Studio, args: string[], what = 'object tracking') {
  const r = await studio.engine.run('objects', args);
  if (!r.ok) {
    const msg = r.error ?? 'engine error';
    // the engine's own messages say how to fix the call: a 400, not a server failure
    throw new HttpError(/^(give|nothing was found|the box|point|no object|object id|this video already|\d+ s is too long|expected)/.test(msg) ? 400 : 500, `${what}: ${msg}`);
  }
  const { frame: _f, sheet: _s, ...rest } = r.result as Record<string, unknown>;
  return rest;
}

export interface TrackInput {
  t: number;
  point?: [number, number];
  box?: [number, number, number, number];
  label?: string;
  object?: string;
  from?: number;
  to?: number;
  rate?: number;
}

/** Segment the object at t and follow it through its shot; the answer + a contact sheet (JPEG). */
export async function trackObject(studio: Studio, id: string, o: TrackInput) {
  // the engine stops at the hard cuts of the cut itself (studio.track.shot_cuts) and where the object leaves
  const { ref, cut, duration } = await cutOf(studio, id);
  checkTime(o.t, duration);
  if (!o.point === !o.box) throw new HttpError(400, 'give either point [x, y] or box [x0, y0, x1, y1] in pixels of a 1080-wide frame');
  checkObjectId(o.object);
  if (o.from !== undefined) checkTime(o.from, duration, 'from');
  if (o.to !== undefined) checkTime(o.to, duration, 'to');
  if (o.from !== undefined && o.to !== undefined && o.to - o.from > OBJECT_MAX_RANGE) throw new HttpError(400, `from-to longer than ${OBJECT_MAX_RANGE} s: track one shot or one stretch at a time`);
  const label = o.label?.replace(/[\r\n\t]/g, ' ').trim().slice(0, 40);
  const rel = `renders/frames/object_${(o.object ?? 'new').replace(/[^a-z0-9_-]/g, '')}_${o.t.toFixed(2)}.jpg`;
  const sheet = path.join(ref.dir, rel);
  await fs.mkdir(path.dirname(sheet), { recursive: true });
  const res = await run(studio, [
    'track', cut, '--t', String(o.t),
    ...(o.point ? ['--point', o.point.map((v) => String(Math.round(v))).join(',')] : []),
    ...(o.box ? ['--box', o.box.map((v) => String(Math.round(v))).join(',')] : []),
    ...(o.object ? ['--id', o.object] : []),
    ...(label ? ['--label', label] : []),
    ...(o.from !== undefined ? ['--from', String(o.from)] : []),
    ...(o.to !== undefined ? ['--to', String(o.to)] : []),
    ...(o.rate ? ['--rate', String(o.rate)] : []),
    '--sheet', sheet,
  ]);
  const data = await fs.readFile(sheet).catch(() => null);
  return { info: { ...res, sheet_url: `/media/${ref.id}/${rel}` }, image: data ? { data: data.toString('base64'), mimeType: 'image/jpeg' } : null };
}

/** The tracked objects (with t: the ones on screen then, with their boxes). */
export async function listObjects(studio: Studio, id: string, t?: number) {
  const { cut, duration } = await cutOf(studio, id);
  if (t !== undefined) checkTime(t, duration);
  return run(studio, ['list', cut, ...(t !== undefined ? ['--t', String(t)] : [])]);
}

/** A still at t with every tracked object (or one) tinted and outlined. */
export async function seeObjects(studio: Studio, id: string, o: { t: number; object?: string }) {
  const { ref, cut, duration } = await cutOf(studio, id);
  checkTime(o.t, duration);
  checkObjectId(o.object);
  const rel = `renders/frames/objects_${o.t.toFixed(2)}${o.object ? `_${o.object}` : ''}.jpg`;
  const file = path.join(ref.dir, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const res = await run(studio, ['see', cut, '--t', String(o.t), '--out', file, ...(o.object ? ['--id', o.object] : [])]);
  const data = (await fs.readFile(file)).toString('base64');
  return { info: { ...res, url: `/media/${ref.id}/${rel}` }, image: { data, mimeType: 'image/jpeg' } };
}

/** Forget an object (clips that use it then draw nothing). */
export async function removeObject(studio: Studio, id: string, object: string) {
  const { cut } = await cutOf(studio, id);
  checkObjectId(object);
  return run(studio, ['remove', cut, '--id', object]);
}

/** Whether find_space keeps graphics off the object (default on). */
export async function protectObject(studio: Studio, id: string, object: string, on: boolean) {
  const { cut } = await cutOf(studio, id);
  checkObjectId(object);
  return run(studio, ['protect', cut, '--id', object, '--on', on ? '1' : '0']);
}

export interface ObjectOutline {
  object: string;
  label: string;
  colour: string;
  /** key frames: t, box [x0, y0, x1, y1] (fractions, -1 = not seen), outline polygons (fractions) */
  keys: { t: number; b: [number, number, number, number]; poly: [number, number][][] }[];
}

/** Outlines per key frame of a range, for the player's AI view (drawn in the editor only, never exported). */
export async function objectFrames(studio: Studio, id: string, from: number, to: number) {
  const { cut, duration } = await cutOf(studio, id);
  const a = Math.max(0, from);
  const b = Math.min(duration ?? to, to);
  if (!(b >= a)) throw new HttpError(400, `bad range ${from}-${to}: from and to in seconds of the edit, from <= to`);
  if (b - a > OBJECT_VIEW_RANGE) throw new HttpError(400, `at most ${OBJECT_VIEW_RANGE} s at once`);
  const dir = path.join(path.dirname(cut), 'cut.studio', 'objects');
  if (!(await fs.stat(path.join(dir, 'index.json')).catch(() => null))) return { objects: [] as ObjectOutline[] };
  return (await run(studio, ['frames', cut, '--from', String(a), '--to', String(b)])) as { objects: ObjectOutline[] };
}

/** The file with an object's masks for the live preview (made on demand, kept until the track changes). */
export async function objectAtlasFile(studio: Studio, id: string, object: string): Promise<string> {
  const { cut } = await cutOf(studio, id);
  checkObjectId(object);
  const dir = path.join(path.dirname(cut), 'cut.studio', 'objects');
  const src = await fs.stat(path.join(dir, `${object}.npz`)).catch(() => null);
  if (!src) throw new HttpError(404, `no object ${object}`);
  const out = path.join(dir, `${object}.atlas.gz`);
  const have = await fs.stat(out).catch(() => null);
  if (!have || have.mtimeMs < src.mtimeMs) {
    const tmp = `${out}.${process.pid}.part`;
    await run(studio, ['atlas', cut, '--id', object, '--out', tmp]);
    await fs.rename(tmp, out);
  }
  return out;
}
