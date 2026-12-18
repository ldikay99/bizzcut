// Highlights of a long video for shorts (docs/AI.md "Shorts from a long video"): every run of whole sentences inside
// the asked length is a candidate, measured from the words and their times (speech rate against the video's own,
// how many words the first 3 s get out, numbers and questions said, how loud it is against the rest when the
// waveform is there, whether it opens leaning on earlier context and whether it ends on a sentence end). The
// connected model judges the shortlist on the hook alone, whether a stranger can follow it and whether it pays off;
// nothing is cut here. Language-neutral measures; phrases that lean on earlier context are given in the language of
// the video by the caller (English defaults).
import path from 'node:path';
import { HttpError, type Word } from '../types.js';
import { readJson } from '../util/fsx.js';
import type { Studio } from './studio.js';
import { nwords } from './retakes.js';

const HOOK_S = 3;
const r2 = (x: number) => Math.round(x * 100) / 100;
const r3 = (x: number) => Math.round(x * 1000) / 1000;
const ends = (t: string) => /[.?!。？！]["')\]]*$/.test(t.trim());
export const CONTEXT_OPENERS = ['as i said', 'like i said', "that's why", 'that is why', 'this one', 'so yeah', 'and then', 'also', 'anyway', 'which is why', 'because of that', 'so that'];

interface Sentence {
  a: number;
  b: number;
  s: number;
  e: number;
  text: string;
}

function sentences(words: Word[]): Sentence[] {
  const out: Sentence[] = [];
  let a = 0;
  words.forEach((w, i) => {
    const next = words[i + 1];
    if (!next || ends(w.w) || next.s - w.e > 1.2) {
      out.push({ a, b: i, s: words[a]!.s, e: w.e, text: words.slice(a, i + 1).map((x) => x.w.trim()).join(' ') });
      a = i + 1;
    }
  });
  return out;
}

export interface HighlightOptions {
  min?: number;
  max?: number;
  count?: number;
  /** phrases that lean on earlier context in the language of the video ("como te dije", "por eso") */
  context_openers?: string[];
}

export async function findHighlights(studio: Studio, id: string, opts: HighlightOptions = {}) {
  const ref = await studio.projects.resolve(id);
  const { words } = await studio.projects.readWords(ref);
  if (words.length < 20) throw new HttpError(409, words.length ? `only ${words.length} words: highlights need a longer talk` : 'this project has no words yet: transcribe it first (transcribe {id, wait: true})');
  const lo = Math.max(5, opts.min ?? 20);
  const hi = Math.max(lo + 1, Math.min(180, opts.max ?? 40));
  const count = Math.max(1, Math.min(20, opts.count ?? 8));
  const sents = sentences(words);
  const total = words[words.length - 1]!.e - words[0]!.s;
  const medWpm = (words.length / Math.max(1, total)) * 60;
  // loudness per second from the waveform the editor uses (when there): energy of a candidate against the video
  // waveform.json is the cut's (edit time), written by services/waveform.ts when the editor first asks for it
  const wf = await readJson<{ peaks?: number[]; rate?: number }>(path.join(ref.dir, 'waveform.json')).catch(() => null);
  const peaks = Array.isArray(wf?.peaks) ? wf!.peaks! : null;
  const rate = Number(wf?.rate) || 0;
  const level = (s: number, e: number) => {
    if (!peaks || !rate) return null;
    const xs = peaks.slice(Math.floor(s * rate), Math.ceil(e * rate)).map((x) => Math.abs(Number(x)) || 0);
    return xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null;
  };
  const whole = level(words[0]!.s, words[words.length - 1]!.e);
  const openers = [...CONTEXT_OPENERS, ...(opts.context_openers ?? [])].map((x) => nwords(x).join(' ')).filter(Boolean);
  const cands = [];
  for (let i = 0; i < sents.length; i++) {
    for (let j = i; j < sents.length; j++) {
      const dur = sents[j]!.e - sents[i]!.s;
      if (dur > hi) break;
      if (dur < lo) continue;
      const ws = words.slice(sents[i]!.a, sents[j]!.b + 1);
      const hookWords = ws.filter((w) => w.s < sents[i]!.s + HOOK_S).length;
      const wpm = (ws.length / Math.max(1, dur)) * 60;
      const text = ws.map((w) => w.w.trim()).join(' ');
      const first = nwords(sents[i]!.text).join(' ');
      const leans = openers.find((o) => first.startsWith(o)) ?? null;
      const numbers = (text.match(/\d+([.,]\d+)?%?/g) ?? []).length;
      const question = /\?/.test(sents[i]!.text);
      const lv = level(sents[i]!.s, sents[j]!.e);
      const energy = lv !== null && whole ? lv / whole : null;
      const closes = ends(sents[j]!.text);
      let score = 0.35 * Math.max(-1, Math.min(1, (wpm - medWpm) / Math.max(1, medWpm * 0.25)));
      score += hookWords >= 6 ? 0.3 : hookWords >= 3 ? 0 : -0.3;
      score += Math.min(0.3, numbers * 0.1);
      score += question ? 0.15 : 0;
      score += energy !== null ? Math.max(-0.2, Math.min(0.2, (energy - 1) * 0.8)) : 0;
      score += closes ? 0.1 : -0.3;
      score += leans ? -0.5 : 0;
      cands.push({ start: r3(Math.max(0, sents[i]!.s - 0.1)), end: r3(sents[j]!.e + 0.15), dur: r2(dur), sentences: j - i + 1, hook: sents[i]!.text, last: sents[j]!.text, text, wpm: r2(wpm), hook_words_3s: hookWords, numbers, question, energy: energy === null ? null : r2(energy), ends_on_sentence: closes, leans_on_context: leans, score: r2(score) });
    }
  }
  // the best that never share a second of the video
  const picked: typeof cands = [];
  for (const c of cands.sort((x, y) => y.score - x.score)) {
    if (picked.length >= count) break;
    if (picked.some((p) => c.start < p.end && p.start < c.end)) continue;
    picked.push(c);
  }
  return {
    video_seconds: r2(total),
    median_wpm: r2(medWpm),
    candidates_measured: cands.length,
    length: { min: lo, max: hi },
    shortlist: picked.map((c, k) => ({ id: `h${k + 1}`, ...c })),
    how:
      'Judge each one yourself on four questions: does the hook work alone (no "as I said"), can a stranger follow it, does it pay off, is there a concrete claim, number or story. ' +
      'Drop ad reads, intros, sign-offs and dated claims whatever the score. Show the user the picks (times and hooks) before cutting anything: each short is its own edit of the video.',
  };
}
