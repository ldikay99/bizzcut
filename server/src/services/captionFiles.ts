// Caption files (SRT / WebVTT) of a project, built from its edited words (words_out.json: {w, s, e} in edit time) with
// the chunk rule of the engine's captions effect (vendor/textlayout.py chunk_words), so the file matches the burnt-in
// captions: a chunk ends when it holds `max` words (a word written without spaces - Chinese, Japanese, Thai, Lao,
// Khmer, Myanmar - counts a third per grapheme, at least a third), after a word ending in punctuation of any script,
// or before a pause over 0.35 s. UTF-8 without BOM, "\n" line ends.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Word } from '../types.js';
import { exportsDir } from './projects.js';
import type { Studio } from './studio.js';
import { HttpError } from '../types.js';
import { assertSafeOutput } from './scope.js';

/** Code points of scripts written without spaces between words (CJK, kana, Thai, Lao, Khmer, Myanmar, half-width kana). */
const NO_SPACE = /[฀-໿က-႟ក-៿぀-ヿ㐀-䶿一-鿿豈-﫿ｦ-ﾟ]/u;
/** A chunk breaks after a word ending with one of these (Latin, CJK full-width, Arabic, Devanagari). */
const BREAK_AFTER = new Set([...'.,?!:;。、！？，：；،؛؟।॥']);
const GAP = 0.35;
const HOLD = 0.45;
const LEAD = 0.06;

export interface Cue {
  start: number;
  end: number;
  text: string;
}

const graphemes = (() => {
  const seg = typeof Intl !== 'undefined' && 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;
  return (s: string) => (seg ? [...seg.segment(s)].length : Array.from(s).length);
})();

export const isNoSpace = (w: string) => NO_SPACE.test(w);

/** How much of a chunk a word fills: 1, or a third per grapheme for words of scripts without spaces (at least 1/3). */
export function wordWeight(w: string): number {
  return isNoSpace(w) ? Math.max(1, graphemes(w)) / 3 : 1;
}

/** Timed words -> caption cues (the chunk rule above; text joined with spaces, without them between no-space words). */
export function captionCues(input: Word[], max = 3): Cue[] {
  const ws = input.filter((w) => w && typeof w.w === 'string' && w.w.trim() && Number.isFinite(w.s) && Number.isFinite(w.e)).map((w) => ({ ...w, w: w.w.trim().normalize('NFC') }));
  const groups: (typeof ws)[] = [];
  let cur: typeof ws = [];
  let weight = 0;
  ws.forEach((w, i) => {
    cur.push(w);
    weight += wordWeight(w.w);
    const next = ws[i + 1];
    const last = Array.from(w.w).pop() ?? '';
    if (weight >= max - 1e-9 || BREAK_AFTER.has(last) || !next || next.s - w.e > GAP) {
      groups.push(cur);
      cur = [];
      weight = 0;
    }
  });
  return groups.map((ch, k) => {
    let text = '';
    ch.forEach((w, j) => {
      if (j > 0 && !(isNoSpace(ch[j - 1]!.w) && isNoSpace(w.w))) text += ' ';
      text += w.w;
    });
    const start = Math.max(0, ch[0]!.s);
    let end = ch[ch.length - 1]!.e + HOLD;
    const nxt = groups[k + 1];
    if (nxt) end = Math.min(end, nxt[0]!.s - LEAD);
    // a next chunk that starts at once: at least a frame on screen
    return { start, end: Math.max(end, start + 0.04), text };
  });
}

function stamp(t: number, sep: ',' | '.'): string {
  const ms = Math.max(0, Math.round(t * 1000));
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  const pad = (n: number, l = 2) => String(n).padStart(l, '0');
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

export function toSrt(cues: Cue[]): string {
  return cues.map((c, i) => `${i + 1}\n${stamp(c.start, ',')} --> ${stamp(c.end, ',')}\n${c.text}\n`).join('\n');
}

export function toVtt(cues: Cue[]): string {
  // "-->" inside a cue would end its timing line
  return `WEBVTT\n\n${cues.map((c) => `${stamp(c.start, '.')} --> ${stamp(c.end, '.')}\n${c.text.replace(/-->/g, '->')}\n`).join('\n')}`;
}

export type CaptionFormat = 'srt' | 'vtt';

/** `max` of the version's captions clip (its "Words per chunk"), else 3 */
function maxOf(plan: { effects?: { fx?: string; max?: unknown }[] } | null): number {
  const c = plan?.effects?.find((e) => e?.fx === 'captions');
  const n = Math.round(Number(c?.max));
  return Number.isFinite(n) && n >= 1 && n <= 8 ? n : 3;
}

/** The caption file of a project (its edited words; `max` default: the captions clip's, else 3). */
export async function captionFile(studio: Studio, id: string, format: CaptionFormat, opts: { max?: number } = {}) {
  if (format !== 'srt' && format !== 'vtt') throw new HttpError(400, 'format: srt or vtt');
  const ref = await studio.projects.resolve(id);
  const { words } = await studio.projects.readWords(ref);
  if (!words.length) throw new HttpError(409, 'this project has no words yet: transcribe it first (transcribe / POST /api/projects/{id}/transcribe)');
  const plan = await studio.projects.readPlan(ref).catch(() => null);
  const max = opts.max !== undefined && Number.isFinite(Number(opts.max)) ? Math.max(1, Math.min(8, Math.round(Number(opts.max)))) : maxOf(plan as never);
  const cues = captionCues(words, max);
  const text = format === 'srt' ? toSrt(cues) : toVtt(cues);
  return { ref, format, max, cues: cues.length, text };
}

/** Save the caption file next to the exports (`<name>_<VERSION>_captions.srt|vtt`): list_downloads links it. */
export async function saveCaptionFile(studio: Studio, id: string, format: CaptionFormat, opts: { max?: number } = {}) {
  const r = await captionFile(studio, id, format, opts);
  const version = (await studio.projects.target(r.ref)).id;
  const dir = exportsDir(r.ref);
  await fs.mkdir(dir, { recursive: true });
  const file = path.join(dir, `${r.ref.stem.replace(/\.proxy$/i, '')}_${version.toUpperCase()}_captions.${format}`);
  assertSafeOutput(studio, r.ref, file);
  await fs.writeFile(file, r.text, 'utf8');
  return { ...r, file };
}
