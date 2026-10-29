// Text in any script, the engine's way (vendor/textlayout.py): clusters, directions, the fallback font of each
// script, visual order of runs and words, gaps between words written without spaces and caption chunks. Pure
// functions: fonts.ts applies them to real faces. tests: textruns.test.ts checks the vectors the engine's
// tests/test_textlayout.py writes (web/test/fixtures/textruns.json).
import { TABLE } from './scripts.gen';

type Row = readonly [string, readonly (readonly [number, number])[], readonly string[], string];
const SCRIPTS = TABLE.scripts as unknown as readonly Row[];

const starts: number[] = [];
const ends: number[] = [];
const idx: number[] = [];
{
  const rows: [number, number, number][] = [];
  SCRIPTS.forEach((s, i) => s[1].forEach(([a, b]) => rows.push([a, b, i])));
  rows.sort((p, q) => p[0] - q[0] || p[1] - q[1] || p[2] - q[2]);
  for (const [a, b, i] of rows) {
    starts.push(a);
    ends.push(b);
    idx.push(i);
  }
}

/** index into the script table of a code point, or -1 (Latin, Cyrillic, Greek...: the base fallback) */
export function scriptOf(cp: number): number {
  let lo = 0;
  let hi = starts.length - 1;
  let k = -1;
  while (lo <= hi) {
    const m = (lo + hi) >> 1;
    if (starts[m] <= cp) {
      k = m;
      lo = m + 1;
    } else hi = m - 1;
  }
  return k >= 0 && cp <= ends[k] ? idx[k] : -1;
}

function flags(cp: number): string {
  const i = scriptOf(cp);
  return i >= 0 ? SCRIPTS[i][3] : '';
}

const MARK = /^\p{M}$/u;
const LETTER_OR_NUMBER = /^[\p{L}\p{N}]$/u;

function cpOf(ch: string): number {
  return ch.codePointAt(0) ?? 0;
}

/** characters of a string (code points) */
export function chars(s: string): string[] {
  return Array.from(s);
}

/** does `ch` stay in the cluster of the character before it? (null: a regional indicator after another one) */
function isExtend(ch: string, prev: string | null): boolean | null {
  if (prev === null) return false;
  if (prev === '‍') return true;
  const cp = cpOf(ch);
  if (cp === 0x200c || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef) || (cp >= 0x1f3fb && cp <= 0x1f3ff) || (cp >= 0xe0020 && cp <= 0xe007f))
    return true;
  const pcp = cpOf(prev);
  if (cp >= 0x1f1e6 && cp <= 0x1f1ff && pcp >= 0x1f1e6 && pcp <= 0x1f1ff) return null;
  return MARK.test(ch);
}

/** clusters as [start, end) indices into chars(s) */
export function clusters(cs: readonly string[]): [number, number][] {
  const out: [number, number][] = [];
  let ri = 0;
  cs.forEach((ch, i) => {
    const prev = i ? cs[i - 1] : null;
    let ext = isExtend(ch, prev);
    if (ext === null) ext = ri % 2 === 1;
    const cp = cpOf(ch);
    ri = cp >= 0x1f1e6 && cp <= 0x1f1ff ? ri + 1 : 0;
    if (ext && out.length) out[out.length - 1][1] = i + 1;
    else out.push([i, i + 1]);
  });
  return out;
}

export type Dir = 'R' | 'L' | 'N';

export function direction(ch: string): Dir {
  if (LETTER_OR_NUMBER.test(ch)) return flags(cpOf(ch)).includes('r') ? 'R' : 'L';
  return 'N';
}

export const IGNORABLE = (cp: number) => cp === 0x200c || cp === 0x200d || (cp >= 0xfe00 && cp <= 0xfe0f) || (cp >= 0xe0100 && cp <= 0xe01ef);

const SPACE = /^\s$/u;

/** written without spaces between words (CJK, Thai, Lao, Khmer, Myanmar)? */
export function noSpace(s: string): boolean {
  for (const ch of s) if (!SPACE.test(ch) && flags(cpOf(ch)).includes('n')) return true;
  return false;
}

export function hasRtl(s: string): boolean {
  for (const ch of s) if (flags(cpOf(ch)).includes('r')) return true;
  return false;
}

export function paraDir(s: string): 'R' | 'L' {
  for (const ch of s) {
    const d = direction(ch);
    if (d !== 'N') return d;
  }
  return 'L';
}

/** units (runs or words) in visual order from their resolved directions: levels 0 / 1 / 2 */
export function visualOrder(dirs: readonly Dir[], para: 'R' | 'L'): number[] {
  const lv = dirs.map((d) => (para === 'L' ? (d === 'L' ? 0 : 1) : d === 'R' ? 1 : 2));
  const order = dirs.map((_, i) => i);
  for (let level = Math.max(0, ...lv); level > 0; level--) {
    let i = 0;
    while (i < order.length) {
      if (lv[order[i]] >= level) {
        let j = i;
        while (j < order.length && lv[order[j]] >= level) j++;
        const seg = order.slice(i, j).reverse();
        order.splice(i, j - i, ...seg);
        i = j;
      } else i++;
    }
  }
  return order;
}

/** neutral units take their neighbours' direction when both agree, else the paragraph's */
export function resolveDirs(dirs: readonly Dir[], para: 'R' | 'L'): ('R' | 'L')[] {
  return dirs.map((d, i) => {
    if (d !== 'N') return d;
    let prev: Dir = para;
    for (let j = i - 1; j >= 0; j--)
      if (dirs[j] !== 'N') {
        prev = dirs[j];
        break;
      }
    let nxt: Dir = para;
    for (let j = i + 1; j < dirs.length; j++)
      if (dirs[j] !== 'N') {
        nxt = dirs[j];
        break;
      }
    return (prev === nxt ? prev : para) as 'R' | 'L';
  });
}

/** characters that need shaping (libraqm in the engine, the browser's shaper here) */
export const SHAPE =
  /[̀-ͯ҃-҉֑-ࣿऀ-෿฀-࿿က-႟ᄀ-ᇿሀ-᎟ក-៿᪰-᫿᷀-᷿‌‍⃐-⃿꣠-ꣿꥠ-꥿ꧠ-꧿ꩠ-ꩿיִ-﷿︀-️︠-︯ﹰ-﻿\u{10e60}-\u{10e7f}\u{1ee00}-\u{1eeff}\u{1f000}-\u{1faff}\u{e0020}-\u{e007f}\u{e0100}-\u{e01ef}]/u;

export function bucket(w: number): number {
  return w < 550 ? 400 : w < 750 ? 700 : 900;
}

const HAN = TABLE.hanByLang as Record<string, string>;

/** Han characters: the project's language, else Japanese with kana in the text, Korean with Hangul, else Simplified Chinese */
export function hanFamily(s: string, lang: string | null): string {
  const l = (lang ?? '').toLowerCase();
  const fam = HAN[l] ?? HAN[l.split('-')[0]];
  if (fam) return fam;
  if (l.startsWith('zh')) return 'Noto Sans SC';
  for (const ch of s) {
    const i = scriptOf(cpOf(ch));
    const n = i >= 0 ? SCRIPTS[i][0] : '';
    if (n === 'kana') return 'Noto Sans JP';
    if (n === 'hangul') return 'Noto Sans KR';
  }
  return 'Noto Sans SC';
}

export type Build = 'sans' | 'serif' | 'mono' | 'cond';

/** catalogue refs to try, in order, for a character the primary face lacks */
export function fallbackRefs(weight: number, italic: boolean, build: Build, cp: number, han: string | null = null): string[] {
  const w = bucket(weight);
  const out: string[] = [];
  const i = scriptOf(cp);
  if (i >= 0) {
    const [name, , fams] = SCRIPTS[i];
    for (const fam of name === 'han' ? [han ?? 'Noto Sans SC'] : fams) out.push(fam === TABLE.emoji ? `${fam}:${Math.min(w, 700)}` : `${fam}:${w}`);
  }
  const base = (TABLE.base as Record<string, readonly [string, number | null]>)[build] ?? TABLE.base.sans;
  const it = italic && (build === 'sans' || build === 'serif') ? 'i' : '';
  out.push(`${base[0]}:${w}${it}${base[1] ? `:w${base[1]}` : ''}`);
  if (!out.some((r) => r.split(':')[0] === TABLE.emoji)) out.push(`${TABLE.emoji}:${Math.min(w, 700)}`);
  return out;
}

// ---------- words ----------
export function wordDir(w: string): Dir {
  for (const ch of w) {
    const d = direction(ch);
    if (d !== 'N') return d;
  }
  return 'N';
}

/** x of each word on one line (logical order in) and the line's width: textlayout.word_layout */
export function wordLayout(words: readonly string[], widths: readonly number[], space: number): [number[], number] {
  const n = words.length;
  if (!n) return [[], 0];
  const dirs = words.map(wordDir);
  const para = (dirs.find((d) => d !== 'N') ?? 'L') as 'R' | 'L';
  const order = dirs.includes('R') ? visualOrder(resolveDirs(dirs, para), para) : words.map((_, i) => i);
  const xs = new Array<number>(n).fill(0);
  let x = 0;
  order.forEach((i, k) => {
    if (k) {
      const j = order[k - 1];
      x += noSpace(words[i]) && noSpace(words[j]) ? 0 : space;
    }
    xs[i] = x;
    x += widths[i];
  });
  return [xs, x];
}

/** words of a caption chunk on one line or, wrapping, on lines within maxW: textlayout.word_lines */
export function wordLines(words: readonly string[], widths: readonly number[], space: number, maxW: number, wrap = false): [number[], number[], number][] {
  let groups: number[][] = [words.map((_, i) => i)];
  if (wrap && words.length > 1) {
    groups = [];
    let cur: number[] = [];
    words.forEach((_, j) => {
      const cand = [...cur, j];
      if (cur.length && wordLayout(cand.map((i) => words[i]), cand.map((i) => widths[i]), space)[1] > maxW) {
        groups.push(cur);
        cur = [j];
      } else cur = cand;
    });
    groups.push(cur);
  }
  return groups.map((g) => {
    const [xs, w] = wordLayout(g.map((i) => words[i]), g.map((i) => widths[i]), space);
    return [g, xs, w];
  });
}

const BREAK_AFTER = new Set('.,?!:;。、！？，：；،؛؟।॥');

export function wordWeight(w: string): number {
  return noSpace(w) ? Math.max(1, clusters(chars(w)).length) / 3 : 1;
}

export type TimedWord = { w: string; s: number; e: number };
export type Chunk = [number, number, TimedWord[]];

/** caption chunks: textlayout.chunk_words */
export function chunkWords(ws: readonly TimedWord[], maxWords = 3, gap = 0.35): Chunk[] {
  const groups: TimedWord[][] = [];
  let cur: TimedWord[] = [];
  let wt = 0;
  ws.forEach((w, i) => {
    cur.push(w);
    wt += wordWeight(w.w);
    const nxt = i + 1 < ws.length ? ws[i + 1] : null;
    const last = chars(w.w).slice(-1)[0] ?? '';
    if (wt >= maxWords - 1e-9 || BREAK_AFTER.has(last) || !nxt || nxt.s - w.e > gap) {
      groups.push(cur);
      cur = [];
      wt = 0;
    }
  });
  return groups.map((ch, k): Chunk => {
    let end = ch[ch.length - 1].e + 0.45;
    if (k + 1 < groups.length) end = Math.min(end, groups[k + 1][0].s - 0.06);
    return [ch[0].s - 0.06, end, ch];
  });
}

export const KINDS = TABLE.kinds as Record<string, { weight: number; italic: boolean; build: Build }>;

// ---------- line wrapping (fit: wrap): textlayout.break_units / wrap ----------
const NO_START = new Set(
  ')]}、。，．！？）」』】〕〉》ー々ゝゞヽヾぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮ.,!?:;،؛؟।॥',
);
const NO_END = new Set('([{「『【〔〈《（');
const isSpace = (t: string) => t.length > 0 && /^\s+$/u.test(t);
const lastCh = (t: string) => chars(t).slice(-1)[0] ?? '';
const firstCh = (t: string) => chars(t)[0] ?? '';

/** the pieces a line may break between: words with their trailing spaces, single clusters of no-space scripts */
export function breakUnits(s: string): string[] {
  const cs = chars(s);
  const units: string[] = [];
  let prev = '';
  for (const [a, b] of clusters(cs)) {
    const t = cs.slice(a, b).join('');
    if (units.length) {
      const ns = noSpace(t) || noSpace(prev);
      let can = (isSpace(lastCh(prev)) && !isSpace(t)) || (ns && !isSpace(t) && !isSpace(lastCh(prev)));
      if (can && (NO_START.has(firstCh(t)) || NO_END.has(lastCh(prev)))) can = false;
      if (can) units.push(t);
      else units[units.length - 1] += t;
    } else units.push(t);
    prev = t;
  }
  return units;
}

const rstrip = (s: string) => s.replace(/\s+$/u, '');
const lstrip = (s: string) => s.replace(/^\s+/u, '');

/** greedy line breaking at maxW (measured without trailing spaces); a unit wider than maxW gets its own line */
export function wrapLine(line: string, measure: (s: string) => number, maxW: number): string[] {
  if (measure(line) <= maxW) return [line];
  const out: string[] = [];
  let cur = '';
  for (const u of breakUnits(line)) {
    const cand = cur + u;
    if (cur && measure(rstrip(cand)) > maxW) {
      out.push(rstrip(cur));
      cur = lstrip(u);
    } else cur = cand;
  }
  if (cur.trim() || !out.length) out.push(rstrip(cur));
  return out;
}
