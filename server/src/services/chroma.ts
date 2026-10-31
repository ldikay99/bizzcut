// Keying help for a connected model (studio/chroma.py analyze): the screen's colour and kind, how even its light is,
// the emptiest frame (a clean plate candidate), what the key does on a few frames of the stretch with a clip's params
// (screen, removed, solid, see-through, noise left, holes in the subject, spill) with the params worth changing, and a
// contact sheet of frame | matte. Project-scoped like grab_frame: the project is resolved for the caller, the clip must
// be one of its chroma-key clips, and the answer carries no server paths.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError } from '../types.js';
import { FILES } from './projects.js';
import type { Studio } from './studio.js';

/** Longest stretch one analysis samples (s). */
export const KEY_MAX_RANGE = 3600;
const PLAN_KEYS = new Set(['id', 'fx', 'start', 'end', 'track', 'enabled', 'keyframes', 'opacity', 'fade_in', 'fade_out', 'sfx', 'sfx_gain']);

export async function analyzeKey(studio: Studio, id: string, o: { from?: number; to?: number; clip?: string; samples?: number }) {
  const ref = await studio.projects.resolve(id);
  const cut = path.join(ref.dir, FILES.cut);
  if (!(await fs.stat(cut).catch(() => null))) throw new HttpError(409, 'this project has no cut yet (open the video or set the edl first)');
  const tl = await studio.projects.readTimeline(ref).catch(() => null);
  const duration = (tl?.duration as number | undefined) ?? null;
  let from = o.from;
  let to = o.to;
  let params: Record<string, unknown> = {};
  if (o.clip) {
    const plan = await studio.getPlan(id);
    const c = (plan.effects ?? []).find((x) => x.id === o.clip);
    if (!c) throw new HttpError(404, `no clip ${o.clip} in this edit (get_timeline lists the clips)`);
    if (String(c.fx) !== 'chroma-key') throw new HttpError(400, `clip ${o.clip} is ${c.fx}, not chroma-key: give a chroma-key clip, or no clip to analyse with the defaults`);
    for (const [k, v] of Object.entries(c)) if (!PLAN_KEYS.has(k) && !k.startsWith('_') && (typeof v === 'string' || typeof v === 'number')) params[k] = v;
    from ??= Number(c.start);
    to ??= Number(c.end);
  }
  from ??= 0;
  to ??= duration ?? from + 1;
  if (!Number.isFinite(from) || !Number.isFinite(to) || from < 0 || to <= from) throw new HttpError(400, `bad range ${from}-${to}: from and to in seconds of the edit, from < to`);
  if (duration !== null && from >= duration) throw new HttpError(400, `${from} s is after the end of the video (${duration} s)`);
  if (to - from > KEY_MAX_RANGE) throw new HttpError(400, `range longer than ${KEY_MAX_RANGE} s: analyse one stretch at a time`);
  if (duration !== null) to = Math.min(to, duration);
  const n = Math.max(2, Math.min(12, Math.round(o.samples ?? 6)));
  const rel = `renders/frames/key_${from.toFixed(2)}_${to.toFixed(2)}.jpg`;
  const sheet = path.join(ref.dir, rel);
  await fs.mkdir(path.dirname(sheet), { recursive: true });
  const r = await studio.engine.run('chroma', ['analyze', cut, '--from', String(from), '--to', String(to), '--n', String(n), '--params', JSON.stringify(params), '--sheet', sheet]);
  if (!r.ok) throw new HttpError(500, `key analysis failed: ${r.error ?? 'engine error'}`);
  const { file: _file, sheet: sh, ...rest } = r.result as Record<string, unknown>;
  const data = await fs.readFile(sheet).catch(() => null);
  const info = { ...rest, range: { from, to }, clip: o.clip ?? null, ...(data && sh ? { sheet: { ...(sh as object), url: `/media/${ref.id}/${rel}` } } : {}) };
  return { info, image: data ? { data: data.toString('base64'), mimeType: 'image/jpeg' } : null };
}
