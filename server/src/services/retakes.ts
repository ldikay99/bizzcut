// Retakes, false starts, fillers and talking-to-self in a talking-head take, found from the words with their times
// (docs/AI.md "Retakes and suggested cuts"). Code finds the places a cut might go; the connected model (or the user in
// the editor) decides which to cut. Nothing is removed here: find_retakes only suggests, cut_retakes removes exactly
// the candidates it is given (one undo step) and the source video is never modified.
//
// The detection is language-neutral (it compares word sequences and their timing): a line said again within 40 s is a
// retake (the last take wins), an opening repeated within a clause is a false start, a short phrase that stops with no
// sentence end before a pause is an abandoned start, takes of the opening line recorded after the body are alternate
// hooks. Hesitation sounds common to many languages (um, uh, eh, em, mm...) are always candidates; other fillers and
// "talking to myself" phrases are given by the caller in the user's language (extra_fillers, extra_meta), with an
// English default set.
//
// Ported and adapted from MIT-licensed code (THIRD_PARTY_NOTICES.md).
import { HttpError, type Word } from '../types.js';
import type { Studio } from './studio.js';

export const PHRASE_GAP_S = 0.5;
export const WINDOW_S = 40;
const NEAR_WORDS = 8;
const ALT_HOOK_MAX_WORDS = 30;
/** hesitation sounds shared by many languages: always a candidate (unless the user keeps fillers) */
export const HARD_FILLERS = new Set(['um', 'uh', 'umm', 'uhh', 'erm', 'er', 'hmm', 'mm', 'mmm', 'ah', 'eh', 'ehm', 'em', 'emm', 'uhm', 'hm', 'euh', 'ahm', 'aeh']);
/** English defaults; other languages come from the caller (extra_fillers / extra_meta) */
export const SOFT_FILLERS = ['you know', 'i mean', 'like', 'kind of', 'sort of', 'basically'];
export const META_PHRASES = ['wait', 'sorry', 'hold on', 'shoot', 'oops', 'start again', 'start over', 'one more time', 'let me start again', 'let me do that again', 'let me try again', 'let me say that again', 'take two', 'again'];
const STOP_EN = new Set('a an the and or but so of to in on at it is i you we that this for with be was are my me if its im they he she do not there then just'.split(' '));
/** a function word: the English set, or any word of three letters or less (language-neutral: articles, prepositions
 *  and conjunctions are short in most languages) */
const isStop = (w: string) => STOP_EN.has(w) || [...w].length <= 3;
const LIKE_BEFORE = new Set(['and', 'so', 'but', 'or', 'um', 'uh', 'was', 'were']);

export type Kind = 'false_start' | 'retake' | 'filler' | 'meta' | 'alt_hook';

export interface Tok {
  text: string;
  start: number;
  end: number;
}

export interface Candidate {
  id: string;
  kind: Kind;
  /** token range [first, last] */
  cut: [number, number];
  /** the words the candidate removes */
  text: string;
  /** edit-time range to remove (start of the first word to the start of what is kept after it) */
  start: number;
  end: number;
  /** false: always a cut (um / uh); true: a place to look before cutting */
  check: boolean;
  /** retakes / false starts: what is said again (the keeper) and when */
  said_again?: string;
  keeper_at?: number;
  /** alternate hooks: 1-based */
  hook?: number;
  confidence: 'high' | 'medium' | 'low';
  why: string;
}

/** Spoken content only: lower case, accents and punctuation dropped (any script), "%" spoken. */
export function norm(s: string): string {
  return String(s)
    .toLowerCase()
    .replace(/%/g, ' percent ')
    .replace(/(?<=\d)[,.](?=\d{3}\b)/g, '')
    .normalize('NFKD')
    .replace(/\p{M}+/gu, '')
    .replace(/[^\p{L}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
export const nwords = (s: string) => norm(s).split(/\s+/).filter(Boolean);
const endsSentence = (t: string) => /[.?!。？！]["')\]]*$/.test(t.trim());
const endsClause = (t: string) => /[,;:\-–—、，]["')\]]*$/.test(t.trim());

/** [first, last] token ranges split at silences and sentence ends. */
export function phrases(toks: Tok[]): [number, number][] {
  const out: [number, number][] = [];
  let a = 0;
  for (let i = 1; i <= toks.length; i++) {
    if (i === toks.length || toks[i]!.start - toks[i - 1]!.end >= PHRASE_GAP_S || endsSentence(toks[i - 1]!.text)) {
      out.push([a, i - 1]);
      a = i;
    }
  }
  return toks.length ? out : [];
}

const isHard = (t: string, hard: Set<string>) => {
  const w = nwords(t);
  return w.length > 0 && w.every((x) => hard.has(x));
};

/** phrases split again after , ; : and after a hesitation sound */
function clauses(toks: Tok[], hard: Set<string>): [number, number][] {
  const out: [number, number][] = [];
  for (const [a, b] of phrases(toks)) {
    let start = a;
    for (let i = a; i < b; i++) {
      if (endsClause(toks[i]!.text) || isHard(toks[i]!.text, hard)) {
        out.push([start, i]);
        start = i + 1;
      }
    }
    out.push([start, b]);
  }
  return out;
}

const say = (toks: Tok[], a: number, b: number) => toks.slice(a, b + 1).map((t) => t.text.trim()).join(' ');

function opening(toks: Tok[], a: number, b: number, hard: Set<string>, n = 6): string[] {
  const out: string[] = [];
  for (const t of toks.slice(a, b + 1)) for (const w of nwords(t.text)) if (!hard.has(w)) out.push(w);
  return out.slice(0, n);
}

/** similarity of two words, allowing a transcriber's spelling drift on names */
function ratio(x: string, y: string): number {
  if (x === y) return 1;
  const m = x.length;
  const n = y.length;
  if (!m || !n) return 0;
  // longest common subsequence ratio (close to difflib's ratio for short words)
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i]![j] = x[i - 1] === y[j - 1] ? dp[i - 1]![j - 1]! + 1 : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
  return (2 * dp[m]![n]!) / (m + n);
}
const same = (x: string, y: string) => x === y || (x.length >= 3 && y.length >= 2 && ratio(x, y) >= 0.75);

/** matching words of two openings, in order (a longest common subsequence with fuzzy word equality) */
function matched(x: string[], y: string[]): string[] {
  const m = x.length;
  const n = y.length;
  const dp = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = 1; i <= m; i++) for (let j = 1; j <= n; j++) dp[i]![j] = same(x[i - 1]!, y[j - 1]!) ? dp[i - 1]![j - 1]! + 1 : Math.max(dp[i - 1]![j]!, dp[i]![j - 1]!);
  const hit: string[] = [];
  let i = m;
  let j = n;
  while (i > 0 && j > 0) {
    if (same(x[i - 1]!, y[j - 1]!) && dp[i]![j] === dp[i - 1]![j - 1]! + 1) {
      hit.unshift(x[i - 1]!);
      i--;
      j--;
    } else if (dp[i - 1]![j]! >= dp[i]![j - 1]!) i--;
    else j--;
  }
  return hit;
}

/** Do two clauses open the same way? */
export function similarOpenings(x: string[], y: string[]): boolean {
  const n = Math.min(x.length, y.length);
  if (n < 2) return false;
  const hit = matched(x.slice(0, n), y.slice(0, n));
  return hit.length >= 2 && hit.length / n >= 0.6 && (hit.length >= 3 || hit.some((w) => !isStop(w)));
}

function normSeq(toks: Tok[], hard: Set<string>): [string, number][] {
  const out: [string, number][] = [];
  toks.forEach((t, i) => {
    for (const w of nwords(t.text)) if (!hard.has(w)) out.push([w, i]);
  });
  return out;
}

/** (i, j): the attempt from token i is abandoned and started again at token j */
export function restarts(toks: Tok[], hard: Set<string> = HARD_FILLERS): [number, number][] {
  const out: [number, number][] = [];
  const cl = clauses(toks, hard);
  for (let bi = 1; bi < cl.length; bi++) {
    const b0 = cl[bi]![0];
    const ob = opening(toks, cl[bi]![0], cl[bi]![1], hard);
    for (let ai = bi - 1; ai >= 0; ai--) {
      const a0 = cl[ai]![0];
      if (toks[b0]!.start - toks[a0]!.start > WINDOW_S) break;
      if (similarOpenings(opening(toks, cl[ai]![0], cl[ai]![1], hard), ob)) {
        out.push([a0, b0]);
        break;
      }
    }
  }
  const taken = (x: number) => out.some(([i, j]) => i <= x && x < j);
  const seq = normSeq(toks, hard);
  let n = 0;
  while (n < seq.length) {
    let best: [number, number] | null = null;
    for (let m = n - 1; m > Math.max(-1, n - 30); m--) {
      let k = 0;
      while (n + k < seq.length && m + k < n && seq[m + k]![0] === seq[n + k]![0]) k++;
      const content = seq.slice(n, n + k).some(([w]) => !isStop(w));
      // "a lot of tokens and a lot of money": the first run finished, "and" starts a second item: a list, not a retry
      const rest = seq.slice(m + k, n).map(([w]) => w);
      let c = -1;
      rest.forEach((w, x) => {
        if (w === 'and' || w === 'or' || [...w].length === 1) c = x;
      });
      const listed = c >= 0 && rest.slice(0, c).some((w) => !isStop(w)) && rest.slice(c).every((w) => isStop(w));
      if (k >= (n - m <= NEAR_WORDS ? 2 : 3) && (content || k >= 4) && !listed) {
        best = [m, k];
        break;
      }
    }
    if (best) {
      const i = seq[best[0]]![1];
      const j = seq[n]![1];
      if (i < j && !taken(i) && !taken(j - 1)) {
        out.push([i, j]);
        n += best[1];
        continue;
      }
    }
    n++;
  }
  return out.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

/** Takes of the opening line recorded after the body: token ranges running to the next take or the end. */
export function altHooks(toks: Tok[], hard: Set<string> = HARD_FILLERS): [number, number][] {
  const phr = phrases(toks);
  if (!phr.length) return [];
  const first = opening(toks, phr[0]![0], phr[0]![1], hard);
  const t0 = toks[phr[0]![0]]!.start;
  const hits: number[] = [];
  for (const [a, b] of clauses(toks, hard)) {
    if (toks[a]!.start - t0 <= WINDOW_S) continue;
    if (similarOpenings(first, opening(toks, a, b, hard))) hits.push(a);
    else if (a > 0 && !endsSentence(toks[a - 1]!.text) && !endsClause(toks[a - 1]!.text) && similarOpenings(first, opening(toks, a - 1, b, hard))) hits.push(a - 1);
  }
  const takes: [number, number][] = [];
  let e = toks.length;
  for (const a of [...hits].reverse()) {
    const words = toks.slice(a, e).reduce((n, t) => n + nwords(t.text).length, 0);
    if (words > ALT_HOOK_MAX_WORDS) break;
    takes.unshift([a, e - 1]);
    e = a;
  }
  return takes;
}

/** Is "like" at token i set off as a hesitation (a pause or comma either side, after and / so / was, opening a clause)? */
function looseLike(toks: Tok[], i: number): boolean {
  const prev = toks[i - 1];
  const next = toks[i + 1];
  if (!prev || endsSentence(prev.text) || endsClause(prev.text) || endsClause(toks[i]!.text)) return true;
  if (toks[i]!.start - prev.end >= 0.3 || (next && next.start - toks[i]!.end >= 0.3)) return true;
  return nwords(prev.text).some((w) => LIKE_BEFORE.has(w));
}

export interface FindOptions {
  /** the user keeps every filler (their taste) */
  keep_fillers?: boolean;
  /** more fillers in the user's language ("o sea", "este", "tipo") */
  extra_fillers?: string[];
  /** more talking-to-myself phrases in the user's language ("perdón", "otra vez", "corta") */
  extra_meta?: string[];
  /** hesitation sounds to add to the always-cut set */
  extra_hesitations?: string[];
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The edit-time range a cut of tokens a..b removes: from its first word to the start of what follows it. */
function cutRange(toks: Tok[], a: number, b: number): [number, number] {
  const prevEnd = a > 0 ? toks[a - 1]!.end : 0;
  const start = Math.max(prevEnd, toks[a]!.start - 0.03);
  const next = toks[b + 1];
  const end = next ? (next.start - toks[b]!.end <= 0.6 ? next.start - 0.03 : toks[b]!.end + 0.1) : toks[b]!.end + 0.1;
  return [Math.round(start * 1000) / 1000, Math.round(Math.max(end, toks[b]!.end) * 1000) / 1000];
}

/** Every candidate, sorted by time. */
export function findCandidates(toks: Tok[], opts: FindOptions = {}): Candidate[] {
  const hard = new Set([...HARD_FILLERS, ...(opts.extra_hesitations ?? []).flatMap((x) => nwords(x))]);
  const phr = phrases(toks);
  const endOf = new Map<number, number>();
  for (const [a, b] of phr) for (let i = a; i <= b; i++) endOf.set(i, b);
  const cands: Omit<Candidate, 'id'>[] = [];
  const alts = altHooks(toks, hard);
  const tail = alts.length ? alts[0]![0] : toks.length;
  const add = (kind: Kind, a: number, b0: number, check: boolean, extra: Partial<Candidate>, confidence: Candidate['confidence'], why: string) => {
    const b = kind === 'alt_hook' ? b0 : Math.min(b0, tail - 1);
    if (b < a) return;
    const [start, end] = cutRange(toks, a, b);
    cands.push({ kind, cut: [a, b], text: say(toks, a, b), start, end, check, confidence, why, ...extra });
  };
  // one candidate per abandoned attempt: the nearest restart wins
  const nearest = new Map<number, number>();
  for (const [i, j] of restarts(toks, hard)) if (!nearest.has(i) || j < nearest.get(i)!) nearest.set(i, j);
  for (const [i, j] of [...nearest.entries()].sort((a, b) => a[0] - b[0])) {
    if (j >= tail) continue;
    const gap = toks[j]!.start - toks[j - 1]!.end;
    const fs = j - i <= 4 && gap < 1.0;
    // a real retake says the same thing again: the content words of the attempt come back at the start of the keeper
    const attempt = toks.slice(i, j).flatMap((t) => nwords(t.text)).filter((w) => !hard.has(w));
    const content = attempt.filter((w) => !isStop(w));
    const keeper = new Set(toks.slice(j, j + attempt.length + 8).flatMap((t) => nwords(t.text)));
    const back = content.length ? content.filter((w) => keeper.has(w) || [...keeper].some((k) => same(w, k))).length / content.length : 1;
    // a long run that only opens like a later line is a new line, not a retake
    if (!fs && attempt.length > 12 && back < 0.5) continue;
    const confidence: Candidate['confidence'] = back < 0.5 ? 'low' : gap >= 1 || j - i >= 3 ? 'high' : 'medium';
    add(fs ? 'false_start' : 'retake', i, j - 1, true, { said_again: say(toks, j, Math.min(endOf.get(j) ?? j, j + 25)), keeper_at: toks[j]!.start }, confidence, fs ? 'opens the same way and starts again right after' : `said again ${(toks[j]!.start - toks[i]!.start).toFixed(1)} s later (${Math.round(back * 100)} % of its words come back): the last take usually wins`);
  }
  const restarted = new Set(cands.map((c) => c.cut[0]));
  phr.forEach(([a, b], pi) => {
    const words = toks.slice(a, b + 1).reduce((n, t) => n + nwords(t.text).length, 0);
    if (restarted.has(a) || pi + 1 >= phr.length || words > 8 || a >= tail || endsSentence(toks[b]!.text)) return;
    const gap = toks[phr[pi + 1]![0]]!.start - toks[b]!.end;
    if (gap < PHRASE_GAP_S) return;
    add('false_start', a, b, true, {}, 'low', `a short phrase that stops (no sentence end) before a ${gap.toFixed(1)} s pause: maybe abandoned`);
  });
  const seq: [string, number][] = [];
  toks.forEach((t, i) => {
    for (const w of nwords(t.text)) seq.push([w, i]);
  });
  const flat = seq.map(([w]) => w).join(' ');
  const scan = (list: string[], kind: Kind, why: string) => {
    for (const phrase of list) {
      const words = nwords(phrase);
      if (!words.length) continue;
      const rx = new RegExp(`(?<![\\p{L}\\p{N}'])${words.map(escape).join(' ')}(?![\\p{L}\\p{N}'])`, 'gu');
      for (const m of flat.matchAll(rx)) {
        const w0 = flat.slice(0, m.index).split(' ').length - 1;
        const w1 = w0 + words.length - 1;
        const a = seq[w0]![1];
        const b = seq[w1]![1];
        if (a >= tail) continue;
        if (kind === 'filler' && (opts.keep_fillers || (words.join(' ') === 'like' && !looseLike(toks, a)))) continue;
        if (cands.some((c) => c.kind === kind && c.cut[0] === a)) continue;
        add(kind, a, b, true, {}, kind === 'meta' ? 'medium' : 'low', why);
      }
    }
  };
  scan([...META_PHRASES, ...(opts.extra_meta ?? [])], 'meta', 'sounds like talking to yourself, not to the viewer');
  scan([...SOFT_FILLERS, ...(opts.extra_fillers ?? [])], 'filler', 'a filler: cut it where it sounds like hesitation, keep it where it carries the rhythm');
  alts.forEach(([a, b], n) => add('alt_hook', a, b, false, { hook: n + 1 }, 'high', 'another take of the opening line recorded after the body: an alternate hook (the opening stays first)'));
  toks.slice(0, tail).forEach((t, i) => {
    if (!opts.keep_fillers && isHard(t.text, hard)) add('filler', i, i, false, {}, 'high', 'a hesitation sound');
  });
  // an abandoned short phrase that is only a filler or an aside is already listed as that: one candidate per place
  const named = cands.filter((c) => c.kind === 'filler' || c.kind === 'meta');
  const kept = cands.filter((c) => !(c.kind === 'false_start' && c.confidence === 'low' && named.some((n) => n.cut[0] <= c.cut[0] && n.cut[1] >= c.cut[1])));
  return kept.sort((x, y) => x.cut[0] - y.cut[0] || x.cut[1] - y.cut[1]).map((c, i) => ({ id: `r${i + 1}`, ...c }));
}

/** The transcript as phrase lines, "(+N.Ns)" marking a pause of a second or more before a phrase. */
export function phraseLines(toks: Tok[]): string[] {
  let prev: number | null = null;
  return phrases(toks).map(([a, b]) => {
    const gap = prev === null ? 0 : toks[a]!.start - prev;
    prev = toks[b]!.end;
    return `${gap >= 1 ? `(+${gap.toFixed(1)}s) ` : ''}[${toks[a]!.start.toFixed(2)}-${toks[b]!.end.toFixed(2)}] ${say(toks, a, b)}`;
  });
}

const toTok = (w: Word): Tok => ({ text: w.w, start: Number(w.s), end: Number(w.e) });

/** find_retakes: the candidates on the project's current words (edit time). */
export async function findRetakes(studio: Studio, id: string, opts: FindOptions & { kinds?: Kind[]; transcript?: boolean } = {}) {
  const ref = await studio.projects.resolve(id);
  const { words } = await studio.projects.readWords(ref);
  if (!words.length) throw new HttpError(409, 'this project has no words yet: transcribe it first (transcribe {id, wait: true})');
  const toks = words.map(toTok);
  let cands = findCandidates(toks, opts);
  if (opts.kinds?.length) cands = cands.filter((c) => opts.kinds!.includes(c.kind));
  const by: Record<string, number> = {};
  for (const c of cands) by[c.kind] = (by[c.kind] ?? 0) + 1;
  const always = cands.filter((c) => !c.check && c.kind !== 'alt_hook');
  return {
    count: cands.length,
    by_kind: by,
    seconds_if_all_cut: Math.round(mergeRanges(cands.map((c) => [c.start, c.end])).reduce((n, [a, b]) => n + b - a, 0) * 100) / 100,
    candidates: cands.map(({ cut: _c, ...c }) => c),
    always_cut: always.map((c) => c.id),
    ...(opts.transcript === false ? {} : { transcript: phraseLines(toks) }),
    how:
      'Each candidate is a place to look, not a decision. Read the transcript lines around it: the last good take of a line wins (unless it is itself broken), a repeat said twice on purpose for rhythm stays, ' +
      'fillers that carry rhythm stay, alternate hooks are cut from the main edit (the opening stays first). Then cut_retakes {ids} with the ones to cut (mode "suggest" first shows how the joins read). Nothing is cut until then.',
  };
}

function mergeRanges(r: [number, number][]): [number, number][] {
  const s = r.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: [number, number][] = [];
  for (const [a, b] of s) {
    const last = out[out.length - 1];
    if (last && a <= last[1] + 1e-3) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** The ranges to remove for the chosen candidates (ids from find_retakes), merged, and how the joins read. */
export async function retakeCuts(studio: Studio, id: string, ids: string[], opts: FindOptions = {}) {
  const ref = await studio.projects.resolve(id);
  const { words } = await studio.projects.readWords(ref);
  if (!words.length) throw new HttpError(409, 'this project has no words yet: transcribe it first');
  const toks = words.map(toTok);
  const all = findCandidates(toks, opts);
  const known = new Map(all.map((c) => [c.id, c]));
  const missing = ids.filter((x) => !known.has(x));
  if (missing.length) throw new HttpError(400, `unknown candidate${missing.length === 1 ? '' : 's'} ${missing.join(', ')}: the ids come from find_retakes on the current words (call it again after any cut: ids change when the words change). Known: ${all.map((c) => c.id).join(', ') || 'none'}`);
  const chosen = ids.map((x) => known.get(x)!);
  const ranges = mergeRanges(chosen.map((c) => [c.start, c.end]));
  const gone = new Set<number>();
  for (const c of chosen) for (let i = c.cut[0]; i <= c.cut[1]; i++) gone.add(i);
  // how each join reads: up to 8 kept words either side
  const joins = ranges.map(([a, b]) => {
    const before = toks.map((t, i) => [t, i] as const).filter(([t, i]) => t.end <= a + 0.05 && !gone.has(i)).slice(-8).map(([t]) => t.text.trim());
    const after = toks.map((t, i) => [t, i] as const).filter(([t, i]) => t.start >= b - 0.05 && !gone.has(i)).slice(0, 8).map(([t]) => t.text.trim());
    return { at: Math.round(a * 1000) / 1000, removed_s: Math.round((b - a) * 1000) / 1000, reads: `${before.join(' ')} | ${after.join(' ')}` };
  });
  return { ranges: ranges.map(([a, b]) => ({ start: Math.round(a * 1000) / 1000, end: Math.round(b * 1000) / 1000 })), joins, seconds: Math.round(ranges.reduce((n, [a, b]) => n + b - a, 0) * 1000) / 1000 };
}
