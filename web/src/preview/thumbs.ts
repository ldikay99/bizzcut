// Live style thumbnails (Styles panel): many small looping previews drawn by the same effect ports as the player,
// from ONE shared offscreen WebGL2 context (browsers cap live contexts at ~16, so never one per thumbnail).
//
//   * every thumbnail is a <canvas> registered with observe(); only the ones on screen are drawn (IntersectionObserver)
//   * one requestAnimationFrame loop draws the visible ones in turn (~24 fps, with a per-tick time budget) into the
//     shared context and hands each result over with transferToImageBitmap -> bitmaprenderer (no pixel copies)
//   * overlays are drawn on a transparency checkerboard; transitions run between two drawn sample shots (A -> B)
//   * the scene is a small engine frame (THUMB_W x THUMB_H, same layout maths, everything scales with W) with a
//     synthetic face track, no matte and no media, so text, stickers, callouts, captions... look like the render
import type { Clip, EffectSpec, ParamValue, Word } from '../api/types';
import { effectName, fxAt, rowKind } from './anim';
import { NotReady, onFontsChanged, prefetchFonts, setFontBase } from './fonts';
import type { Target } from './gl';
import { GL, I3 } from './gl';
import type { Meta } from './media';
import type { Img } from './raster';
import type { Services, State, Tex } from './frame';
import { EFFECTS, Frame } from './frame';
import { thumbsHeld } from './priority';
import './fx';

/** engine width of every thumbnail scene; the height follows the card (4:5) or the project's frame */
export const THUMB_W = 432;
const CARD_H = 540;
const FPS = 30;
const N = FPS * 120;
const TICK_MS = 1000 / 24;
const BUDGET_MS = 9;
const TEX_BUDGET = 64 * 1024 * 1024;
const BASE = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';
/** synthetic face (fractions of W / H / W) for the checkerboard and the drawn sample shots */
const FACE: Face = [0.5, 0.62, 0.16];

/** face of a scene frame: fractions of W, H, W */
export type Face = [number, number, number];
export type ThumbKind = 'overlay' | 'transition';
/** checker = transparency grid (overlays in the Styles panel); scene = the project's frames (or drawn sample shots) */
export type ThumbBg = 'checker' | 'scene';

/** what a thumbnail draws: a clip starting at 0, looped over `period` seconds from `from` */
export interface ThumbSpec {
  clip: Clip;
  kind: ThumbKind;
  bg: ThumbBg;
  /** engine size of the scene */
  W: number;
  H: number;
  /** loop length (s) */
  period: number;
  /** clip-local time of the loop start (transitions start a little before the clip, on shot A) */
  from: number;
  /** edit-time words for captions (relative to the clip start) */
  words: Word[];
}

export interface ThumbOptions {
  /** background of overlays (text, stickers...): checkerboard (default) or the project's frame */
  overlayBg?: ThumbBg;
  /** H / W of the project's frames (default 16 / 9) */
  sceneAspect?: number;
}

/** the preview can draw this effect with these params */
export function thumbDrawable(clip: Clip): boolean {
  const impl = EFFECTS.get(effectName(clip.fx).name);
  if (!impl) return false;
  if (!impl.supports) return true;
  try {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(clip)) if (!k.startsWith('_')) o[k] = v;
    return impl.supports(o);
  } catch {
    return false;
  }
}

/**
 * The live thumbnail shows this clip faithfully (the player's canDraw rule): drawable, and not one of the effects
 * drawn only approximately (random fields, heavy retiming). Cards that are not live play the engine's loop instead.
 */
export function thumbLive(clip: Clip): boolean {
  if (!thumbDrawable(clip)) return false;
  const ap = EFFECTS.get(effectName(clip.fx).name)?.approx;
  if (typeof ap !== 'function') return !ap;
  try {
    const o: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(clip)) if (!k.startsWith('_')) o[k] = v;
    return !ap(o);
  } catch {
    return false;
  }
}

const clampN = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** generic keys a thumbnail ignores (x / y stay: captions, messages and lower thirds place themselves with y) */
const DROP = ['keyframes', 'opacity', 'fade_in', 'fade_out'] as const;
const SAMPLE_WORDS = 'Your captions show up right here'.split(' ');

/**
 * The thumbnail version of a (styled) clip: moved to t = 0, its time params shifted along, generic fades and
 * keyframes dropped, and placed so the look fills the small frame (text centred and large, stickers and callouts in
 * the middle). `words` = the editor's transcript (edit time) for captions. Camera moves, grade looks and transitions
 * always play on the scene (the project's frames); overlays on the checkerboard unless asked otherwise.
 */
export function thumbSpec(styled: Clip, spec: EffectSpec | undefined, words: Word[] = [], opts: ThumbOptions = {}): ThumbSpec {
  const start = styled.start;
  const dur = Math.max(0.05, styled.end - styled.start);
  const c: Clip = { ...styled, id: `thumb:${styled.fx}`, start: 0, end: dur, enabled: true };
  for (const p of spec?.params ?? []) {
    if (p.type !== 'time') continue;
    const v = c[p.key];
    if (v === undefined || v === null || v === '' || typeof v === 'object') continue;
    c[p.key] = String(v)
      .split('|')
      .map((s) => (s.trim() && Number.isFinite(Number(s)) ? String(Math.round((Number(s) - start) * 1e4) / 1e4) : s))
      .join('|');
  }
  const name = effectName(c.fx).name;
  for (const k of DROP) delete c[k];
  const track = spec?.track ?? rowKind(c.track);
  const transition = spec?.category === 'transition' || track === 'transitions';
  const sceneH = Math.round(THUMB_W * (opts.sceneAspect ?? 16 / 9));
  const onScene = transition || track === 'camera' || track === 'grade' || spec?.category === 'grade' || opts.overlayBg === 'scene';
  const bg: ThumbBg = onScene ? 'scene' : 'checker';
  const W = THUMB_W;
  const H = bg === 'scene' ? sceneH : CARD_H;
  if (transition) {
    // a little slower than on the timeline so the move reads in a small card
    const d = clampN(dur * 1.5, 0.6, 1.2);
    c.end = d;
    if (spec?.params.some((p) => p.key === 'at') || 'at' in c) c.at = String(Math.round((d / 2) * 1e4) / 1e4);
    return { clip: c, kind: 'transition', bg, W, H, period: d + 0.8, from: -0.4, words: [] };
  }
  let d = clampN(dur, 1.4, 3.6);
  let ws: Word[] = [];
  if (name === 'text') {
    c.pos = 'middle';
    // the clip's first line (or a short phrase of it) on one or two lines, as large as the card allows: the
    // effect's layout shrinks the size until the longest line fits, so the whole phrase reads at card size
    c.size = 0.2;
    if (typeof c.text === 'string') c.text = thumbPhrase(c.text);
    // word-by-word looks reveal the phrase quickly, so the card reads as the whole phrase most of its loop
    if (c.speed === undefined || c.speed === null || c.speed === '') c.speed = 0.6;
    delete c.times;
  } else if (name === 'sticker') {
    c.anchor = 'center';
    c.size = Math.max(Number(c.size ?? 0.2) || 0.2, 0.42);
  } else if (name === 'callout') {
    c.target = 'point';
    c.x = 0.5;
    c.y = 0.5;
  } else if (name === 'highlight-box') {
    Object.assign(c, { x: 0.1, y: 0.36, w: 0.8, h: 0.22 });
  } else if (name === 'captions') {
    ws = words.filter((w) => w.e > start && w.s < styled.end).slice(0, 9).map((w) => ({ w: w.w, s: Math.max(0, w.s - start), e: Math.max(0.05, w.e - start) }));
    if (ws.length < 2) ws = SAMPLE_WORDS.map((w, j) => ({ w, s: 0.1 + j * 0.32, e: 0.1 + j * 0.32 + 0.28 }));
    const t0 = ws[0].s;
    ws = ws.map((w) => ({ ...w, s: w.s - t0 + 0.1, e: w.e - t0 + 0.1 }));
    d = clampN(ws[ws.length - 1].e + 0.45, 1.2, 4);
    c.words = 'thumb';
    c.size = Math.max(Number(c.size ?? 0.074) || 0.074, 0.1);
  }
  c.end = d;
  return { clip: c, kind: 'overlay', bg, W, H, period: d + 0.45, from: 0, words: ws };
}

/**
 * What a title card shows: the first line of the text, cut to a short phrase at a word boundary (about 24
 * characters), on one line when short, else on two balanced lines.
 */
export function thumbPhrase(text: string, max = 24): string {
  const first = text.split('|').map((l) => l.trim()).find(Boolean) ?? text.trim();
  const words = first.split(/\s+/).filter(Boolean);
  if (!words.length) return text;
  const out: string[] = [];
  for (const w of words) {
    if (out.length && [...out, w].join(' ').length > max) break;
    out.push(w);
  }
  const phrase = out.join(' ');
  if (phrase.length <= 10 || out.length < 2) return phrase;
  let best = 1;
  for (let k = 1; k < out.length; k++) {
    const d = Math.abs(out.slice(0, k).join(' ').length - out.slice(k).join(' ').length);
    if (d < Math.abs(out.slice(0, best).join(' ').length - out.slice(best).join(' ').length)) best = k;
  }
  return `${out.slice(0, best).join(' ')}|${out.slice(best).join(' ')}`;
}

/** apply a param patch (null removes the key) */
export function withParams(clip: Clip, params: Record<string, ParamValue>): Clip {
  const c: Clip = { ...clip };
  for (const [k, v] of Object.entries(params)) {
    if (v === null) delete c[k];
    else c[k] = v;
  }
  return c;
}

/** the project's look for scene thumbnails: two graded frames (A, B: transitions cut from A to B) and their faces */
export interface ThumbScene {
  a: CanvasImageSource;
  b: CanvasImageSource;
  faceA: Face;
  faceB: Face;
}

// ---------------------------------------------------------------------------------------------------------------

interface Entry {
  canvas: HTMLCanvasElement;
  spec: ThumbSpec;
  visible: boolean;
  st: State;
  t0: number;
  drawn: boolean;
  failed: boolean;
  onFail?: () => void;
  out: ImageBitmapRenderingContext | CanvasRenderingContext2D | null;
}

interface TexEntry extends Tex {
  version: number;
  bytes: number;
  used: number;
  ephemeral: boolean;
}

function syntheticMeta(W: number, H: number, f: Face): Meta {
  const face = new Float32Array(N * 3);
  for (let i = 0; i < N; i++) face.set(f, i * 3);
  return {
    W, H, fps: FPS, n: N, src: [W, H], face, hasFace: new Uint8Array(N).fill(1), cuts: [], shot: new Int32Array(N),
    matte: { chunk: 90, chunks: [], shape: null, cols: 10 }, grade: null,
  };
}

/** draw an image cover-fit into a w x h canvas */
function cover(src: CanvasImageSource, w: number, h: number): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  const sw = (src as { width: number }).width || w;
  const sh = (src as { height: number }).height || h;
  const k = Math.max(w / sw, h / sh);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, (w - sw * k) / 2, (h - sh * k) / 2, sw * k, sh * k);
  return c;
}

/** the two sample shots transitions run between: drawn gradients with a figure and a big A / B */
function sampleShot(w: number, h: number, which: 'A' | 'B', face: Face = FACE): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, w * 0.4, h);
  if (which === 'A') {
    grad.addColorStop(0, '#3b2550');
    grad.addColorStop(1, '#d9774a');
  } else {
    grad.addColorStop(0, '#0d3348');
    grad.addColorStop(1, '#58b7c9');
  }
  g.fillStyle = grad;
  g.fillRect(0, 0, w, h);
  // a soft light and a figure, so motion (whips, zooms, spins) reads clearly
  const lg = g.createRadialGradient(w * 0.75, h * 0.2, 0, w * 0.75, h * 0.2, w * 0.7);
  lg.addColorStop(0, 'rgba(255,255,255,0.28)');
  lg.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = lg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = which === 'A' ? 'rgba(24,12,30,0.78)' : 'rgba(4,20,30,0.78)';
  const fx = w * face[0];
  const fy = h * face[1];
  const r = w * face[2];
  g.beginPath();
  g.ellipse(fx, fy, r * 0.82, r, 0, 0, Math.PI * 2);
  g.fill();
  g.beginPath();
  g.ellipse(fx, fy + r * 2.9, r * 2.3, r * 1.6, 0, Math.PI, 0);
  g.fill();
  g.fillRect(fx - r * 2.3, fy + r * 2.9, r * 4.6, h);
  g.fillStyle = 'rgba(255,255,255,0.92)';
  g.font = `800 ${Math.round(h * 0.2)}px system-ui, sans-serif`;
  g.textBaseline = 'top';
  g.fillText(which, w * 0.08, h * 0.06);
  return c;
}

/** the transparency grid overlays are drawn on */
function checker(w: number, h: number): OffscreenCanvas {
  const c = new OffscreenCanvas(w, h);
  const g = c.getContext('2d')!;
  g.fillStyle = '#2b2b33';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#383842';
  const s = Math.max(6, Math.round(w / 14));
  for (let y = 0; y < h; y += s) for (let x = (y / s) % 2 ? s : 0; x < w; x += 2 * s) g.fillRect(x, y, s, s);
  return c;
}

class ThumbRenderer {
  private gl: GL | null = null;
  private surface: OffscreenCanvas | HTMLCanvasElement | null = null;
  private offscreen = typeof OffscreenCanvas !== 'undefined';
  private entries = new Map<HTMLCanvasElement, Entry>();
  private io: IntersectionObserver | null = null;
  private raf = 0;
  private last = 0;
  private cursor = 0;
  private frame = 0;
  private paused = false;
  private reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  private texes = new Map<number, TexEntry>();
  private texBytes = 0;
  private bases = new Map<string, { checker: Target; A: Target; B: Target }>();
  private metas = new Map<string, Meta>();
  private scene: ThumbScene | null = null;
  private svc: Services | null = null;
  private offFonts: (() => void) | null = null;
  /** true when no WebGL2: every thumbnail shows its placeholder */
  unavailable = false;

  private ensureGl(): GL | null {
    if (this.gl && !this.gl.lost) return this.gl;
    if (this.gl?.lost) this.resetGl();
    try {
      this.surface = this.offscreen ? new OffscreenCanvas(160, 200) : document.createElement('canvas');
      this.gl = new GL(this.surface);
    } catch {
      this.unavailable = true;
      this.gl = null;
      return null;
    }
    setFontBase(BASE);
    // in the background, a couple at a time: a card draws with a stand-in and is redrawn when its font arrives (each
    // card's own font loads first, on demand); fourteen fonts at once held every connection the project needed
    prefetchFonts();
    this.offFonts ??= onFontsChanged(() => {
      for (const e of this.entries.values()) this.resetEntry(e);
      this.kick();
    });
    this.svc = this.services();
    return this.gl;
  }

  private resetGl() {
    this.texes.clear();
    this.texBytes = 0;
    this.bases.clear();
    for (const e of this.entries.values()) e.st = new Map();
    this.gl = null;
  }

  private services(): Services {
    return {
      meta: this.metaFor(THUMB_W, CARD_H, FACE),
      texOf: this.texOf,
      cutFrame: (idx) => this.shotFor(idx),
      video: () => null,
      graded: (src) => {
        const gl = this.gl!;
        const out = gl.target(src.w, src.h);
        gl.bindTarget(out);
        gl.draw(gl.p.warp, { u_src: src.tex, u_inv: I3, u_border: 1 });
        return out;
      },
      image: () => null,
      bitmap: () => null,
      mediaUrl: () => null,
      cutUrl: null,
      matteMean: () => null,
      matteLoading: () => false,
      pending: () => {},
      words: [],
    };
  }

  /** cut frame idx of the current transition thumbnail: shot A before its cut, B after */
  private cutIdx = 0;
  private curBases: { checker: Target; A: Target; B: Target } | null = null;
  private shotFor(idx: number): Target | null {
    const b = this.curBases;
    if (!b) return null;
    return idx < this.cutIdx ? b.A : b.B;
  }

  private metaFor(W: number, H: number, f: Face): Meta {
    const k = `${W}x${H}:${f.join(',')}`;
    let m = this.metas.get(k);
    if (!m) {
      if (this.metas.size > 8) this.metas.clear();
      this.metas.set(k, (m = syntheticMeta(W, H, f)));
    }
    return m;
  }

  /** the project's frames for scene thumbnails (null: drawn sample shots); every scene thumbnail redraws */
  setScene(scene: ThumbScene | null) {
    if (scene === this.scene) return;
    this.scene = scene;
    if (this.gl) for (const b of this.bases.values()) for (const t of [b.checker, b.A, b.B]) this.gl.release(t);
    this.bases.clear();
    for (const e of this.entries.values()) if (e.spec.bg === 'scene') this.resetEntry(e);
    this.kick();
  }

  private faceOf(s: ThumbSpec, which: 'A' | 'B'): Face {
    if (s.bg === 'checker' || !this.scene) return FACE;
    return which === 'A' ? this.scene.faceA : this.scene.faceB;
  }

  private texOf = (im: Img, ephemeral = false): Tex => {
    const gl = this.gl!;
    let e = this.texes.get(im.id);
    if (!e || e.version !== im.version) {
      const mips = !ephemeral && im.w * im.h > 64 * 64;
      const tex = gl.upload(e?.tex ?? null, im.c, { premultiply: true, mips });
      if (!e) {
        e = { tex, w: im.w, h: im.h, version: im.version, bytes: im.w * im.h * (mips ? 5.4 : 4), used: this.frame, ephemeral };
        this.texes.set(im.id, e);
        this.texBytes += e.bytes;
      } else e.version = im.version;
    }
    e.used = this.frame;
    return e;
  };

  private evict() {
    const gl = this.gl!;
    for (const [id, e] of this.texes) {
      if (e.ephemeral && e.used < this.frame) {
        gl.deleteTex(e.tex);
        this.texBytes -= e.bytes;
        this.texes.delete(id);
      }
    }
    if (this.texBytes <= TEX_BUDGET) return;
    const old = [...this.texes.entries()].sort((a, b) => a[1].used - b[1].used);
    for (const [id, e] of old) {
      if (this.texBytes <= TEX_BUDGET * 0.7 || e.used >= this.frame - 2) break;
      gl.deleteTex(e.tex);
      this.texBytes -= e.bytes;
      this.texes.delete(id);
    }
  }

  private basesFor(w: number, h: number) {
    const gl = this.gl!;
    const key = `${w}x${h}`;
    const hit = this.bases.get(key);
    if (hit) return hit;
    if (this.bases.size > 3) {
      for (const b of this.bases.values()) for (const t of [b.checker, b.A, b.B]) gl.release(t);
      this.bases.clear();
    }
    const mk = (src: OffscreenCanvas) => {
      const tex = gl.upload(null, src);
      const t = gl.target(w, h);
      gl.bindTarget(t);
      gl.draw(gl.p.warp, { u_src: tex, u_inv: I3, u_border: 1 });
      gl.deleteTex(tex);
      return t;
    };
    const sc = this.scene;
    const b = {
      checker: mk(checker(w, h)),
      A: mk(sc ? cover(sc.a, w, h) : sampleShot(w, h, 'A')),
      B: mk(sc ? cover(sc.b, w, h) : sampleShot(w, h, 'B')),
    };
    this.bases.set(key, b);
    return b;
  }

  // ---------- registration ----------
  /** start drawing `spec` into `canvas` while it is on screen; returns the unregister function */
  observe(canvas: HTMLCanvasElement, spec: ThumbSpec, onFail?: () => void): () => void {
    if (!this.io) {
      this.io = new IntersectionObserver(
        (list) => {
          for (const it of list) {
            const e = this.entries.get(it.target as HTMLCanvasElement);
            if (!e) continue;
            e.visible = it.isIntersecting;
            if (!e.visible && e.st.size) this.resetEntry(e);
          }
          this.kick();
        },
        { rootMargin: '60px' },
      );
    }
    // start mid-loop so a card shows its look at once (not the empty first frame of an entrance)
    const e: Entry = { canvas, spec, visible: false, st: new Map(), t0: performance.now() - spec.period * 400, drawn: false, failed: false, onFail, out: null };
    this.entries.set(canvas, e);
    this.io.observe(canvas);
    return () => {
      this.io?.unobserve(canvas);
      this.resetEntry(e);
      this.entries.delete(canvas);
    };
  }

  /** new clip / look for an already registered canvas (the clip's text changed...): redraw from scratch */
  update(canvas: HTMLCanvasElement, spec: ThumbSpec) {
    const e = this.entries.get(canvas);
    if (!e || e.spec === spec) return;
    e.spec = spec;
    e.failed = false;
    this.resetEntry(e);
    this.kick();
  }

  /** pause the animation (e.g. while the player plays): thumbnails keep their last frame */
  setPaused(p: boolean) {
    this.paused = p;
    if (!p) this.kick();
  }

  private resetEntry(e: Entry) {
    for (const v of e.st.values()) {
      if (v && typeof v === 'object') {
        if ('tex3' in v) this.gl?.deleteTex((v as { tex3: WebGLTexture }).tex3);
        if ('fbo' in v && 'tex' in v) this.gl?.release(v as Target);
      }
    }
    e.st = new Map();
    e.drawn = false;
  }

  private kick() {
    if (this.raf) return;
    this.raf = requestAnimationFrame(this.tick);
  }

  private holdTimer: ReturnType<typeof setTimeout> | null = null;

  private tick = (now: number) => {
    this.raf = 0;
    const visible = [...this.entries.values()].filter((e) => e.visible && !e.failed);
    if (!visible.length) return;
    // the player's frame is still being made (a project opening, a seek): wait, then go on (priority.ts)
    const held = thumbsHeld();
    if (held > 0) {
      if (!this.holdTimer) this.holdTimer = setTimeout(() => {
        this.holdTimer = null;
        this.kick();
      }, Math.min(held, 250));
      return;
    }
    const animate = !this.paused && !this.reduced && !document.hidden;
    if (now - this.last < TICK_MS - 2 && visible.every((e) => e.drawn)) {
      if (animate) this.kick();
      return;
    }
    this.last = now;
    const gl = this.ensureGl();
    if (!gl) {
      for (const e of visible) {
        e.failed = true;
        e.onFail?.();
      }
      return;
    }
    const t0 = performance.now();
    // undrawn ones first (newly scrolled in), then round-robin within the time budget
    const order = [...visible.filter((e) => !e.drawn), ...rotate(visible.filter((e) => e.drawn), this.cursor)];
    let done = 0;
    for (const e of order) {
      if (done > 0 && performance.now() - t0 > BUDGET_MS) break;
      if (e.drawn && !animate) continue;
      this.draw(e, now);
      done++;
    }
    this.cursor += done;
    this.frame++;
    this.evict();
    if (animate || visible.some((e) => !e.drawn && !e.failed)) this.kick();
  };

  private draw(e: Entry, now: number) {
    const gl = this.gl!;
    const cw = e.canvas.width;
    const ch = e.canvas.height;
    if (cw < 8 || ch < 8) return;
    const surf = this.surface!;
    if (surf.width !== cw || surf.height !== ch) {
      surf.width = cw;
      surf.height = ch;
    }
    const s = e.spec;
    const still = this.reduced || this.paused;
    const phase = still ? s.period * 0.62 : ((now - e.t0) / 1000) % s.period;
    const lt0 = s.from + phase;
    const i = Math.max(0, Math.floor(lt0 * FPS + 0.002));
    const lt = i / FPS;
    const c = s.clip;
    const dur = c.end - c.start;
    const at = Number(c.at ?? dur / 2);
    this.cutIdx = Math.round(at * FPS);
    const b = this.basesFor(cw, ch);
    this.curBases = b;
    const side = s.kind === 'transition' && lt0 >= at ? 'B' : 'A';
    const native = s.bg === 'checker' ? b.checker : side === 'A' ? b.A : b.B;
    const face = this.faceOf(s, side);
    const svc = this.svc!;
    svc.words = s.words;
    svc.meta = this.metaFor(s.W, s.H, this.faceOf(s, 'A'));
    gl.W = s.W;
    gl.H = s.H;
    const C = new Frame(gl, svc, cw, ch, i, [face[0] * s.W, face[1] * s.H, face[2] * s.W], native, () => null);
    let ok = true;
    if (lt0 >= 0 && lt0 < dur) {
      const fxi = fxAt(c, lt, N, FPS);
      const impl = EFFECTS.get(fxi.name);
      C.lt = lt;
      try {
        if (!impl) throw new Error(`no preview for ${c.fx}`);
        impl.draw(C, fxi, e.st);
      } catch (err) {
        ok = false;
        if (!(err instanceof NotReady)) {
          console.warn(`style thumbnail: ${c.fx} failed`, err);
          e.failed = true;
          e.onFail?.();
        }
      }
    }
    const cur = C.materialize();
    if (ok) {
      gl.bindTarget(null, true);
      gl.draw(gl.p.warp, { u_src: cur.tex, u_inv: I3, u_border: 1 });
      this.present(e, surf);
      e.drawn = true;
    }
    gl.release(cur);
  }

  private present(e: Entry, surf: OffscreenCanvas | HTMLCanvasElement) {
    if (!e.out) e.out = (surf instanceof HTMLCanvasElement ? e.canvas.getContext('2d') : e.canvas.getContext('bitmaprenderer')) as Entry['out'];
    if (!e.out) return;
    if ('transferFromImageBitmap' in e.out) e.out.transferFromImageBitmap((surf as OffscreenCanvas).transferToImageBitmap());
    else e.out.drawImage(surf as HTMLCanvasElement, 0, 0);
  }
}

function rotate<T>(a: T[], k: number): T[] {
  if (!a.length) return a;
  const s = k % a.length;
  return [...a.slice(s), ...a.slice(0, s)];
}

let shared: ThumbRenderer | null = null;
/** the one thumbnail renderer of the page */
export function thumbs(): ThumbRenderer {
  return (shared ??= new ThumbRenderer());
}
export type { ThumbRenderer };
