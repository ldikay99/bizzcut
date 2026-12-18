// Live preview compositor - public interface (the only file other parts of the editor should import from here,
// besides PreviewCanvas.tsx for the player).
//
// What it is: a WebGL2 program monitor that draws the edit at the playhead in real time - the cut video, the plan
// grade (per-shot LUTs), the grade lane, camera moves, overlays / text / captions in render order, transitions on
// cut points, and the generic clip keys (opacity, fade_in, fade_out, keyframes). It mirrors the engine
// (studio/render.py + effect modules): same layout maths in engine pixels (W x H = the render size, short side 1080),
// same fonts (static instances served by /api/preview/fonts), same timing and easing.
// Effects that are not ported report canDraw(clip) === false; the player then shows the server's exact still while
// paused and an "approximate" marker while playing.
//
// Driving it: the player owns the clock (state/playback). The compositor is imperative - drawFrame(t) never
// touches React; PreviewCanvas wires it to playback.onTime / requestVideoFrameCallback.
import type { FramingProblem } from '../model/pushFrame';
import type { Clip, CutTimeline, EffectSpec, Plan, Word } from '../api/types';

export interface PreviewInputs {
  /** project id (asset routes: /api/projects/:id/preview/...) */
  projectId: string | null;
  plan: Plan;
  catalog: Map<string, EffectSpec>;
  /** edit-time transcript (captions) */
  words: Word[];
  fps: number;
  duration: number;
  /** URL of the cut (base lane), e.g. /media/<id>/cut.mp4 */
  cutUrl: string | null;
  /**
   * The <video> already playing the cut (it carries the audio and its decoder is shared). When null the compositor
   * creates and drives its own muted element.
   */
  baseVideo: HTMLVideoElement | null;
  /**
   * Set when baseVideo is the SOURCE played through edited Video pieces (cut.mp4 is being rebuilt): edit time ->
   * source time for the picture, and source time -> time in the current cut for the cut's face track, shots,
   * matte and cut frames. null: baseVideo is the cut.
   */
  baseMap?: PreviewMediaMap | null;
  timeline?: CutTimeline | null;
  /** true while the transport plays (aux clip videos play along instead of seeking) */
  playing: boolean;
  /** playback rate (aux videos follow it) */
  rate?: number;
  /** the transcript's language (analysis.language): picks the Han fallback font like the engine (plan.lang wins) */
  lang?: string | null;
  /** absolute path of words_out.json: a captions clip whose `words` param points elsewhere is fetched */
  wordsPath?: string | null;
  /**
   * A gesture on the player's stage (components/player/stage): the clip being dragged draws through an extra
   * transform (engine px) and/or with patched params, and the base video with a live framing, until the gesture is
   * committed to the plan. Drawing only: the plan is not touched.
   */
  stageDraft?: StageDraft | null;
}

/** plan.framing: the base video scaled by zoom about the frame centre, then moved by (x, y) fractions of the frame */
export interface Framing {
  zoom: number;
  x: number;
  y: number;
}

export interface StageDraft {
  id?: string | null;
  /** extra transform of the clip's graphics, engine px -> engine px ([a, b, c, d, e, f]) */
  M?: [number, number, number, number, number, number] | null;
  /** params drawn instead of the clip's own (effects whose drag preview needs a re-layout) */
  patch?: Record<string, unknown> | null;
  /** framing drawn instead of plan.framing */
  framing?: Framing | null;
}

/** what the frame just drawn shows, for the stage: engine size, the face, and each clip's drawn box (engine px) */
export interface PreviewDrawn {
  t: number;
  frame: number;
  W: number;
  H: number;
  /** face centre x, y and width in engine px on this frame (after the framing), as the effects saw it */
  face: [number, number, number];
  boxes: Map<string, { x0: number; y0: number; x1: number; y1: number; main: number[] }>;
  /** the framing the base video was drawn with */
  framing: Framing | null;
  /** footage px (the cut, engine px) -> picture px on this frame: the framing, then every camera move and transition
   *  that moved the whole picture. The AI view maps body points through it so they stay on the person */
  picture?: [number, number, number, number, number, number];
  /** what the base picture shows: the cut at time t, or the project's source at time t (played through the edited
   *  pieces while the cut does not match the open version) - the AI view reads the body of THAT video at THAT time */
  base?: { kind: 'cut' | 'source'; t: number };
  /** a clip covers the whole frame: the footage (and its person) is not seen on this frame */
  covered?: boolean;
  /** other videos on the frame (media clips): file (plan path), file time, source px -> engine px, the shape it is cut to */
  shown?: { id: string; src: string; t: number; M: [number, number, number, number, number, number]; clip: [number, number, number, number]; w: number; h: number }[];
  /** push / split layouts on this frame (model/pushFrame.ts): per clip id, the area the footage went into, its settled
   *  transform (engine px) and what is wrong with the face, if anything */
  push?: Map<string, PushDrawn>;
}

export interface PushDrawn {
  area: [number, number, number, number];
  xf: [number, number, number];
  problem: FramingProblem | null;
  /** split-screen: the reference pane (engine px), dragged to move / zoom the reference (ref_x / ref_y / ref_zoom) */
  ref?: [number, number, number, number];
}

export interface PreviewMediaMap {
  /** edit-time length of the edited pieces */
  duration: number;
  /** source time shown at edit time t */
  toMedia(t: number): number;
  /** edit time t is in a gap of the footage: the base picture is black there */
  gapAt?(t: number): boolean;
  /** time in the current cut.mp4 showing source time src (nearest when it lacks it) */
  srcToCut(src: number): number;
}

export interface PreviewCoverage {
  /** edit time and frame the coverage is for */
  t: number;
  frame: number;
  /** active clips drawn live */
  live: string[];
  /** active clips the compositor cannot draw (not ported, missing media, no WebGL2): use the server still */
  fallback: string[];
}

export interface PreviewStats {
  /** edit time of the frame just drawn */
  t?: number;
  /** what that frame still waited for (media frames, matte, fonts...): [] = final */
  pending?: string[];
  /** frames drawn per second over the last second (playback) */
  fps: number;
  /** CPU time of the last drawFrame (ms) */
  ms: number;
  /** active clips in the last frame */
  layers: number;
  /** drawing buffer size */
  w: number;
  h: number;
  /** frames where the base video was not at the requested frame yet */
  stale: number;
}

export interface PreviewEvents {
  coverage: PreviewCoverage;
  stats: PreviewStats;
  /** assets (meta: face track + grade, fonts) became available or changed: the current frame was redrawn */
  ready: { meta: boolean; fonts: boolean; matte: boolean };
  /** a frame was drawn (WebGL2): boxes for the stage */
  drawn: PreviewDrawn;
  error: { message: string };
}

export type PreviewBackend = 'webgl2' | 'canvas2d' | 'none';

export interface Preview {
  readonly backend: PreviewBackend;
  /** update any subset of the inputs; cheap when nothing relevant changed (identity checks) */
  setInputs(p: Partial<PreviewInputs>): void;
  /**
   * true when this clip is drawn live and faithfully (ported effect, supported options). Effects drawn from random
   * fields or heavy retiming (film-burn, rgb-split, speed-ramp, glitch text) are drawn live but return false here,
   * so the player still shows the engine's exact frame when paused on them.
   */
  canDraw(clip: Clip): boolean;
  /** draw the edit at edit time t (seconds; quantised to the frame grid like the engine: frame = floor(t*fps)) */
  drawFrame(t: number): void;
  /** CSS size of the panel and devicePixelRatio; the drawing buffer is capped at the render size (1080 wide) */
  resize(cssW: number, cssH: number, dpr: number): void;
  /** quality: 1 = full drawing-buffer resolution; lower values render smaller (automatic while playing if slow) */
  setQuality(q: number): void;
  on<K extends keyof PreviewEvents>(k: K, fn: (e: PreviewEvents[K]) => void): () => void;
  /**
   * Render frame t at full engine size (W x H) into a new canvas once every asset it needs is loaded (videos seeked,
   * matte, fonts). Used by the parity test; slow-ish (waits for media).
   */
  capture(t: number, opts?: { only?: (c: Clip) => boolean; timeoutMs?: number }): Promise<HTMLCanvasElement>;
  /** engine render size (W x H) once known */
  readonly size: { W: number; H: number } | null;
  /**
   * Set aside (true) while no player shows it - the editor was left, the same project may open again - and back (false).
   * Set aside it draws nothing and lets go of what is quick to make again (grabbed frames, the oldest drawings); its
   * context, programs, matte, drawings, helper videos and media stay.
   */
  suspend(on: boolean): void;
  /** its drawing context is gone (a lost WebGL context): it cannot be used again */
  readonly lost: boolean;
  dispose(): void;
}

// ---------------------------------------------------------------------------------------------------------------
// Timing maths shared with the engine (studio/render.py + vendor/fx.py + studio/motion.py), implemented in anim.ts.
//
// Clip generic keys (contract "Clip animation, opacity, fades"), per frame at clip-local time lt = t - start:
//   value(k)   = keyframes[k] ? key_value(keyframes[k], lt) : params[k]
//   key_value  keys sorted by t; lt <= first key -> first value; lt >= last key -> last value; inside a segment
//              [t0,v0,ease0] -> [t1,v1]: v0 + (v1 - v0) * EASE[ease0]((lt - t0) / (t1 - t0)); non-numeric values hold v0.
//   EASE       linear x | in x^2 | out 1-(1-x)^2 | inout x^2(3-2x) | hold 0
//   opacity    (keyframes.opacity ? key_value(...) : opacity ?? 1) * min(1, lt/fade_in) * min(1, (d-lt)/fade_out),
//              clamped 0..1; <= 0.001 the clip is skipped; < 0.999 the effect's result is mixed over the frame
//              before it: out = before + (after - before) * opacity.
// Effect easings (vendor/fx.py): ease_out = 1-(1-x)^3, ease_inout = 3x^2-2x^3, ease_back = overshoot s=1.7,
// ease_bounce (motion.py), all on clamp(x, 0, 1).
// Render order (render.py load_plan): enabled clips, minus muted/hidden lanes (and lanes not soloed when any lane
// is soloed), stable-sorted by lane: camera 0, grade 1, every other lane 5, transitions 9. A clip is active on frame
// i when start <= i/fps < end.
// ---------------------------------------------------------------------------------------------------------------

export { createPreview } from './compositor';
