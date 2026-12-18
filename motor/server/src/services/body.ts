// Eyes for the AI (studio/body.py): where the person's body and hands are in the edited video, what the hands do,
// and where a graphic fits without covering the head, face, chest or hands. Computed on demand by the engine for the
// range asked (samples every 0.2 s, cached next to the cut), so opening a project never pays for it.
// Project-scoped like grab_frame: the project is resolved for the caller, the answers carry no server paths.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { HttpError } from '../types.js';
import { projectMediaFile } from '../http/preview.js';
import { FILES } from './projects.js';
import type { Studio } from './studio.js';

/** Reference frame of every answer: 1080 px wide, the height follows the video's aspect. */
export const BODY_REF_W = 1080;
/** Longest range one call tracks (s): a longer one is refused with a hint (the cache makes repeated calls cheap). */
export const BODY_MAX_RANGE = 600;

async function cutOf(studio: Studio, id: string) {
  const ref = await studio.projects.resolve(id);
  const cut = path.join(ref.dir, FILES.cut);
  if (!(await fs.stat(cut).catch(() => null))) throw new HttpError(409, 'this project has no cut yet (open the video or set the edl first)');
  const tl = await studio.projects.readTimeline(ref).catch(() => null);
  return { ref, cut, duration: (tl?.duration as number | undefined) ?? null };
}

function checkRange(from: number, to: number, duration: number | null) {
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to < from) throw new HttpError(400, `bad range ${from}-${to}: from and to in seconds of the edit, from <= to`);
  if (duration !== null && from > duration + 0.05) throw new HttpError(400, `${from} s is after the end of the video (${duration} s)`);
  if (to - from > BODY_MAX_RANGE) throw new HttpError(400, `range longer than ${BODY_MAX_RANGE} s: ask for one shot or one stretch at a time`);
}

/** The version's plan for the engine, so answers follow its framing and camera moves (the finished frame). A plan
 *  that cannot be written (a version without one) leaves the raw footage positions. */
async function planArgs(studio: Studio, ref: Awaited<ReturnType<Studio['projects']['resolve']>>): Promise<string[]> {
  try {
    const version = (await studio.projects.target(ref)).id;
    return ['--plan', await studio.writeRenderPlan(ref, `body-${version}`, version)];
  } catch {
    return [];
  }
}

async function run(studio: Studio, args: string[]) {
  const r = await studio.engine.run('body', args);
  if (!r.ok) throw new HttpError(500, `body tracking failed: ${r.error ?? 'engine error'}`);
  const { frame: _f, file: _file, ...rest } = r.result as Record<string, unknown>;
  return rest;
}

/** Body, protected regions and hand gestures at one moment. */
export async function bodyAt(studio: Studio, id: string, t: number) {
  const { ref, cut, duration } = await cutOf(studio, id);
  checkRange(t, t, duration);
  return run(studio, ['at', cut, '--t', String(t), ...(await planArgs(studio, ref))]);
}

/** Where a w x h graphic (pixels of a 1080-wide frame) fits for the whole range, best first. */
export async function findSpace(studio: Studio, id: string, o: { from: number; to: number; w: number; h: number; platform?: string }) {
  const { ref, cut, duration } = await cutOf(studio, id);
  checkRange(o.from, o.to, duration);
  if (!(o.w > 0 && o.h > 0)) throw new HttpError(400, 'give w and h in pixels of a 1080-wide frame');
  return run(studio, ['space', cut, '--from', String(o.from), '--to', String(o.to), '--w', String(Math.round(o.w)), '--h', String(Math.round(o.h)), ...(o.platform ? ['--platform', o.platform] : []), ...(await planArgs(studio, ref))]);
}

/** The largest free areas of a range. */
export async function freeZones(studio: Studio, id: string, o: { from: number; to: number; platform?: string }) {
  const { ref, cut, duration } = await cutOf(studio, id);
  checkRange(o.from, o.to, duration);
  return run(studio, ['zones', cut, '--from', String(o.from), '--to', String(o.to), ...(o.platform ? ['--platform', o.platform] : []), ...(await planArgs(studio, ref))]);
}

/** A still at t with the skeleton, protected regions, free space and (with w, h) the best place drawn on it. */
export async function seeBody(studio: Studio, id: string, o: { t: number; w?: number; h?: number; platform?: string }) {
  const { ref, cut, duration } = await cutOf(studio, id);
  checkRange(o.t, o.t, duration);
  const rel = `renders/frames/body_${o.t.toFixed(2)}${o.w && o.h ? `_${Math.round(o.w)}x${Math.round(o.h)}` : ''}.jpg`;
  const file = path.join(ref.dir, rel);
  await fs.mkdir(path.dirname(file), { recursive: true });
  const res = await run(studio, ['see', cut, '--t', String(o.t), '--out', file, ...(o.w && o.h ? ['--w', String(Math.round(o.w)), '--h', String(Math.round(o.h))] : []), ...(o.platform ? ['--platform', o.platform] : []), ...(await planArgs(studio, ref))]);
  const data = (await fs.readFile(file)).toString('base64');
  return { info: { ...res, url: `/media/${ref.id}/${rel}` }, image: { data, mimeType: 'image/jpeg' } };
}

export interface ShotBody {
  start: number;
  end: number;
  hands_visible: number;
  moves: string;
  gestures: { t: number; kind?: string; hand?: string; direction?: string; raised?: boolean }[];
  free: { x: number; y: number; w: number; h: number; where: string; share: number }[];
}

/** Per shot: hands, gestures with times, movement and free zones (for analyze_video). Null when it cannot run. */
export async function bodyShots(studio: Studio, id: string, cuts: number[]): Promise<ShotBody[] | null> {
  const { ref, cut, duration } = await cutOf(studio, id);
  if (duration !== null && duration > BODY_MAX_RANGE) return null;
  const r = await run(studio, ['shots', cut, '--cuts', cuts.map((c) => c.toFixed(3)).join(','), ...(await planArgs(studio, ref))]);
  return (r.shots as ShotBody[] | undefined) ?? null;
}

/** Longest range the editor's AI view asks for at once (s). */
export const BODY_VIEW_RANGE = 60;

export interface BodySample {
  t: number;
  /** the main person's 33 points (fractions of the frame), null where not visible; null = nobody */
  p: ([number, number] | null)[] | null;
  /** hands: 21 points each */
  h: [number, number][][];
  /** protected regions: k = face | head | chest | hand, b = [x0, y0, x1, y1] fractions */
  r: { k: string; b: [number, number, number, number] }[];
  /** the largest free zones of that moment, [x0, y0, x1, y1] fractions */
  z: [number, number, number, number][];
}

/** Every body sample of a range, for the player's AI view (drawn in the editor only, never exported). */
export async function bodyFrames(studio: Studio, id: string, from: number, to: number, src?: string) {
  if (src) return clipBodyFrames(studio, id, from, to, src);
  const { cut, duration } = await cutOf(studio, id);
  const a = Math.max(0, from);
  const b = Math.min(duration ?? to, to);
  if (!(b >= a)) throw new HttpError(400, `bad range ${from}-${to}: from and to in seconds of the edit, from <= to`);
  if (b - a > BODY_VIEW_RANGE) throw new HttpError(400, `at most ${BODY_VIEW_RANGE} s at once`);
  const r = await run(studio, ['frames', cut, '--from', String(a), '--to', String(b)]);
  return r as { step: number; skeleton: [number, number][]; hand_bones: [number, number][]; samples: BodySample[]; cuts?: number[] };
}

/** Which graphics of the active version cover the head, face, chest or hands, and when (engine stills of the
 *  finished frame at a few moments of each graphic). Slow on a video the engine has not tracked yet. */
export async function checkCover(studio: Studio, id: string, o: { from?: number; to?: number } = {}) {
  const { ref, cut, duration } = await cutOf(studio, id);
  const from = o.from ?? 0;
  const to = o.to ?? duration ?? 1e9;
  checkRange(from, Math.min(to, from + BODY_MAX_RANGE), duration);
  const plan = await planArgs(studio, ref);
  if (!plan.length) throw new HttpError(409, 'this version has no plan to check yet');
  return run(studio, ['cover', cut, '--from', String(from), '--to', String(to), ...plan]);
}

/** The body in another video of the project (a media clip's file), seconds of THAT file: the AI view draws it where the
 *  clip shows it. Cached inside the project (cut.studio/body_src), never next to the file. */
async function clipBodyFrames(studio: Studio, id: string, from: number, to: number, src: string) {
  const ref = await studio.projects.resolve(id);
  // "@source": the project's own video as the editor plays it (its web copy, else the file): the player shows it
  // through the edited pieces while the cut does not match the open version
  let abs: string;
  if (src === '@source') {
    const web = path.join(ref.dir, FILES.webSource);
    abs = (await fs.stat(web).catch(() => null)) ? web : ref.source ?? '';
    if (!abs) throw new HttpError(404, 'this project has no source video');
  } else abs = await projectMediaFile(studio, ref, src);
  const st = await fs.stat(abs).catch(() => null);
  if (!st) throw new HttpError(404, 'that file is not there');
  const a = Math.max(0, from);
  const b = Math.max(a, to);
  if (b - a > BODY_VIEW_RANGE) throw new HttpError(400, `at most ${BODY_VIEW_RANGE} s at once`);
  const key = createHash('sha1').update(`${abs}|${st.size}|${st.mtimeMs}`).digest('hex').slice(0, 16);
  const cache = path.join(ref.dir, 'cut.studio', 'body_src', `${key}.json`);
  await fs.mkdir(path.dirname(cache), { recursive: true });
  const r = await run(studio, ['frames', abs, '--from', String(a), '--to', String(b), '--cache', cache]);
  return r as { step: number; skeleton: [number, number][]; hand_bones: [number, number][]; samples: BodySample[]; cuts?: number[] };
}
