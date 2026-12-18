// The engine's automatic sound design, in the browser: which sound plays when, for a plan. A line-by-line port of
// studio/sfx.py events() + placed() and of the parts of studio/render.py load_plan / sound_parts that decide what is
// heard (enabled clips, muted / hidden / soloed rows, render order, the SFX and Music beds, music risers). The player's
// instant layer schedules these the moment a clip moves, before the exact stem (studio/soundtrack.py) arrives.
// Kept identical to the engine by web/test/soundEvents.test.ts (fixture written by the engine).
import type { Plan } from '../../api/types';

export type Kw = Record<string, number | number[] | string>;
/** [start time s, sound, params, gain dB] - the engine's event tuple */
export type SoundEvent = [number, string, Kw, number];

/** canonical parameters of every sound (studio/sfx.py signatures, peak and seed left out) */
export const SOUND_DEFAULTS: Record<string, Record<string, number | number[]>> = {
  whoosh: { dur: 0.42, rise: 0.6, f0: 300, f1: 3500, pan: [-0.6, 0.6] },
  swish: { dur: 0.26, f0: 1200, f1: 6500, pan: [0, 0] },
  sweep: { dur: 0.34, f0: 5000, f1: 350, pan: [0, 0] },
  riser: { dur: 0.8 },
  pop: { f0: 950, f1: 320, dur: 0.14 },
  bubble: { f0: 520, f1: 1500, dur: 0.16 },
  tick: { f: 2400, dur: 0.09 },
  ding: { f: 1320, dur: 0.9 },
  thump: { f0: 95, f1: 42, dur: 0.6 },
  impact: { dur: 1.4 },
  zoom_in: { dur: 0.6, peak_at: 0.78, f0: 280, f1: 5200 },
  zoom_out: { dur: 0.75, f0: 4800, f1: 260 },
  zoom_through: { dur: 0.85, pass_at: 0.62 },
  crash_zoom: { dur: 1.2, rush: 0.16 },
  spin_zoom: { dur: 0.7, peak_at: 0.75 },
  swoosh_up: { dur: 0.38, f0: 260, f1: 1500 },
  swoosh_down: { dur: 0.38, f0: 1500, f1: 220 },
  sub_drop: { dur: 1.5, f0: 78, f1: 29 },
  reverse_cymbal: { dur: 1.6 },
  typing: { dur: 1.0, rate: 11.0 },
  click: {},
  notify: { f: 1046.5, motif: -1, gap: 0.11 },
  shutter: {},
  paper: { dur: 0.5 },
  glitch: { dur: 0.45 },
  tape_stop: { dur: 0.8, f: 110 },
};
export const SOUNDS = new Set(Object.keys(SOUND_DEFAULTS));

/** effect name aliases (vendor/fx.py ALIASES) */
const ALIASES: Record<string, string> = {
  'auto-edit': 'timeline', 'b&w': 'black-white', 'b-roll': 'broll-split', backdrop: 'backdrop-word', basic: 'adjust', bill: 'the-bill',
  'black-and-white': 'black-white', broll: 'broll-split', bw: 'black-white', carousel: 'carousel-spin', collage: 'red-collage', color: 'adjust',
  colour: 'adjust', comment: 'comment-box', 'corner-zoom': 'over-the-shoulder-zoom', countdown: 'countdown-flip', cover: 'cover-star', cube: 'lut',
  dots: 'dot-reveal', fan: 'phone-fan', film: 'film-look', follow: 'tap', glass: 'glass-widgets', 'glass-graph': 'liquid-glass-graph',
  grid: 'place-in-grid', headline: 'headline-box', headlines: 'headline-wall', imessage: 'messages', led: 'led-sign', 'liquid-glass': 'liquid-glass-graph',
  match: 'match-cut', monochrome: 'black-white', notifications: 'messages', ots: 'over-the-shoulder-zoom', pastel: 'pastel-word', pause: 'pause-point',
  'pause-and-point': 'pause-point', pills: 'check-pills', 'profile-grid': 'place-in-grid', push: 'slow-push', 'push-in': 'slow-push', rain: 'shortcut-rain',
  'shoulder-zoom': 'over-the-shoulder-zoom', split: 'split-headline', 'split-toning': 'split-tone', stamp: 'reject-stamp', tasks: 'checklist',
  temperature: 'white-balance', texts: 'messages', 'the-lineup': 'lineup', 'the-noise': 'noise', 'the-tap': 'tap', 'the-to-do': 'todo', 'the-todo': 'todo',
  tier: 'tier-list', tiers: 'tier-list', tint: 'white-balance', 'to-do': 'todo', toggles: 'apple-toggles', unsharp: 'sharpen', vibrance: 'saturation',
  wall: 'profile-wall', wb: 'white-balance', widgets: 'glass-widgets',
};
const RETIME_FX = new Set(['speed-ramp']);
const LANE_ORDER: Record<string, number> = { camera: 0, grade: 1, video: 3, transitions: 9 };
const ROW_RE = /^(camera|overlay|text|captions|transitions|grade|audio|video)(?:-[1-9]\d*)?$/;

type Rec = Record<string, unknown>;
const on = (v: unknown) => ['1', 'true', 'yes'].includes(pyStr(v).toLowerCase());
/** Python truthiness (plan values are JSON) */
const truthy = (v: unknown) => !(v === undefined || v === null || v === false || v === 0 || v === '' || (Array.isArray(v) && !v.length));
/** str() of a JSON value as Python prints it (True / None / 3.0) */
function pyStr(v: unknown): string {
  if (v === true) return 'True';
  if (v === false) return 'False';
  if (v === null || v === undefined) return 'None';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(v);
  return String(v);
}
const num = (v: unknown, d?: number): number => {
  if (v === undefined || v === null) {
    if (d === undefined) throw new TypeError('missing number');
    return d;
  }
  const n = typeof v === 'number' ? v : Number(String(v).trim());
  if (!Number.isFinite(n)) throw new TypeError(`not a number: ${String(v)}`);
  return n;
};
const has = (o: Rec, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const get = (o: Rec, k: string, d: unknown) => (has(o, k) ? o[k] : d);

/** seconds from the start of `name` to its key moment (the cut, the hit, the pass); 0 for plain hits */
export function moment(name: string, kw: Kw = {}): number {
  const d = { ...SOUND_DEFAULTS[name], ...kw } as Record<string, number>;
  switch (name) {
    case 'whoosh': return d.dur * d.rise;
    case 'swish': case 'sweep': return d.dur * 0.4;
    case 'riser': case 'reverse_cymbal': return d.dur;
    case 'zoom_in': case 'spin_zoom': return d.dur * d.peak_at;
    case 'zoom_out': return 0.012;
    case 'zoom_through': return d.dur * d.pass_at;
    case 'crash_zoom': return d.rush;
    case 'swoosh_up': return d.dur * 0.62;
    case 'swoosh_down': return d.dur * 0.3;
    default: return 0;
  }
}

const onAt = (t: number, name: string, kw: Kw = {}, g = 0): SoundEvent => [t - moment(name, kw), name, kw, g];

function rowKind(track: unknown): string {
  const m = ROW_RE.exec(String(track));
  return m ? m[1]! : String(track);
}

export function planTracks(plan: Plan): Record<string, Rec> {
  const t = (plan as Rec).tracks;
  if (Array.isArray(t)) return Object.fromEntries(t.filter((x) => x && typeof x === 'object' && typeof (x as Rec).id === 'string').map((x) => [(x as Rec).id as string, x as Rec]));
  return t && typeof t === 'object' ? (t as Record<string, Rec>) : {};
}

function rowOrder(tracks: Record<string, Rec>, track: string): number {
  const v = (tracks[track] ?? {}).order;
  const o = Number(v ?? 0);
  return Number.isFinite(o) ? o : 0;
}

/** The engine's loaded plan: enabled clips on rows that are heard / shown, in render order, canonical names. */
export function enginePlan(plan: Plan, defaultTrack: (fx: string) => string = () => 'overlay'): Rec[] {
  const tracks = planTracks(plan);
  let list = (plan.effects ?? [])
    .filter((d) => !['false', '0', 'no'].includes(pyStr(get(d as unknown as Rec, 'enabled', true)).toLowerCase()))
    .map((d) => Object.fromEntries(Object.entries(d as unknown as Rec).filter(([k]) => !k.startsWith('_'))) as Rec);
  for (const d of list) if (!has(d, 'track')) d.track = defaultTrack(ALIASES[String(d.fx)] ?? String(d.fx));
  const solo = new Set(Object.entries(tracks).filter(([, v]) => v && typeof v === 'object' && on(v.solo)).map(([k]) => k));
  list = list.filter((d) => {
    const r = tracks[String(d.track)] ?? {};
    return !on(r.mute) && !on(r.hidden) && (!solo.size || solo.has(String(d.track)));
  });
  const key = (d: Rec): [number, number, number] => [
    LANE_ORDER[rowKind(d.track)] ?? 5,
    RETIME_FX.has(String(d.fx).toLowerCase().replace(/^\/+/, '')) ? 0 : 1,
    rowOrder(tracks, String(d.track)),
  ];
  list = list
    .map((d, i) => ({ d, k: key(d), i }))
    .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.k[2] - b.k[2] || a.i - b.i)
    .map((x) => x.d);
  for (const d of list) {
    const n = String(d.fx).toLowerCase().replace(/^\/+/, '');
    d.fx = ALIASES[n] ?? n;
  }
  return list;
}

/** studio/sfx.py events(): the sounds of a loaded plan's clips, sorted by time */
export function clipEvents(plan: Rec[]): SoundEvent[] {
  const ev: SoundEvent[] = [];
  const pend: [number, number] = [0, 0];
  const at = (e: Rec) => num(get(e, 'at', (num(e.start) + num(e.end)) / 2));
  const settle = () => {
    if (pend[1]) for (let i = pend[0]; i < ev.length; i++) ev[i] = [ev[i]![0], ev[i]![1], ev[i]![2], ev[i]![3] + pend[1]];
    pend[0] = ev.length;
    pend[1] = 0;
  };
  for (const e of plan) {
    settle();
    const n = String(e.fx);
    const s = num(e.start);
    const d = num(e.end) - num(e.start);
    const sv = e.sfx;
    if (sv === '0' || sv === 'off' || sv === false || sv === 0) continue;
    try {
      pend[1] = truthy(get(e, 'sfx_gain', 0)) ? num(e.sfx_gain) : 0;
    } catch {
      pend[1] = 0;
    }
    const own = pyStr(get(e, 'sfx', '')).trim().replace(/-/g, '_');
    if (SOUNDS.has(own)) {
      ev.push(onAt(has(e, 'at') ? num(e.at) : s, own, {}, -6));
      continue;
    }
    const split = (v: unknown) => pyStr(v).split('|');
    if (n === 'whip') {
      const pan = ['left', 'up'].includes(pyStr(get(e, 'dir', 'left'))) ? [-0.7, 0.7] : [0.7, -0.7];
      ev.push([at(e) - 0.42 * 0.6, 'whoosh', { pan }, -3]);
    } else if (n === 'zoom-in') ev.push(onAt(at(e), 'zoom_in', {}, -4));
    else if (n === 'zoom-through') ev.push(onAt(at(e), 'zoom_through', {}, -4));
    else if (n === 'spin-zoom') ev.push(onAt(at(e), 'spin_zoom', {}, -4));
    else if (n === 'zoom-out') ev.push(onAt(at(e), 'zoom_out', {}, -5));
    else if (n === 'crash-zoom') ev.push(onAt(at(e), 'crash_zoom', {}, -4));
    else if (n === 'zoom-blur') ev.push([at(e) - 0.3 * 0.4, 'swish', { dur: 0.3, f0: 400, f1: 3500 }, -5], [at(e), 'thump', { dur: 0.35, f0: 120, f1: 60 }, -12]);
    else if (n === 'flash') ev.push([at(e) - 0.8, 'riser', {}, -6], [at(e), 'impact', {}, -5]);
    else if (n === 'refs') {
      ev.push([s, 'swish', {}, -6]);
      const k = split(get(e, 'labels', get(e, 'images', ''))).length;
      const st = num(get(e, 'stagger', 0.16));
      for (let j = 0; j < k; j++) ev.push([s + 0.18 + st * j, 'pop', { f0: 900 + 90 * j, seed: j }, -5]);
    } else if (n === 'orbit') ev.push([s, 'whoosh', { dur: 0.6, f0: 250, f1: 1800, pan: [-0.8, 0.8] }, -6]);
    else if (n === 'messages') {
      const k = split(get(e, 'text', '')).length;
      const gap = Math.min(0.4, (d * 0.75) / Math.max(1, k));
      for (let j = 0; j < k; j++) ev.push([s + 0.13 + j * gap, j === 0 ? 'ding' : 'bubble', { seed: j }, j === 0 ? -9 : -6]);
    } else if (n === 'split-headline') ev.push([s, 'sweep', {}, -6], [s + 0.42, 'tick', {}, -6]);
    else if (n === 'spotlight') ev.push([s + 0.04, 'impact', {}, -4]);
    else if (n === 'todo') {
      ev.push([s, 'pop', {}, -6]);
      split(get(e, 'ticks', '')).forEach((t, j) => {
        if (t) ev.push([num(t), 'tick', { f: 2000, seed: j }, -3]);
      });
    } else if (n === 'tap') ev.push([s, 'pop', { f0: 800, f1: 400 }, -8], [num(get(e, 'at', s + d * 0.45)), 'tick', { f: 1600 }, -2]);
    else if (n === 'headline-box') ev.push([s, 'swish', { dur: 0.28, f0: 900, f1: 5000 }, -7]);
    else if (n === 'lean-in' && num(get(e, 'speed', 0.18)) < 1) ev.push([s, 'thump', { dur: 0.3, f0: 140, f1: 70 }, -14]);
    else if (n === 'reject-stamp') ev.push([s + 0.16, 'thump', { dur: 0.45, f0: 160, f1: 55 }, -4]);
    else if (n === 'kinetic') {
      split(get(e, 'times', pyFloat(s))).forEach((t, j) => {
        if (t) ev.push([num(t), 'thump', { dur: 0.32, f0: 150, f1: 70, seed: j }, -9]);
      });
    } else if (['phone-fan', 'noise', 'carousel-spin', 'lineup', 'place-in-grid'].includes(n)) ev.push([s, 'whoosh', { dur: 0.4, pan: [0, 0] }, -7]);
    else if (n === 'warp-zoom') ev.push(onAt(at(e), 'zoom_in', {}, -5));
    else if (n === 'shake-cut') ev.push([at(e), 'impact', {}, -5], [at(e), 'sub_drop', {}, -10]);
    else if (n === 'speed-ramp') ev.push(onAt(at(e), 'swoosh_up', {}, -6));
    else if (n === 'film-burn') ev.push(onAt(at(e), 'reverse_cymbal', {}, -11));
    else if (n === 'rgb-split') ev.push([at(e) - 0.05, 'glitch', {}, -9]);
    else if (n === 'blur-dissolve') ev.push(onAt(at(e), 'whoosh', { dur: 0.6, f0: 200, f1: 1400, pan: [0, 0] }, -15));
    else if (n === 'punch-in') ev.push([s, 'thump', { dur: 0.3, f0: 140, f1: 70 }, -13]);
    else if (n === 'media' && truthy(get(e, 'scene_sounds', ''))) ev.push(...sceneEvents(e));
  }
  settle();
  return stableSort(ev);
}

/** bank events (studio/sfx.py BANK): mixed by the engine's sound bank, heard in the stem (the instant layer has no
 * sample for them) - mirrored so the player knows when the stem is up to date */
export const BANK = 'bank';

function bankKw(o: Rec): Kw {
  const kw: Kw = { event: pyStr(get(o, 'event', '')).trim() };
  for (const k of ['pan', 'dur']) {
    if (o[k] === undefined || o[k] === null) continue;
    const v = Number(o[k]);
    if (Number.isFinite(v)) kw[k] = v;
  }
  if (['1', 'true', 'yes', '1.0'].includes(pyStr(get(o, 'serie', '')).toLowerCase())) kw.serie = 1;
  return kw;
}

/** studio/sfx.py scene_events(): a media clip's scene sounds (file times) at edit time */
export function sceneEvents(e: Rec): SoundEvent[] {
  let items: unknown = e.scene_sounds;
  if (typeof items === 'string') {
    try {
      items = JSON.parse(items);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(items)) return [];
  const s = Number(e.start);
  const end = Number(e.end);
  const i0 = Number(get(e, 'in', 0) || 0);
  const sp = Math.max(0.05, Number(get(e, 'speed', 1) || 1));
  if (![s, end, i0, sp].every(Number.isFinite)) return [];
  const out: SoundEvent[] = [];
  for (const it of items.slice(0, 2000)) {
    if (!it || typeof it !== 'object' || Array.isArray(it) || !(it as Rec).event) continue;
    const o = it as Rec;
    const t = s + (Number(get(o, 't', 0)) - i0) / sp;
    const g = Number(get(o, 'gain_db', 0) || 0);
    if (!Number.isFinite(t) || !Number.isFinite(g) || !(s - 1e-6 <= t && t < end)) continue;
    const kw = bankKw(o);
    if (typeof kw.dur === 'number') kw.dur = Math.round((kw.dur / sp) * 1e4) / 1e4;
    out.push([Math.round(t * 1e6) / 1e6, BANK, kw, g]);
  }
  return out;
}

/** str(float) of a Python float: 4.0 -> '4.0' (kinetic without `times` splits str(start)) */
function pyFloat(v: number): string {
  return Number.isInteger(v) ? `${v}.0` : String(v);
}

function stableSort(ev: SoundEvent[]): SoundEvent[] {
  return ev.map((e, i) => ({ e, i })).sort((a, b) => a.e[0] - b.e[0] || a.i - b.i).map((x) => x.e);
}

/** studio/sfx.py placed(): free placements (plan.audio.sounds) */
export function placedEvents(items: unknown): SoundEvent[] {
  const ev: SoundEvent[] = [];
  for (const it of Array.isArray(items) ? items : []) {
    if (!it || typeof it !== 'object' || Array.isArray(it)) continue;
    const o = it as Rec;
    if (truthy(get(o, 'event', '')) && !truthy(get(o, 'sound', ''))) {
      const t = Number(get(o, 't', get(o, 'at', 0)));
      const g = Number(get(o, 'gain_db', 0) || 0);
      if (Number.isFinite(t) && Number.isFinite(g)) ev.push([t, BANK, bankKw(o), g]);
      continue;
    }
    const name = pyStr(get(o, 'sound', '')).trim().replace(/-/g, '_');
    if (!SOUNDS.has(name)) continue;
    const d = SOUND_DEFAULTS[name]!;
    try {
      const kw: Kw = {};
      for (const [k, v] of Object.entries(o)) {
        if (!has(d, k)) continue;
        const dv = d[k];
        kw[k] = typeof dv === 'number' ? num(v) : Array.isArray(v) ? v.map((x) => num(x)) : (v as never);
      }
      if (has(o, 'seed')) kw.seed = Math.trunc(num(o.seed));
      if (has(o, 'vary')) kw.vary = pyStr(o.vary);
      let t = num(get(o, 't', get(o, 'at', 0)));
      if (pyStr(get(o, 'align', 'moment')) !== 'start') t -= moment(name, Object.fromEntries(Object.entries(kw).filter(([k]) => has(d, k))) as Kw);
      ev.push([t, name, kw, num(get(o, 'gain_db', -6))]);
    } catch {
      continue;
    }
  }
  return ev;
}

/** studio/music.py music_marks(): the reveal(s) the music lands on */
export function musicHits(plan: Rec[], mcfg: Rec): number[] {
  if (has(mcfg, 'hits')) return (Array.isArray(mcfg.hits) ? mcfg.hits : []).map((h) => num(h));
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const set = new Set<number>();
  for (const e of plan) {
    if (e.fx === 'flash') set.add(r3(num(get(e, 'at', e.start))));
    if (e.fx === 'spotlight') set.add(r3(num(e.start)));
  }
  const hits = [...set].sort((a, b) => a - b);
  return hits.length ? [hits[0]!, ...hits.slice(1).filter((h) => h - hits[0]! > 1.0)] : [];
}

export function musicConfig(plan: Plan): Rec {
  const m = (plan as Rec).music;
  const mcfg: Rec = typeof m === 'string' ? { file: m } : m && typeof m === 'object' ? { ...(m as Rec) } : {};
  return on((planTracks(plan).music ?? {}).mute) ? {} : mcfg;
}

/** studio/render.py sound_parts(): every sound effect the export plays for this plan, sorted by time */
export function soundEvents(plan: Plan, defaultTrack?: (fx: string) => string): SoundEvent[] {
  const tracks = planTracks(plan);
  const lane = (k: string) => (tracks[k] && typeof tracks[k] === 'object' ? tracks[k]! : {});
  const sfxOn = !on(lane('sfx').mute);
  const meta = plan as Rec;
  const loaded = enginePlan(plan, defaultTrack);
  let ev: SoundEvent[] = [];
  try {
    if ((has(meta, 'sfx') ? truthy(meta.sfx) : true) && sfxOn) ev = clipEvents(loaded);
    const audio = meta.audio && typeof meta.audio === 'object' && !Array.isArray(meta.audio) ? (meta.audio as Rec) : {};
    if (sfxOn) ev = ev.concat(placedEvents(audio.sounds));
    const mcfg = musicConfig(plan);
    if (truthy(mcfg.file) && on(mcfg.riser) && sfxOn) for (const h of musicHits(loaded, mcfg)) ev.push(onAt(h, 'reverse_cymbal', {}, -9), [h, 'sub_drop', {}, -7]);
  } catch {
    return [];
  }
  return stableSort(ev);
}

/** number formatting shared with the engine (studio/soundtrack.py num_key) */
export function numKey(v: number): string {
  let s = v.toFixed(4);
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s === '-0' || s === '' ? '0' : s;
}

/** 'pop|f0=900' - a sound with its parameters as the sample bank names it (studio/soundtrack.py sound_key) */
export function soundKey(name: string, kw: Kw = {}): string {
  const parts = Object.keys(kw)
    .filter((k) => k !== 'seed' && k !== 'vary' && has(SOUND_DEFAULTS[name] ?? {}, k))
    .sort()
    .map((k) => {
      const v = kw[k];
      return `${k}=${Array.isArray(v) ? v.map(numKey).join(',') : typeof v === 'number' ? numKey(v) : String(v)}`;
    });
  return [name, ...parts].join('|');
}

/** The same sounds at the same times (what the stem has vs what the plan asks for now). */
export function sameEvents(a: SoundEvent[], b: SoundEvent[], tol = 1e-3): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (x[1] !== y[1] || Math.abs(x[0] - y[0]) > tol || Math.abs(x[3] - y[3]) > tol || soundKey(x[1], x[2]) !== soundKey(y[1], y[2])) return false;
  }
  return true;
}
