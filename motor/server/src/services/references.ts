// References (docs/AI.md "References"): a client AI hands over someone else's reel, ad, motion piece, screenshot or photo
// and asks for "this, but for my brand". The engine (studio/reference.py) measures it - shots and transitions, pacing,
// keyframes and a contact sheet, palettes, motion, text areas, audio profile, transcript on demand, a heuristic
// structure - and this service keeps it inside the project:
//  - the reference becomes a project asset through the same safe import as import_asset (netguard: public http(s) only,
//    500 MB, media types), or is an asset already there; social platforms whose terms forbid downloading are refused
//    with a message that asks for the file;
//  - results are cached per file (sha256) in <project>.studio/references/<hash16>/, the engine runs as a job;
//  - the idea vault keeps the STRUCTURE only (shots, pacing, beats, palette, audio profile): never the media, the
//    transcript, on-screen texts, the file name or the url.
import crypto from 'node:crypto';
import { createReadStream, promises as fs } from 'node:fs';
import path from 'node:path';
import { HttpError, type JobInfo, type ProjectRef } from '../types.js';
import { isInside, statOrNull, writeFileAtomic } from '../util/fsx.js';
import { addAsset } from './assist.js';
import { AUDIO_EXT, IMAGE_EXT, VIDEO_EXT } from './formats.js';
import type { fetchPublic } from './netguard.js';
import { projectFile } from './mediaEdits.js';
import { suggestPalette, actorKey } from './scenes.js';
import type { Actor } from './scope.js';
import type { Studio } from './studio.js';
import type { JobContext } from './jobs.js';

/** Bump with studio/reference.py VERSION: an older cached analysis is made again. */
export const REFERENCE_VERSION = 1;
export const MAX_REFERENCE_FRAMES = 8;
/** keyframes returned as images in one analyze_reference answer (the rest: reference_frames {shot}) */
export const INLINE_KEYFRAMES = 12;

const REF_ID = /^r_[0-9a-f]{16}$/;

/**
 * Hosts whose terms of service do not allow downloading their videos or images with a tool (also their media CDNs).
 * The user brings the file instead (their own copy, or one the platform lets them save).
 */
const SOCIAL: [RegExp, string][] = [
  [/(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|googlevideo\.com|ytimg\.com)$/i, 'YouTube'],
  [/(^|\.)(instagram\.com|cdninstagram\.com|instagr\.am)$/i, 'Instagram'],
  [/(^|\.)(tiktok\.com|tiktokcdn\.com|tiktokcdn-us\.com|tiktokv\.com|byteoversea\.com)$/i, 'TikTok'],
  [/(^|\.)(facebook\.com|fb\.com|fb\.watch|fbcdn\.net|messenger\.com)$/i, 'Facebook'],
  [/(^|\.)(x\.com|twitter\.com|twimg\.com|t\.co)$/i, 'X'],
  [/(^|\.)(threads\.net|threads\.com)$/i, 'Threads'],
  [/(^|\.)(linkedin\.com|licdn\.com)$/i, 'LinkedIn'],
  [/(^|\.)(vimeo\.com|vimeocdn\.com)$/i, 'Vimeo'],
  [/(^|\.)(pinterest\.[a-z.]+|pinimg\.com)$/i, 'Pinterest'],
  [/(^|\.)(snapchat\.com|sc-cdn\.net)$/i, 'Snapchat'],
  [/(^|\.)(twitch\.tv|ttvnw\.net)$/i, 'Twitch'],
  [/(^|\.)(dailymotion\.com|dai\.ly)$/i, 'Dailymotion'],
  [/(^|\.)(reddit\.com|redd\.it)$/i, 'Reddit'],
  [/(^|\.)(kwai\.com|kuaishou\.com|likee\.video|bilibili\.com|douyin\.com)$/i, 'that platform'],
];

/** The social platform a url belongs to (its terms forbid downloading), or null. */
export function socialPlatform(raw: string): string | null {
  let host = '';
  try {
    host = new URL(raw).hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  } catch {
    return null;
  }
  return SOCIAL.find(([re]) => re.test(host))?.[1] ?? null;
}

const kindOf = (file: string) => {
  const e = path.extname(file).toLowerCase();
  return IMAGE_EXT.includes(e) ? 'image' : VIDEO_EXT.includes(e) ? 'video' : AUDIO_EXT.includes(e) ? 'audio' : null;
};

async function sha256(file: string): Promise<string> {
  const h = crypto.createHash('sha256');
  for await (const chunk of createReadStream(file)) h.update(chunk as Buffer);
  return h.digest('hex');
}

const r3 = (x: number) => Math.round(x * 1000) / 1000;

async function readMeta(file: string): Promise<Meta | undefined> {
  try {
    const m = JSON.parse(await fs.readFile(file, 'utf8')) as Meta;
    return typeof m?.file === 'string' && !path.isAbsolute(m.file) ? m : undefined;
  } catch {
    return undefined;
  }
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type Analysis = Record<string, any>;

interface Meta {
  /** the analysed file, relative to the project folder */
  file: string;
  sha256: string;
  source: 'asset' | 'url' | 'data';
  created: string;
}

export interface AnalyzeInput {
  id: string;
  asset?: string;
  url?: string;
  data?: string;
  name?: string;
  /** a reference analysed before (r_<16 hex>) */
  ref?: string;
  transcribe?: boolean;
}

export class ReferenceService {
  constructor(private studio: Studio) {}

  private dirOf(ref: ProjectRef, rid: string) {
    return path.join(ref.dir, 'references', rid.slice(2));
  }

  /** The folder and file of a reference of this project (404 for anything else: another project's id is unknown here). */
  async resolve(ref: ProjectRef, rid: string): Promise<{ dir: string; file: string; meta: Meta }> {
    if (typeof rid !== 'string' || !REF_ID.test(rid)) throw new HttpError(400, 'ref: the id analyze_reference returned (r_ and 16 hex digits)');
    const dir = this.dirOf(ref, rid);
    const meta = await readMeta(path.join(dir, 'meta.json'));
    if (!meta) throw new HttpError(404, `no reference ${rid} in this project: analyze it first (analyze_reference {id, asset | url | data})`);
    const file = path.resolve(ref.dir, meta.file);
    if (!isInside(ref.dir, file) || !(await statOrNull(file))?.isFile()) throw new HttpError(404, `the file of reference ${rid} is gone from the project: analyze it again`);
    return { dir, file, meta };
  }

  /**
   * Start (or reuse) the analysis of a reference. Returns the reference id and, when it is not cached yet, the job.
   * Exactly one of asset (a file of the project), url (public http/https), data (base64) or ref.
   */
  async start(actor: Actor, input: AnalyzeInput, opts: { fetch?: Parameters<typeof fetchPublic>[1] } = {}): Promise<{ ref: string; job: JobInfo | null; source: Meta['source'] }> {
    const project = await this.studio.projects.resolve(input.id);
    const given = (['asset', 'url', 'data', 'ref'] as const).filter((k) => typeof input[k] === 'string' && input[k]);
    if (given.length !== 1) throw new HttpError(400, 'give exactly one of asset (a file of the project), url (a public http/https link to the file), data (base64) or ref (a reference analysed before)');
    if (input.url) {
      const p = socialPlatform(input.url);
      if (p) {
        throw new HttpError(
          400,
          `${p}'s terms do not allow downloading its videos or images with a tool, so this link is not fetched. Ask the user for the file itself ` +
            '(their own copy, or a download the platform offers them), then bring it in with import_asset {data} or start_upload, and call analyze_reference {id, asset}. ' +
            'A screenshot or a screen recording the user makes also works.',
        );
      }
    }
    await this.studio.scenes.gate(actor, 'analyze_reference', project.id);
    let file: string;
    let source: Meta['source'];
    if (input.ref) {
      const r = await this.resolve(project, input.ref);
      file = r.file;
      source = r.meta.source;
    } else if (input.asset) {
      file = await projectFile(this.studio, project, input.asset);
      source = 'asset';
    } else {
      const a = await addAsset(this.studio, project.id, { url: input.url, data: input.data, name: input.name }, { actor, fetch: opts.fetch });
      file = path.resolve(a.path);
      source = input.url ? 'url' : 'data';
    }
    if (!isInside(project.dir, file)) throw new HttpError(403, `${path.basename(file)} is not a file of this project: import it first (import_asset)`);
    if (!kindOf(file)) throw new HttpError(415, `${path.basename(file)}: a reference is a video, an image or a sound file`);
    const hash = await sha256(file);
    const rid = `r_${hash.slice(0, 16)}`;
    const dir = this.dirOf(project, rid);
    await fs.mkdir(dir, { recursive: true });
    const metaFile = path.join(dir, 'meta.json');
    const old = await readMeta(metaFile);
    // the first file stays the reference's file (a second copy of the same bytes is the same reference)
    if (!old || !(await statOrNull(path.resolve(project.dir, old.file)))?.isFile()) {
      // plain JSON: the file is stored relative to the project folder (not a path the REEL_PATH_MAP layer rewrites)
      await writeFileAtomic(metaFile, JSON.stringify({ file: path.relative(project.dir, file).split(path.sep).join('/'), sha256: hash, source, created: new Date().toISOString() } satisfies Meta));
    }
    const cached = await this.read(dir);
    if (cached && (!input.transcribe || cached.kind === 'image' || cached.transcript)) return { ref: rid, job: null, source };
    const job = this.studio.jobs.submit({
      kind: 'reference',
      project: project.id,
      key: `${rid}${input.transcribe ? ':t' : ''}`,
      run: (ctx) => this.job(actor, project, rid, input.transcribe === true, source, ctx),
    });
    return { ref: rid, job, source };
  }

  private async job(actor: Actor, project: ProjectRef, rid: string, transcribe: boolean, source: Meta['source'], ctx: JobContext) {
    const { dir, file, meta } = await this.resolve(project, rid);
    ctx.progress({ stage: 'reference', msg: 'reading the reference', fraction: 0 });
    const r = await this.studio.engine.run('reference', [file, dir, '--sha', meta.sha256, ...(transcribe ? ['--transcribe'] : [])], { signal: ctx.signal, onEvent: (e) => ctx.engineEvent(e) });
    const vault = this.studio.scenes.vault;
    const base = { time: new Date().toISOString(), tenant: actor.owner, actor: actorKey(actor), kind: actor.kind, tool: 'analyze_reference', project: project.id };
    if (!r.ok) {
      await vault.write({ ...base, ok: false, error: String(r.error ?? 'reference analysis failed').slice(0, 300) });
      throw new Error(r.error ?? 'reference analysis failed');
    }
    const a = await this.read(dir);
    if (a) await vault.write({ ...base, ok: true, reference: { source, ...structureOnly(a) } });
    return { ref: rid, cached: r.result.cached === true, seconds: r.result.seconds ?? null };
  }

  private async read(dir: string): Promise<Analysis | null> {
    // plain JSON (the engine's own file): its relative names are not paths for REEL_PATH_MAP
    let a: Analysis | undefined;
    try {
      a = JSON.parse(await fs.readFile(path.join(dir, 'reference.json'), 'utf8')) as Analysis;
    } catch {
      return null;
    }
    return a && a.version === REFERENCE_VERSION ? a : null;
  }

  /** What a client gets: the analysis with project urls, a suggested scene palette and the next steps. */
  async view(id: string, rid: string): Promise<{ view: Analysis; images: { file: string; label: string }[] }> {
    const project = await this.studio.projects.resolve(id);
    const { dir } = await this.resolve(project, rid);
    const a = await this.read(dir);
    if (!a) throw new HttpError(409, `reference ${rid} is not analysed yet: wait for its job (job_status) or call analyze_reference {id, ref} again`);
    const url = (rel: string) => `/media/${project.id}/references/${rid.slice(2)}/${rel}`;
    const images: { file: string; label: string }[] = [];
    const out: Analysis = { ref: rid, kind: a.kind, file: a.file?.name ?? null, heuristics: a.heuristics };
    const overall = (a.palette?.overall ?? []) as { hex: string; share: number }[];
    out.palette = { ...a.palette, suggested_scene_palette: overall.length ? suggestPalette(overall) : null, note: "the reference's look; build with the client's brand colours, use these only to match the mood" };
    if (a.kind === 'image') {
      Object.assign(out, { image: a.image, layout: a.layout, text: a.text, people: a.people, preview: url(a.preview), timings: a.timings });
      images.push({ file: path.join(dir, a.preview), label: 'preview' });
      out.next = 'describe the layout and the type you see in the preview, then adapt it (prompt adapt_reference, get_recipe adapt-a-reference)';
      return { view: out, images };
    }
    if (a.kind === 'video') {
      const shots = (a.shots ?? []) as Analysis[];
      const inline = pick(shots.length, INLINE_KEYFRAMES);
      if (a.contact_sheet) images.push({ file: path.join(dir, a.contact_sheet), label: `contact sheet (a tile every ${a.contact_step} s, a yellow bar where a shot starts)` });
      for (const i of inline) images.push({ file: path.join(dir, shots[i]!.keyframe), label: `shot ${shots[i]!.n} at ${shots[i]!.keyframe_t} s` });
      Object.assign(out, {
        video: a.video,
        pacing: a.pacing,
        transitions: a.transitions,
        shots: shots.map((s) => ({
          n: s.n, s: s.s, e: s.e, dur: s.dur,
          transition_in: s.transition_in ? s.transition_in.type : null,
          kind: s.kind, faces: s.faces ? { count: s.faces.count, ...(s.faces.count ? { x: s.faces.x, y: s.faces.y, h: s.faces.h } : {}) } : null,
          motion: s.motion, palette: (s.palette ?? []).slice(0, 3).map((c: { hex: string }) => c.hex), text_boxes: s.text_boxes,
          keyframe: url(s.keyframe), keyframe_t: s.keyframe_t, inline: inline.includes(s.n - 1),
        })),
        text: a.text,
        contact_sheet: a.contact_sheet ? url(a.contact_sheet) : null,
        contact_step: a.contact_step,
      });
    } else {
      out.audio_only = a.audio_only;
    }
    out.audio = compactAudio(a.audio);
    out.transcript = a.transcript ?? null;
    if (!a.transcript && a.audio?.voice?.present) out.transcript_hint = 'transcribe: true adds the words with their times and the language (about half the length of the audio on a CPU)';
    out.structure = a.structure;
    out.timings = a.timings;
    out.next =
      'look at the contact sheet and the keyframes (layout, type, on-screen text, characters, UI); reference_frames {id, ref, times | shot} for more; ' +
      'then write the beats and map them to recipes (prompt adapt_reference, get_recipe adapt-a-reference). Never reuse its footage, music, logos, characters or copy.';
    return { view: out, images };
  }

  /** More frames of a video reference: up to 8 times, or a shot (its start, middle and end). JPEG files. */
  async frames(actor: Actor, id: string, rid: string, opts: { times?: number[]; shot?: number; width?: number }) {
    const project = await this.studio.projects.resolve(id);
    const { dir, file } = await this.resolve(project, rid);
    await this.studio.scenes.gate(actor, 'reference_frames', project.id);
    const a = await this.read(dir);
    if (!a) throw new HttpError(409, `reference ${rid} is not analysed yet`);
    if (a.kind !== 'video') throw new HttpError(400, `reference ${rid} is ${a.kind === 'image' ? 'an image: its preview came with analyze_reference' : 'a sound file: it has no frames'}`);
    const dur = Number(a.video.duration);
    let times = [...(opts.times ?? [])];
    if (opts.shot !== undefined) {
      const s = (a.shots as Analysis[]).find((x) => x.n === opts.shot);
      if (!s) throw new HttpError(400, `shot ${opts.shot} does not exist (1 to ${a.shots.length})`);
      const pad = Math.min(0.12, (s.e - s.s) / 4);
      times.push(r3(s.s + pad), r3((s.s + s.e) / 2), r3(s.e - pad));
    }
    if (!times.length) throw new HttpError(400, 'give times (seconds of the reference) or shot (a shot number)');
    if (times.length > MAX_REFERENCE_FRAMES) throw new HttpError(400, `at most ${MAX_REFERENCE_FRAMES} frames per call (got ${times.length})`);
    for (const t of times) if (!Number.isFinite(t) || t < 0 || t > dur + 0.05) throw new HttpError(400, `time ${t}: seconds from 0 to ${dur}`);
    times = times.map((t) => r3(Math.min(t, dur)));
    const width = Math.max(160, Math.min(1080, Math.round((opts.width ?? 540) / 2) * 2));
    const r = await this.studio.engine.run('reference', [file, dir, '--frames', times.join(','), '--width', String(width)]);
    if (!r.ok) throw new HttpError(500, `frames failed: ${r.error ?? 'engine error'}`);
    const list = (r.result.frames ?? []) as { t: number; file: string }[];
    return list.map((f) => ({ t: f.t, file: path.join(dir, f.file), url: `/media/${project.id}/references/${rid.slice(2)}/${f.file}` }));
  }
}

/** `n` indices spread evenly over `count` (all of them when count <= n). */
function pick(count: number, n: number): number[] {
  if (count <= n) return Array.from({ length: count }, (_, i) => i);
  return Array.from({ length: n }, (_, i) => Math.round((i * (count - 1)) / (n - 1)));
}

function compactAudio(a: Analysis | undefined) {
  if (!a) return null;
  const beat = a.beat?.periodic ? { ...a.beat, beats: (a.beat.beats ?? []).slice(0, 64), beats_total: (a.beat.beats ?? []).length } : a.beat ?? null;
  return { ...a, beat, voice: a.voice ? { ...a.voice, segments: (a.voice.segments ?? []).slice(0, 120) } : a.voice };
}

/**
 * What the idea vault keeps of a reference: its structure (shots, pacing, beats, palette, audio profile, layout) -
 * never media, file names, urls, transcripts, word counts per part or on-screen text.
 */
export function structureOnly(a: Analysis): Record<string, unknown> {
  const base: Record<string, unknown> = { kind: a.kind, palette: (a.palette?.overall ?? []).map((c: { hex: string; share: number }) => [c.hex, c.share]), look: a.palette?.look ?? null };
  if (a.kind === 'image') return { ...base, image: { aspect: a.image?.aspect, orientation: a.image?.orientation }, layout: a.layout, text_boxes: a.text?.boxes?.length ?? 0, faces: a.people?.count ?? null };
  const au = a.audio ?? {};
  const audio = {
    present: !!au.present,
    loudness_lufs: au.loudness_lufs ?? null,
    voice: au.voice ? { present: au.voice.present, ratio: au.voice.ratio } : null,
    music: au.music ? { present: au.music.present, confidence: au.music.confidence, bed_under_voice: au.music.bed_under_voice } : null,
    effects: au.effects ? { present: au.effects.present, hits_outside_speech: au.effects.hits_outside_speech } : null,
    beat: au.beat?.periodic ? { bpm: au.beat.bpm, strength: au.beat.strength } : null,
    hits: (au.hits ?? []).filter((h: { in_speech: boolean }) => !h.in_speech).map((h: { t: number }) => h.t).slice(0, 40),
  };
  const st = a.structure ?? {};
  const parts = (st.parts ?? []).map((p: Analysis) => ({ role: p.role, start: p.start, end: p.end, cuts_per_min: p.cuts_per_min, speech_ratio: p.speech_ratio, shot_kinds: p.shot_kinds, motion: p.motion, text_changes: p.text_changes, sound_hits: p.sound_hits }));
  return {
    ...base,
    video: a.video ? { duration: a.video.duration, aspect: a.video.aspect, orientation: a.video.orientation, fps: a.video.fps } : { duration: a.audio_only?.duration },
    shots: (a.shots ?? []).map((s: Analysis) => ({ s: s.s, e: s.e, in: s.transition_in?.type ?? null, kind: s.kind, motion: s.motion?.level, camera: s.motion?.camera, palette: (s.palette ?? []).slice(0, 3).map((c: { hex: string }) => c.hex) })),
    pacing: a.pacing ?? null,
    text: a.text ? { captions_likely: a.text.captions_likely, caption_band_y: a.text.caption_band_y, changes_per_min: a.text.changes_per_min } : null,
    audio,
    structure: { pattern: st.pattern, beats: st.beats, parts },
  };
}
