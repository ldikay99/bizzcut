// What the chat's model knows about the video before it edits (the analyze_video tool): the shots with their cut
// times, the framing of each shot (close-up / medium / wide) and where the face and head are in it (the project's face
// track: the editor's preview meta), the room around the head, the window inside each shot where a camera move fits,
// what is said (sentences with times), the clips already on the timeline, and one contact sheet with a frame of every
// shot. The same shots and cuts feed the editing rules (chat/rules.ts) that keep camera moves inside one shot and
// transitions on the cuts.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { cleanEnv } from '../config.js';
import { grabFrames, timelineInfo } from '../services/assist.js';
import { CHIN, EYES, TOP, percentile, readFaceTrack, type Face, type FaceTrack } from '../services/pushframe.js';
import { bodyShots, type ShotBody } from '../services/body.js';
import type { Studio } from '../services/studio.js';

/** Margin kept between a camera move and a cut (s). */
export const CUT_MARGIN = 0.3;
/** Two cuts closer than this are one cut (s). */
const SAME_CUT = 0.12;
/** Words given with their times at most (about 12 minutes of talk); longer videos get the sentences only. */
const MAX_TIMED_WORDS = 2000;

/** The words of s-e as "word@start" (edit seconds). */
export function timedText(words: { w?: string; s?: number }[], s: number, e: number): string {
  return words
    .filter((w) => typeof w.s === 'number' && typeof w.w === 'string' && w.s >= s - 0.05 && w.s < e - 0.01)
    .map((w) => `${String(w.w).trim()}@${w.s!.toFixed(2)}`)
    .join(' ');
}

/** Frames of the contact sheet at most (one per shot; long videos get evenly picked shots). */
const SHEET_FRAMES = 12;

export interface Shot {
  n: number;
  start: number;
  end: number;
}

/** The structure the editing rules need: the shots in edit time, every cut of the picture (camera changes and
 *  edit cuts: camera moves stay away from all of them) and the edit's own cuts (between two pieces of the edit: the
 *  only places the editor takes a transition). */
export interface Bounds {
  duration: number | null;
  shots: Shot[];
  cuts: number[];
  editCuts: number[];
}

export interface ShotInfo extends Shot {
  len: number;
  framing?: 'close-up' | 'medium' | 'wide';
  /** fractions of the frame: face centre x, top of the head, eyes, chin */
  face?: { x: number; head_top: number; eyes: number; chin: number; width: number };
  /** free space around the head, fractions of the frame */
  room?: { above_head: number; below_chin: number; left: number; right: number };
  place?: string;
  camera_window: [number, number] | null;
  says: string;
  /** the body: share of the shot with hands in view, how much the person moves, hand gestures with times, the
   *  largest free areas (pixels of a 1080-wide frame) */
  body?: { hands_visible: number; moves: string; gestures?: ShotBody['gestures']; free: string[] };
}

const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;

/** Shots and cuts of the edited video: the analysis shots (camera changes) and the edit's own cuts, merged. */
export function boundsFrom(duration: number | null, shots: { start: number; end: number }[], editCuts: number[]): Bounds {
  const raw = [...shots.map((s) => s.start), ...editCuts].filter((t) => t > SAME_CUT && (duration === null || t < duration - SAME_CUT)).sort((a, b) => a - b);
  const cuts: number[] = [];
  for (const t of raw) if (!cuts.length || t - cuts[cuts.length - 1]! > SAME_CUT) cuts.push(r3(t));
  const end = duration ?? (shots.length ? Math.max(...shots.map((s) => s.end)) : 0);
  const edges = [0, ...cuts, end];
  const out: Shot[] = [];
  for (let i = 0; i + 1 < edges.length; i++) if (edges[i + 1]! - edges[i]! > 0.01) out.push({ n: out.length + 1, start: r3(edges[i]!), end: r3(edges[i + 1]!) });
  return { duration, shots: out, cuts, editCuts: [...new Set(editCuts.map(r3))].sort((a, b) => a - b) };
}

/** The window inside a shot where a camera move fits (CUT_MARGIN from both cuts; the video's ends need none). */
export function cameraWindow(s: Shot, duration: number | null): [number, number] | null {
  const a = s.start > 0 ? s.start + CUT_MARGIN : 0;
  const b = duration !== null && s.end >= duration - 0.01 ? s.end : s.end - CUT_MARGIN;
  return b - a >= 0.6 ? [r2(a), r2(b)] : null;
}

/** Framing of a shot from the height of the head (top of the head to the chin) in the frame. */
export function framingOf(headHeight: number): 'close-up' | 'medium' | 'wide' {
  return headHeight >= 0.3 ? 'close-up' : headHeight >= 0.14 ? 'medium' : 'wide';
}

/** Where the face is in one shot (fractions of the frame), from the face track. Null when the track has no frames there. */
export function faceInShot(t: FaceTrack, s: Shot): Pick<ShotInfo, 'face' | 'room' | 'framing' | 'place'> | null {
  const i0 = Math.max(0, Math.ceil(s.start * t.fps));
  const i1 = Math.min(t.n, Math.ceil(s.end * t.fps));
  if (i1 <= i0) return null;
  const step = Math.max(1, Math.ceil((i1 - i0) / 200));
  const faces: Face[] = [];
  for (let i = i0; i < i1; i += step) {
    const k = i * 3;
    const fx = t.face[k];
    const fy = t.face[k + 1];
    const fw = t.face[k + 2];
    if (typeof fx !== 'number' || typeof fy !== 'number' || typeof fw !== 'number' || fw <= 0) continue;
    faces.push([fx * t.W, fy * t.H, fw * t.W]);
  }
  if (!faces.length) return null;
  const med = (f: (x: Face) => number) => percentile(faces.map(f), 50);
  const cx = med((f) => f[0]);
  const width = med((f) => f[2]) / t.W;
  const face = {
    x: r2(cx / t.W),
    head_top: r2(Math.max(0, med((f) => f[1] - TOP * f[2]) / t.H)),
    eyes: r2(med((f) => f[1] - EYES * f[2]) / t.H),
    chin: r2(Math.min(1, med((f) => f[1] + CHIN * f[2]) / t.H)),
    width: r2(width),
  };
  const room = {
    above_head: face.head_top,
    below_chin: r2(1 - face.chin),
    left: r2(Math.max(0, face.x - width / 2)),
    right: r2(Math.max(0, 1 - face.x - width / 2)),
  };
  // the person comes closer or moves away inside the shot (a zoom or a move in the footage itself)
  const ws = faces.map((f) => f[2]);
  const changes = percentile(ws, 90) > percentile(ws, 10) * 1.35;
  const framing = framingOf(face.chin - face.head_top);
  const place =
    room.above_head >= 0.2
      ? `text or a small graphic fits above the head (top ${Math.round(room.above_head * 100)} % of the frame is free)`
      : `little room above the head (${Math.round(room.above_head * 100)} %): put graphics behind the person (kinetic, backdrop-word, spotlight), in a split layout (split-screen, broll-split, split-headline) or low, never over the face`;
  return { face, room, framing, place: changes ? `${place}; the framing changes inside this shot: check the moment with grab_frame` : place };
}

/** One JPEG with a frame of each listed time, in a grid (left to right, top to bottom). */
async function contactSheet(studio: Studio, id: string, dir: string, times: number[]): Promise<{ data: string; mimeType: string } | null> {
  if (!times.length) return null;
  const frames: string[] = [];
  for (let i = 0; i < times.length; i += 8) {
    for (const f of await grabFrames(studio, id, times.slice(i, i + 8), 180)) frames.push(f.file);
  }
  const key = createHash('sha256').update(JSON.stringify(times)).digest('hex').slice(0, 12);
  const tmp = path.join(dir, 'renders', 'frames', `sheet_${key}`);
  await fs.mkdir(tmp, { recursive: true });
  try {
    for (const [i, f] of frames.entries()) await fs.copyFile(f, path.join(tmp, `f_${String(i + 1).padStart(2, '0')}.jpg`));
    const cols = Math.min(6, frames.length);
    const rows = Math.ceil(frames.length / cols);
    const out = path.join(tmp, 'sheet.jpg');
    await new Promise<void>((resolve, reject) => {
      const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-start_number', '1', '-i', path.join(tmp, 'f_%02d.jpg'), '-vf', `tile=${cols}x${rows}:padding=4:color=white`, '-frames:v', '1', '-q:v', '5', out], {
        env: cleanEnv(),
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'pipe'],
      });
      let err = '';
      ff.stderr.setEncoding('utf8');
      ff.stderr.on('data', (d: string) => (err += d));
      ff.on('error', reject);
      ff.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim().slice(-200)))));
    });
    return { data: (await fs.readFile(out)).toString('base64'), mimeType: 'image/jpeg' };
  } catch {
    return null;
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => undefined);
  }
}

/** The project's bounds (shots and cuts in edit time), for the rules. */
export async function projectBounds(studio: Studio, id: string): Promise<Bounds> {
  const tl = await timelineInfo(studio, id);
  return boundsFrom(tl.duration, tl.shots, tl.cuts.map((c) => c.t));
}

interface PlanClip {
  id: string;
  fx: string;
  start: number;
  end: number;
  enabled?: boolean;
  params?: Record<string, unknown>;
  [k: string]: unknown;
}

/** A clip in a few words for the model (text clips keep their words). */
function clipLine(c: PlanClip): string {
  const p = (c.params ?? c) as Record<string, unknown>;
  const words = typeof p.text === 'string' ? ` "${p.text.slice(0, 40)}"` : typeof p.name === 'string' ? ` ${p.name}` : '';
  return `${c.id} ${c.fx}${words} ${c.start.toFixed(2)}-${c.end.toFixed(2)}`;
}

/**
 * analyze_video: everything the model needs to plan an edit, in one answer (text) plus one contact sheet (image).
 * `plan` is the version's plan (the clips already there); `lanes` maps an effect to its row.
 */
export async function analyzeVideo(studio: Studio, id: string, o: { plan?: { effects?: PlanClip[] } | null; laneOf?: (fx: string) => string; sheet?: boolean; body?: boolean } = {}) {
  const ref = await studio.projects.resolve(id);
  const tl = await timelineInfo(studio, id);
  const bounds = boundsFrom(tl.duration, tl.shots, tl.cuts.map((c) => c.t));
  const track = await readFaceTrack(ref.dir).catch(() => null);
  // the face track is per frame of the edited video: it only fits when its length is the video's
  const trackOk = !!track && tl.duration !== null && Math.abs(track.n / track.fps - tl.duration) < 0.5;
  let matte = false;
  try {
    matte = (await fs.readdir(path.join(ref.dir, 'cut.studio', 'preview', 'matte'))).length > 0;
  } catch {
    matte = false;
  }
  const sentences = (tl.sentences ?? []) as { s: number; e: number; text: string }[];
  // every word with its start, when that stays short (a long video keeps the sentences only)
  const words = ((await studio.getTranscript(id).catch(() => null))?.words ?? []) as { w?: string; s?: number }[];
  const timed = words.length > 0 && words.length <= MAX_TIMED_WORDS;
  const saysIn = (s: Shot) =>
    sentences
      .filter((x) => x.e > s.start + 0.05 && x.s < s.end - 0.05)
      .map((x) => x.text)
      .join(' ')
      .slice(0, 100);
  const shots: ShotInfo[] = bounds.shots.map((s) => {
    const info: ShotInfo = { ...s, len: r2(s.end - s.start), camera_window: cameraWindow(s, bounds.duration), says: saysIn(s) };
    const f = trackOk ? faceInShot(track!, s) : null;
    if (f) Object.assign(info, f);
    return info;
  });
  // the body of each shot (studio/body.py): computed once per cut and cached; the edit goes on without it on failure
  const bodies = o.body === false ? null : await bodyShots(studio, id, bounds.cuts).catch(() => null);
  if (bodies) {
    for (const sh of shots) {
      const b = bodies.find((x) => Math.abs(x.start - sh.start) < 0.06);
      if (!b) continue;
      sh.body = {
        hands_visible: b.hands_visible,
        moves: b.moves,
        ...(b.gestures.length ? { gestures: b.gestures.slice(0, 6) } : {}),
        free: b.free.slice(0, 2).map((z) => `${z.where}: x ${z.x}, y ${z.y}, ${z.w} x ${z.h} px`),
      };
    }
  }
  const clips = (o.plan?.effects ?? []).filter((c) => c.enabled !== false && c.fx !== 'captions');
  const captions = (o.plan?.effects ?? []).filter((c) => c.enabled !== false && c.fx === 'captions');
  const rows: Record<string, string[]> = {};
  for (const c of [...clips].sort((a, b) => a.start - b.start)) (rows[o.laneOf?.(c.fx) ?? 'overlay'] ??= []).push(clipLine(c));

  let pick = shots;
  if (pick.length > SHEET_FRAMES) {
    const stepN = pick.length / SHEET_FRAMES;
    pick = Array.from({ length: SHEET_FRAMES }, (_, i) => shots[Math.floor(i * stepN)]!);
  }
  const times = pick.map((s) => r2(s.start + (s.end - s.start) / 2));
  const sheet = o.sheet === false ? null : await contactSheet(studio, id, ref.dir, times).catch(() => null);

  const result = {
    duration: bounds.duration,
    cuts: bounds.cuts,
    transition_cuts: bounds.editCuts,
    cuts_note:
      bounds.editCuts.length < bounds.cuts.length
        ? `cuts = every change of picture (camera moves keep away from all of them); transition_cuts = the cuts between two pieces of the edit, the only places a transition goes. The other cuts (${bounds.cuts.filter((c) => !bounds.editCuts.some((e) => Math.abs(e - c) < 0.12)).map((c) => c.toFixed(2)).join(', ')} s) are camera changes recorded inside one piece: no transition can go there; say so if the user asks for transitions on them`
        : 'every cut is a cut of the edit: a transition may go on any of them',
    shots,
    ...(timed ? { said: 'every sentence with each word and the second it starts ("word@12.34"): place things exactly when the words are said, no need to look phrases up' } : {}),
    sentences: sentences.map((x) => ({ s: r2(x.s), e: r2(x.e), text: timed ? timedText(words, x.s, x.e) || x.text : x.text })),
    on_timeline: { captions: captions.length ? captions.map((c) => `${c.id} ${c.start.toFixed(1)}-${c.end.toFixed(1)}`).join(', ') : 'no captions', ...rows },
    behind_person: matte ? 'available (the person is cut out: kinetic, backdrop-word, spotlight, led-sign draw behind the head)' : 'the cut-out of the person is not ready yet: behind-the-person effects may draw in front until the editor prepares it',
    ...(bodies ? { body_data: 'per shot: hands_visible (share of the shot), moves (little / some / a lot), gestures (t, kind: point with direction / open_palm / fist, raised), free = the largest areas clear of the person for the whole shot (pixels of a 1080-wide frame, x, y = top-left). For one graphic call find_space with its size and times.' } : {}),
    face_data: trackOk ? 'from the face track (fractions of the frame: 0 = top / left, 1 = bottom / right)' : 'not available: look at the contact sheet and grab_frame to see where the face is',
    ...(sheet ? { contact_sheet: `one frame from the middle of each shot, left to right then top to bottom: ${pick.map((s, i) => `shot ${s.n} at ${times[i]!.toFixed(1)} s`).join(', ')}` } : {}),
    rules: `camera moves stay inside one shot, inside its camera_window (never across or on a cut, ${CUT_MARGIN} s margin); transitions only at a time listed in transition_cuts, one per cut; graphics never over the face, head, chest or hands (find_space gives the free places)`,
  };
  return { result, images: sheet ? [sheet] : [], bounds };
}
