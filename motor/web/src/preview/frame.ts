// The GPU counterpart of the engine's per-frame context (render.py Scene.ctx + vendor/fx.py comp/place/camera):
// c.img is `cur` (a render target in engine space), c.m is the person matte (a texture in frame-start space plus
// the transform/clip/gain the effects applied since), c.fx / c.fy / c.fw the face. Effects call these methods the
// way the Python calls F.place / F.comp / F.camera / F.shift, so the ports read like the originals.
import type { Mat3, Target, U } from './gl';
import { GL, I3, apply, inv, mul } from './gl';
import type { Img } from './raster';
import type { Fx } from './anim';
import type { PushDrawn } from './api';
import type { Meta } from './media';
import { faceAt } from './media';

export interface Tex {
  tex: WebGLTexture;
  w: number;
  h: number;
}

/** per-clip cache that lives as long as the clip's params do (the engine's e.state) */
export type State = Map<string, unknown>;

export interface Services {
  meta: Meta;
  /** GL texture for a raster (cached per Img; ephemeral rasters are freed after the frame) */
  texOf(im: Img, ephemeral?: boolean): Tex;
  /** graded cut frame `idx` at engine size (transition sides, refs backgrounds, face chips); null until loaded */
  cutFrame(idx: number): Target | null;
  /**
   * a helper video at media time t (live cards, B-roll): its texture, or the last one while it seeks. `speed`: media
   * seconds per clip second (a B-roll at 1.6x): playing, the element runs at the player's rate times that
   */
  video(key: string, url: string, t: number, fps?: number, speed?: number): (Tex & { fresh: boolean }) | null;
  /** a helper video put on media time t ahead of its clip (paused): no load / seek wait when the clip begins */
  videoWarm?(key: string, url: string, t: number, fps?: number): void;
  /** grade a texture with the base grade of shot `shot` (frames of this video used as cards) */
  graded(src: Tex, shot: number): Target;
  /** a still image (frame grab of a video at t, or an image file) as a texture; null until loaded */
  image(key: string, url: string, t?: number): Tex | null;
  /** the same still as a bitmap (rasters that embed it, e.g. reference cards); null until loaded */
  bitmap(key: string, url: string, t?: number): ImageBitmap | null;
  /** the still `key` could not be read (missing file, bad time): it stays null, nothing to wait for */
  imageFailed?(key: string): boolean;
  /** URL for a media path of the plan (absolute path or project file): its light copy when there is one */
  mediaUrl(path: string): string | null;
  /** the light streaming copy of a video path, when the server made one (null: none) */
  lite?(path: string): string | null;
  /**
   * a media clip's video at file time t (the last frame at or before t, as the engine reads it), mipmapped; a volume
   * (0-1) makes it heard while playing; null until it shows that frame
   */
  media?(key: string, url: string, t: number, volume: number | null, speed?: number): (Tex & { fresh: boolean }) | null;
  /** a media clip's element put on t ahead of its start (playback: no stall when the clip begins) */
  mediaWarm?(key: string, url: string, t: number): void;
  /** source time shown at edit time t (media clips that follow the edit) */
  sourceAt?(t: number): number;
  /** the cut's piece holding edit time t and the next cut after it (synced media clips change decoders there) */
  pieceAt?(t: number): { i: number; next: number | null };
  cutUrl: string | null;
  /** matte occupancy over an engine box at frame i (null: no matte) */
  matteMean(i: number, box: [number, number, number, number]): number | null;
  /** frame i has a person matte that is still downloading (choices made from it must wait) */
  matteLoading(i: number): boolean;
  /** mark the frame as incomplete (an asset is still loading): it is redrawn when the asset arrives */
  pending(what: string): void;
  words: { w: string; s: number; e: number }[];
}

/**
 * What one clip drew on a frame (engine px), recorded for the player's stage (select / move / scale on the picture):
 * the union of every layer it composited (tight to the visible pixels when known) and the corners of its largest layer
 * (rotated stickers get a rotated box).
 */
export interface DrawnBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  /** corners of the largest layer: x0 y0, x1 y1, x2 y2, x3 y3 (top-left, top-right, bottom-right, bottom-left) */
  main: number[];
  area: number;
}

/** visible-pixel box of a raster in its own px [x0, y0, x1, y1] (cached per raster version; null = empty) */
const alphaBoxes = new WeakMap<Img, { v: number; b: [number, number, number, number] | null }>();
export function alphaBox(im: Img): [number, number, number, number] | null {
  const hit = alphaBoxes.get(im);
  if (hit && hit.v === im.version) return hit.b;
  let b: [number, number, number, number] | null = null;
  try {
    const d = im.g.getImageData(0, 0, im.w, im.h).data;
    let x0 = im.w;
    let y0 = im.h;
    let x1 = -1;
    let y1 = -1;
    for (let y = 0; y < im.h; y++) {
      const row = y * im.w * 4;
      for (let x = 0; x < im.w; x++) {
        if (d[row + x * 4 + 3] > 24) {
          if (x < x0) x0 = x;
          if (x > x1) x1 = x;
          if (y < y0) y0 = y;
          y1 = y;
        }
      }
    }
    b = x1 >= 0 ? [x0, y0, x1 + 1, y1 + 1] : null;
  } catch {
    b = [0, 0, im.w, im.h];
  }
  alphaBoxes.set(im, { v: im.version, b });
  return b;
}

export interface MatteState {
  /** current engine px -> frame-start engine px */
  M: Mat3;
  /** current-space clip rect (outside = no person) */
  rect: [number, number, number, number];
  gain: number;
  wrap: [number, number];
}

export class Frame {
  readonly W: number;
  readonly H: number;
  /** frame index, frame time (i / fps), clip-local time (set per clip) */
  readonly i: number;
  readonly t: number;
  readonly fps: number;
  lt = 0;
  fx: number;
  fy: number;
  fw: number;
  /** current composite; null while only camera moves happened (the base is drawn lazily through baseInv) */
  cur: Target | null = null;
  baseInv: Mat3 = I3;
  /** border of the moves folded into baseInv (0 reflect, 1 replicate, 3 wrap) */
  baseBorder: 0 | 1 | 3 = 0;
  matte: MatteState;
  /**
   * the current clip's layer transform (engine px -> engine px), applied to everything it composites: render.layer_xf
   * of LAYER_FX clips, or the live transform of a clip being dragged on the stage
   */
  xf: Mat3 | null = null;
  /** recording what the current clip draws (null: not recording); `tight` reads raster alpha for exact boxes */
  rec: DrawnBox | null = null;
  tight = false;
  /** matte texture (frame-start space) or null when this frame has none */
  matteTex: WebGLTexture | null = null;
  private matteBuilt = false;

  /**
   * face of frame j of the cut (engine px, through the plan's framing): the whole track, for steady layouts
   * (pushFrame). The compositor sets it; the default reads the meta without framing.
   */
  faceOf: (j: number) => [number, number, number];
  /** push / split layouts drawn on this frame, per clip id (reported to the stage) */
  pushed = new Map<string, PushDrawn>();
  /** every whole-picture move of this frame so far (framing, camera moves, transitions, layouts), engine px -> engine
   *  px: the stage and the AI view map points of the footage through it so they follow the picture */
  cam: Mat3 = I3;
  /** the footage is no longer seen (a clip covers the whole frame): the AI view draws no body for it */
  covered = false;
  /** other videos shown on this frame (media clips): which file, at which file time, and source px -> engine px */
  shown: { id: string; src: string; t: number; M: Mat3; clip: [number, number, number, number]; w: number; h: number }[] = [];
  /**
   * a layer an effect lifted over the Video rows (chroma-key mode=transparent: the person, so a clip on a Video row
   * becomes their background): drawn when the frame leaves the Video group, or at the end (render.flush_lift)
   */
  lift: (() => void) | null = null;

  flushLift() {
    const f = this.lift;
    this.lift = null;
    if (f) f();
  }

  constructor(
    readonly gl: GL,
    readonly S: Services,
    readonly rw: number,
    readonly rh: number,
    i: number,
    face: [number, number, number],
    private native: Target,
    private buildMatte: (frame?: number, guide?: WebGLTexture) => WebGLTexture | null,
  ) {
    this.W = gl.W;
    this.H = gl.H;
    this.i = i;
    this.fps = S.meta.fps;
    this.t = i / this.fps;
    [this.fx, this.fy, this.fw] = face;
    this.faceOf = (j) => faceAt(S.meta, j);
    this.matte = { M: I3, rect: [0, 0, this.W, this.H], gain: 1, wrap: [0, 0] };
  }

  /** draw the pending base (camera transform) into a target */
  materialize(): Target {
    if (this.cur) return this.cur;
    const gl = this.gl;
    const t = gl.target(this.rw, this.rh);
    gl.bindTarget(t);
    gl.draw(gl.p.base, { u_src: this.native.tex, u_srcSize: [this.native.w, this.native.h], u_inv: this.baseInv, u_cubic: 1, u_bmode: this.baseBorder });
    this.cur = t;
    return t;
  }

  /** replace cur with a new target (the old one goes back to the pool) */
  swap(next: Target) {
    if (this.cur && this.cur !== next) this.gl.release(this.cur);
    this.cur = next;
  }

  // ---------- matte ----------
  private matteU(): Record<string, U> {
    if (!this.matteBuilt) {
      this.matteBuilt = true;
      this.matteTex = this.buildMatte();
    }
    const m = this.matte;
    return { u_matte: this.matteTex, u_mM: m.M, u_mRect: m.rect, u_mGain: this.matteTex ? m.gain : 0, u_mWrap: m.wrap };
  }

  /** the person matte of another frame (a freeze frame, its picture as the edge guide), unmoved */
  freezeMatte(frame: number, guide: Tex) {
    this.matteBuilt = true;
    this.matteTex = this.buildMatte(frame, guide.tex);
    this.matte = { M: I3, rect: [0, 0, this.W, this.H], gain: 1, wrap: [0, 0] };
  }

  get hasMatte(): boolean {
    this.matteU();
    return !!this.matteTex;
  }

  // ---------- compositing (fx.comp / fx.place) ----------
  /** generic textured (or solid) quad, M = unit quad -> engine px */
  quad(src: Tex | null, M: Mat3, o: { alpha?: number; mode?: 0 | 1 | 2; UV?: Mat3; color?: readonly number[]; rr?: [number, number, number, number]; clipUV?: [number, number, number, number]; inner?: [number, number, number, number] } = {}) {
    const gl = this.gl;
    if (this.xf) M = mul(this.xf, M);
    if (this.rec) this.record(M, o.inner);
    const cur = this.materialize();
    const a = o.alpha ?? 1;
    const c = o.color ?? [1, 1, 1, 1];
    const mode = o.mode ?? 0;
    // the matte is built lazily into its own target: before binding ours
    const mu = mode ? this.matteU() : { u_mGain: 0 };
    gl.bindTarget(cur);
    gl.draw(
      gl.p.quad,
      {
        u_tex: src ? src.tex : null,
        u_useTex: src ? 1 : 0,
        u_color: [c[0] * a * (c[3] ?? 1), c[1] * a * (c[3] ?? 1), c[2] * a * (c[3] ?? 1), a * (c[3] ?? 1)],
        u_rr: o.rr ?? [0, 0, -1, 1],
        u_mode: mode,
        u_face: [this.fx, this.fy, this.fw],
        u_clipUV: o.clipUV ?? [-1, -1, 2, 2],
        ...mu,
      },
      M,
      o.UV ?? I3,
      'over',
    );
  }

  /** a layer's footprint in the clip's bounds: the whole rect, or its visible pixels (unit coords of the shown window) */
  record(M: Mat3, inner?: [number, number, number, number]) {
    const [u0, v0, u1, v1] = inner ?? [0, 0, 1, 1];
    const pts = [apply(M, u0, v0), apply(M, u1, v0), apply(M, u1, v1), apply(M, u0, v1)];
    const r = this.rec!;
    for (const [x, y] of pts) {
      if (x < r.x0) r.x0 = x;
      if (y < r.y0) r.y0 = y;
      if (x > r.x1) r.x1 = x;
      if (y > r.y1) r.y1 = y;
    }
    const area = Math.abs((M[0] * M[4] - M[1] * M[3]) * (u1 - u0) * (v1 - v0));
    if (area > r.area) {
      r.area = area;
      r.main = pts.flat();
    }
  }

  /** visible window of a raster within [sx, sy, sw, sh], in unit coords of that window (undefined: whole) */
  private innerOf(im: Img | Tex, sx: number, sy: number, sw: number, sh: number, ephemeral: boolean): [number, number, number, number] | undefined {
    if (!this.rec || !this.tight || ephemeral || !('c' in im)) return undefined;
    const b = alphaBox(im as Img);
    if (!b) return [0, 0, 0, 0];
    const c = (v: number) => Math.max(0, Math.min(1, v));
    return [c((b[0] - sx) / sw), c((b[1] - sy) / sh), c((b[2] - sx) / sw), c((b[3] - sy) / sh)];
  }

  /** fx.comp: RGBA layer with its top-left at (round(x), round(y)); crop = [sx, sy, sw, sh] of the layer */
  comp(im: Img | Tex, x: number, y: number, alpha = 1, behind = false, guard = false, crop?: [number, number, number, number], ephemeral = false) {
    if (alpha <= 0) return;
    const t = 'c' in im ? this.S.texOf(im as Img, ephemeral) : (im as Tex);
    const [sx, sy, sw, sh] = crop ?? [0, 0, t.w, t.h];
    if (sw <= 0 || sh <= 0) return;
    const X = Math.round(x);
    const Y = Math.round(y);
    this.quad(t, [sw, 0, X, 0, sh, Y], { alpha, mode: behind ? 1 : guard ? 2 : 0, UV: [sw / t.w, 0, sx / t.w, 0, sh / t.h, sy / t.h], inner: this.innerOf(im, sx, sy, sw, sh, ephemeral) });
  }

  /** fx.place: centred on (cx, cy), scaled, rotated (degrees, counter-clockwise) */
  place(im: Img | Tex, cx: number, cy: number, scale = 1, rot = 0, alpha = 1, behind = false, guard = false, ephemeral = false) {
    if (scale <= 0.01 || alpha <= 0) return;
    const t = 'c' in im ? this.S.texOf(im as Img, ephemeral) : (im as Tex);
    const mode = behind ? 1 : guard ? 2 : 0;
    const inner = this.innerOf(im, 0, 0, t.w, t.h, ephemeral);
    if (Math.abs(rot) > 0.05) {
      const r = (rot * Math.PI) / 180;
      const w = t.w * scale;
      const h = t.h * scale;
      const c = Math.cos(r);
      const s = Math.sin(r);
      this.quad(t, [w * c, h * s, cx - (w / 2) * c - (h / 2) * s, -w * s, h * c, cy + (w / 2) * s - (h / 2) * c], { alpha, mode, inner });
      return;
    }
    let w = t.w;
    let h = t.h;
    if (Math.abs(scale - 1) > 0.005) {
      w = Math.max(1, Math.trunc(t.w * scale));
      h = Math.max(1, Math.trunc(t.h * scale));
    }
    const X = Math.round(cx - w / 2);
    const Y = Math.round(cy - h / 2);
    this.quad(t, [w, 0, X, 0, h, Y], { alpha, mode, inner });
  }

  /** the unit-quad -> engine matrix fx.place would use for a w x h layer (rotated: exact centre; else rounded) */
  placeMatrix(w0: number, h0: number, cx: number, cy: number, scale = 1, rot = 0): Mat3 {
    if (Math.abs(rot) > 0.05) {
      const r = (rot * Math.PI) / 180;
      const w = w0 * scale;
      const h = h0 * scale;
      const c = Math.cos(r);
      const s = Math.sin(r);
      return [w * c, h * s, cx - (w / 2) * c - (h / 2) * s, -w * s, h * c, cy + (w / 2) * s - (h / 2) * c];
    }
    let w = w0;
    let h = h0;
    if (Math.abs(scale - 1) > 0.005) {
      w = Math.max(1, Math.trunc(w0 * scale));
      h = Math.max(1, Math.trunc(h0 * scale));
    }
    return [w, 0, Math.round(cx - w / 2), 0, h, Math.round(cy - h / 2)];
  }

  /** c.img[y0:y1, x0:x1] = colour (0-255) blended by alpha */
  fill(x0: number, y0: number, x1: number, y1: number, rgb: readonly number[], alpha = 1) {
    x0 = Math.max(0, Math.trunc(x0));
    y0 = Math.max(0, Math.trunc(y0));
    x1 = Math.min(this.W, Math.trunc(x1));
    y1 = Math.min(this.H, Math.trunc(y1));
    if (x1 <= x0 || y1 <= y0) return;
    this.quad(null, [x1 - x0, 0, x0, 0, y1 - y0, y0], { alpha, color: [rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, 1] });
  }

  // ---------- whole-frame operations ----------
  /** affine move of the picture, the matte and the face: new = F(old); border 0 reflect, 1 replicate, 3 wrap */
  warp(Fwd: Mat3, border: 0 | 1 | 3 = 0) {
    const Inv = inv(Fwd);
    // moves fold into the base pass while they share its border (a wrapped whip after a reflected zoom cannot)
    const plain = this.baseInv.every((v, k) => v === I3[k]);
    if (!this.cur && (plain || border === this.baseBorder)) {
      this.baseInv = mul(this.baseInv, Inv);
      this.baseBorder = border;
    } else {
      const src = this.materialize();
      const gl = this.gl;
      const next = gl.target(this.rw, this.rh);
      gl.bindTarget(next);
      gl.draw(gl.p.warp, { u_src: src.tex, u_inv: Inv, u_border: border });
      this.swap(next);
    }
    this.moveMatte(Fwd);
    if (border === 3) this.matte.wrap = [Fwd[2] !== 0 ? 1 : this.matte.wrap[0], Fwd[5] !== 0 ? 1 : this.matte.wrap[1]];
    const [nx, ny] = apply(Fwd, this.fx, this.fy);
    const sc = Math.hypot(Fwd[0], Fwd[3]);
    this.fx = nx;
    this.fy = ny;
    this.fw *= sc;
  }

  /**
   * Average of the picture warped by each forward matrix (motion blur samples); the matte and face follow `M`.
   * One matrix behaves like warp() (folded into the base when nothing was drawn yet).
   */
  warpN(mats: Mat3[], M: Mat3, border: 0 | 1 | 2 = 2) {
    if (mats.length <= 1) {
      this.warp(mats[0] ?? M, border === 1 ? 1 : 0);
      return;
    }
    const gl = this.gl;
    const src = this.materialize();
    const prog = gl.fx('warpn', WARPN);
    const g = gl.gl;
    g.useProgram(prog);
    const arr = new Float32Array(9 * 9);
    mats.slice(0, 9).forEach((F, k) => {
      const [a, b, c, d, e, f] = inv(F);
      arr.set([a, d, 0, b, e, 0, c, f, 1], k * 9);
    });
    g.uniformMatrix3fv(g.getUniformLocation(prog, 'u_invs'), false, arr);
    const next = gl.target(this.rw, this.rh);
    gl.bindTarget(next);
    gl.draw(prog, { u_src: src.tex, i_n: Math.min(9, mats.length) });
    this.swap(next);
    this.moveMatte(M);
    const [nx, ny] = apply(M, this.fx, this.fy);
    this.fx = nx;
    this.fy = ny;
    this.fw *= Math.hypot(M[0], M[1]);
  }

  /** the matte follows an affine move (cv2.warpAffine of c.m: outside the source = 0) */
  moveMatte(Fwd: Mat3) {
    // every move of the whole picture moves the person's matte with it: the AI view follows the picture through here
    // (framing, camera moves, transitions, push / split layouts that put the footage in a panel)
    this.cam = mul(Fwd, this.cam);
    const Inv = inv(Fwd);
    const m = this.matte;
    m.M = mul(m.M, Inv);
    const [a, b, c, d] = m.rect;
    const p = [apply(Fwd, a, b), apply(Fwd, c, b), apply(Fwd, a, d), apply(Fwd, c, d)];
    m.rect = [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))];
  }

  /** fx.camera (2x cap) */
  camera(zoom: number, cx: number, cy: number) {
    this.zoomAt(Math.min(zoom, 2.0), cx, cy);
  }

  /** motion.zoom_at / fx.camera without the cap: zoom toward (cx, cy), crop window kept inside the frame */
  zoomAt(z: number, cx: number, cy: number) {
    if (z <= 1.002) return;
    const cw = this.W / z;
    const ch = this.H / z;
    const x0 = Math.max(0, Math.min(cx - cw / 2, this.W - cw));
    const y0 = Math.max(0, Math.min(cy - ch / 2, this.H - ch));
    this.warp([z, 0, -x0 * z, 0, z, -y0 * z]);
  }

  /** fx.face_cam */
  faceCam(zoom: number, headAt = 0.4) {
    const z = Math.min(zoom, 2.0);
    this.camera(z, this.fx, this.fy + (this.H / z) * (0.5 - headAt));
  }

  /** fx.shift: slide everything down by dy (replicate border) */
  shift(dy: number) {
    if (Math.abs(dy) < 0.5) return;
    this.warp([1, 0, 0, 0, 1, dy], 1);
  }

  /** run a full-frame program reading cur (u_src) into a new cur */
  filter(prog: WebGLProgram, u: Record<string, U>, withMatte = false) {
    const gl = this.gl;
    const src = this.materialize();
    const mu = withMatte ? this.matteU() : { u_mGain: 0 };
    const next = gl.target(this.rw, this.rh);
    gl.bindTarget(next);
    gl.draw(prog, { u_src: src.tex, u_face: [this.fx, this.fy, this.fw], u_px: [this.W / this.rw, this.H / this.rh], ...mu, ...u });
    this.swap(next);
  }

  /** a copy of cur (the caller releases it) */
  snapshot(): Target {
    const gl = this.gl;
    const src = this.materialize();
    const t = gl.target(this.rw, this.rh);
    gl.bindTarget(t);
    gl.draw(gl.p.warp, { u_src: src.tex, u_inv: I3, u_border: 1 });
    return t;
  }

  /** mix two frames: cur = mix(a, cur, k) */
  mixFrom(before: Target, k: number) {
    const gl = this.gl;
    const src = this.materialize();
    const next = gl.target(this.rw, this.rh);
    gl.bindTarget(next);
    gl.draw(gl.p.mix, { u_a: before.tex, u_b: src.tex, u_k: k });
    this.swap(next);
  }

  /**
   * A blurred copy of `src` (default cur) at `1/q` of the render size with gaussian sigma in ENGINE pixels.
   * The caller releases the target.
   */
  blurred(sigma: number, q = 4, src?: Target, rect?: [number, number, number, number]): Target {
    const gl = this.gl;
    const s = src ?? this.materialize();
    const w = Math.max(4, Math.round(this.rw / q));
    const h = Math.max(4, Math.round(this.rh / q));
    // rect (engine px x0, y0, x1, y1): only the blur there is needed - each pass runs over it plus the kernel's reach
    // (the downsample and the horizontal pass two reaches, so the vertical pass reads correct rows), the rest of the
    // target is left as it was
    const m = Math.ceil(Math.min(64, Math.ceil(((sigma * w) / this.W) * 3)) * (this.W / w)) + 2 * q;
    const area = (k: number): [Mat3, Mat3] | [] => {
      if (!rect) return [];
      const x0 = Math.max(0, Math.floor(rect[0] - k * m));
      const y0 = Math.max(0, Math.floor(rect[1] - k * m));
      const x1 = Math.min(this.W, Math.ceil(rect[2] + k * m));
      const y1 = Math.min(this.H, Math.ceil(rect[3] + k * m));
      return [[x1 - x0, 0, x0, 0, y1 - y0, y0], [(x1 - x0) / this.W, 0, x0 / this.W, 0, (y1 - y0) / this.H, y0 / this.H]];
    };
    const a = gl.target(w, h);
    gl.bindTarget(a);
    gl.draw(gl.p.warp, { u_src: s.tex, u_inv: I3, u_border: 1 }, ...area(2));
    // area-ish downsample: a second tap pass would be nicer; linear + blur hides it
    const sig = (sigma * w) / this.W;
    const b = gl.target(w, h);
    gl.bindTarget(b);
    gl.draw(gl.p.blur, { u_src: a.tex, u_dir: [1 / w, 0], u_sigma: sig }, ...area(2));
    gl.bindTarget(a);
    gl.draw(gl.p.blur, { u_src: b.tex, u_dir: [0, 1 / h], u_sigma: sig }, ...area(0));
    gl.release(b);
    return a;
  }

  /** cv2.blur along one axis by k ENGINE pixels on cur */
  motionBlur(k: number, horiz: boolean) {
    if (k < 3) return;
    const gl = this.gl;
    const src = this.materialize();
    const next = gl.target(this.rw, this.rh);
    gl.bindTarget(next);
    const kk = horiz ? (k * this.rw) / this.W : (k * this.rh) / this.H;
    gl.draw(gl.p.box, { u_src: src.tex, u_dir: horiz ? [1 / this.rw, 0] : [0, 1 / this.rh], u_k: kk });
    this.swap(next);
  }

  /** draw a full-frame texture (another frame) as the new picture */
  setPicture(src: Target | Tex) {
    const gl = this.gl;
    const next = gl.target(this.rw, this.rh);
    gl.bindTarget(next);
    gl.draw(gl.p.warp, { u_src: src.tex, u_inv: I3, u_border: 1 });
    this.swap(next);
  }

  release(t: Target | null) {
    this.gl.release(t);
  }
}

const WARPN = `
uniform sampler2D u_src;
uniform mat3 u_invs[9];
uniform int i_n;
void main() {
  vec4 acc = vec4(0.0);
  for (int k = 0; k < 9; k++) {
    if (k >= i_n) break;
    acc += texture(u_src, reflectPx((u_invs[k] * vec3(v_px, 1.0)).xy) / u_eng);
  }
  o = acc / float(i_n);
}`;

// ---------- effect registry ----------
export interface EffectImpl {
  name: string;
  /** false when these params use an option the preview does not draw */
  supports?(o: Record<string, unknown>): boolean;
  /**
   * drawn live, but not pixel-exact (random fields the engine draws with numpy, heavy retiming): the player still
   * asks the engine for the exact frame when paused on it
   */
  approx?: boolean | ((o: Record<string, unknown>) => boolean);
  draw(C: Frame, e: Fx, st: State): void;
  /**
   * called for a clip that starts soon (playing: within the next 2.5 s; paused: within 3 s of the playhead): start
   * slow work early (workers, fetches, putting its videos on their first frame)
   */
  prepare?(C: Frame, e: Fx, st: State): void;
}

export const EFFECTS = new Map<string, EffectImpl>();
export function register(...impls: EffectImpl[]) {
  for (const x of impls) EFFECTS.set(x.name, x);
}
