// The player's live program monitor: a canvas over the base <video> driven imperatively (no React render per
// frame). Paused: draws on every playback time change and when the video finished seeking. Playing: draws on
// requestVideoFrameCallback with the presented frame's media time, so graphics never drift from the picture.
//
// Mounted by components/player/Player.tsx (lazy, default export) with the editor's read-only host
// (state/editorHost.ts). It reports per-frame coverage through `onCoverage`: frames with clips it cannot draw make
// the player fetch the engine's exact still while paused; while playing it shows a small "approximate" marker.
import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import type { Preview, PreviewBackend, PreviewCoverage } from './api';
import { createPreview } from './api';
import { effectName } from './anim';
import { webgl2Supported } from './compositor';
import { EFFECTS } from './frame';
import { stageBus } from './stageBus';
import { holdThumbs, releaseThumbs } from './priority';
import type { EditorHost } from '../state/editorHost';
import { playback } from '../state/playback';
import { useEditor } from '../state/store';
import { mediaOrigin, onLocalMedia } from '../lib/mediaCache';
import { finishOpening, reportFrame } from '../state/opening';
import './preview.css';

/** what the player may want to know about the live preview (changes rarely: no per-frame renders) */
export interface PreviewStatus {
  backend: PreviewBackend | null;
  /** the current frame has clips the preview cannot draw (show the engine's still when paused) */
  needsStill: boolean;
  /** the main video is not the cut (a draft render is showing): the live preview is idle */
  idle: boolean;
}
export const usePreviewStatus = create<PreviewStatus>(() => ({ backend: null, needsStill: false, idle: false }));

/** the last frame the live preview drew and what it still waited for (scripted checks: scripts/cuts-check.mjs) */
export const lastDraw: { t: number; pending: string[]; at: number } = { t: -1, pending: [], at: 0 };

let supported: boolean | null = null;
/** WebGL2 available (the live preview can run) */
export function livePreviewSupported(): boolean {
  if (supported === null) supported = typeof document !== 'undefined' && webgl2Supported();
  return supported;
}

/**
 * The live preview of the project that was open, kept a little while after its player went away (the editor was left
 * for the home page): opening the same project again puts it back as it was - its WebGL context and compiled
 * programs, matte textures, drawn texts and effects, helper videos (B-roll, media clips), light copies - instead of
 * making all of it again. One is kept, for KEEP_MS; another project, or a lost context, gets a new one.
 */
export const KEEP_MS = 90_000;
let kept: { pv: Preview; canvas: HTMLCanvasElement; project: string; timer: ReturnType<typeof setTimeout> } | null = null;

function dropKept() {
  if (!kept) return;
  clearTimeout(kept.timer);
  kept.pv.dispose();
  kept.canvas.remove();
  kept = null;
}

/** the kept preview of `project` (taken out), else null (and whatever was kept goes) */
function takeKept(project: string | null): { pv: Preview; canvas: HTMLCanvasElement } | null {
  if (!kept || !project || kept.project !== project || kept.pv.lost) {
    dropKept();
    return null;
  }
  const k = kept;
  clearTimeout(k.timer);
  kept = null;
  k.pv.suspend(false);
  return k;
}

function keep(project: string | null, pv: Preview, canvas: HTMLCanvasElement): boolean {
  if (!project || pv.backend !== 'webgl2' || pv.lost) return false;
  dropKept();
  pv.suspend(true);
  kept = { pv, canvas, project, timer: setTimeout(dropKept, KEEP_MS) };
  return true;
}

/** Two URLs of the same file: an in-memory copy of the cut counts as the cut (lib/mediaCache), so the live preview
 *  never steps aside (and hides every layer) when the player switches to the downloaded copy. */
function sameMedia(a: string, b: string | null): boolean {
  if (!b || !a) return false;
  a = mediaOrigin(a);
  b = mediaOrigin(b);
  try {
    return new URL(a, location.href).pathname === new URL(b, location.href).pathname;
  } catch {
    return a === b;
  }
}

export interface PreviewCanvasProps {
  host: EditorHost;
  /** the player's main video at mount time (re-checked on every play state change) */
  baseVideo?: HTMLVideoElement | null;
  width?: number;
  height?: number;
  onCoverage?: (c: PreviewCoverage) => void;
}

export default function PreviewCanvas({ host, onCoverage }: PreviewCanvasProps) {
  const ref = useRef<HTMLDivElement>(null);
  const badge = useRef<HTMLSpanElement>(null);
  const stats = useRef<HTMLSpanElement>(null);
  const coverageCb = useRef(onCoverage);
  coverageCb.current = onCoverage;

  useEffect(() => {
    const hostEl = ref.current;
    if (!hostEl) return;
    // the same project opened again: its preview as it was left (kept for a while); else a fresh canvas (a canvas keeps
    // its first context forever, so a remount on a disposed one would get a lost WebGL context, and no 2D either)
    const project = host.getProject()?.id ?? null;
    const reused = takeKept(project);
    const canvas = reused?.canvas ?? document.createElement('canvas');
    canvas.className = 'layer preview-canvas';
    canvas.setAttribute('aria-label', 'Live preview');
    hostEl.appendChild(canvas);
    const pv: Preview = reused?.pv ?? createPreview(canvas);
    if (pv.backend === 'none') {
      canvas.style.display = 'none';
      finishOpening(); // no live preview here: nothing more to wait for than the plain video
    }
    usePreviewStatus.setState({ backend: pv.backend });
    host.registerPreview(pv.backend === 'webgl2' ? { canDraw: (fx) => EFFECTS.has(effectName(fx).name) } : null);
    const showStats = new URLSearchParams(location.search).has('fps');

    let cutUrl: string | null = null;
    let sourceUrl: string | null = null;
    // every store change lands here (selection, save state, jobs ...): setInputs is identity-checked and a new plan
    // or transcript schedules one redraw for the next animation frame (several edits in one frame draw once)
    const push = () => {
      const s = useEditor.getState();
      const proj = host.getProject();
      cutUrl = proj?.cutUrl ?? null;
      sourceUrl = proj?.sourceUrl ?? null;
      const plan = host.getPlan();
      const words = host.getWords();
      pv.setInputs({
        projectId: proj?.id ?? null,
        plan,
        catalog: s.catalog,
        words,
        fps: proj?.fps ?? s.fps,
        duration: proj?.duration ?? s.duration,
        cutUrl,
        timeline: s.project?.timeline ?? null,
        wordsPath: s.project?.paths?.words_out ?? null,
        lang: ((s.project?.analysis as { language?: string } | null | undefined)?.language ?? null) || null,
      });
    };

    // the player's main video is the base lane when it shows the cut (shared decoder, carries the audio);
    // when it shows a draft render instead, the live preview steps aside
    let base: HTMLVideoElement | null = null;
    let baseMap: typeof playback.map = null;
    let idle = false;
    const onSeeked = () => {
      if (!playback.playing && !idle) pv.drawFrame(playback.time);
    };
    const pickBase = () => {
      const v = playback.video;
      const src = v ? v.currentSrc || v.getAttribute('src') || '' : '';
      // the cut, or the source played through edited Video pieces while the cut is rebuilt (playback.map)
      const mapped = !!v && !!playback.map && sameMedia(src, sourceUrl);
      const isCut = (!!v && sameMedia(src, cutUrl)) || mapped;
      const nowIdle = !!v && !!src && !isCut;
      if (nowIdle !== idle) {
        idle = nowIdle;
        canvas.style.visibility = idle ? 'hidden' : '';
        usePreviewStatus.setState({ idle });
      }
      const next = isCut ? v : null;
      const map = mapped ? playback.map : null;
      if (map !== baseMap) {
        baseMap = map;
        pv.setInputs({ baseMap: map });
      }
      if (next === base) return;
      base?.removeEventListener('seeked', onSeeked);
      base?.removeEventListener('loadeddata', onSeeked);
      base = next;
      base?.addEventListener('seeked', onSeeked);
      base?.addEventListener('loadeddata', onSeeked);
      pv.setInputs({ baseVideo: base });
    };
    push();
    pickBase();
    const unsubStore = useEditor.subscribe(() => {
      push();
      pickBase();
    });
    // the light copy finished downloading: the player plays it from memory now (same cut, another URL)
    const offLocal = onLocalMedia(() => {
      push();
      pickBase();
      if (!playback.playing && !idle) pv.drawFrame(playback.time);
    });

    // playing: one draw per presented video frame
    let vfc = 0;
    let vfcVideo: HTMLVideoElement | null = null;
    const hasVfc = typeof HTMLVideoElement !== 'undefined' && 'requestVideoFrameCallback' in HTMLVideoElement.prototype;
    const onVideoFrame = (_now: number, md: VideoFrameCallbackMetadata) => {
      if (!playback.playing || !vfcVideo) return;
      // the source through edited pieces: its media time is a source time, the clock knows the edit time
      if (!idle && !playback.gap) pv.drawFrame(baseMap ? baseMap.toEdit(md.mediaTime, baseMap.pieceAt(playback.time)) : md.mediaTime);
      vfc = vfcVideo.requestVideoFrameCallback(onVideoFrame);
    };
    const startVfc = () => {
      if (!hasVfc || !base || vfcVideo) return;
      vfcVideo = base;
      vfc = base.requestVideoFrameCallback(onVideoFrame);
    };
    const stopVfc = () => {
      if (vfcVideo) vfcVideo.cancelVideoFrameCallback(vfc);
      vfcVideo = null;
    };

    let needsStill = false;
    const showBadge = () => {
      if (badge.current) badge.current.hidden = !(playback.playing && needsStill && !idle);
    };
    const offTime = host.onTime((t) => {
      // playing: the video frames draw (a gap of the edited footage has none: the clock draws there)
      if (idle || (playback.playing && vfcVideo && !playback.gap)) return;
      pv.drawFrame(t);
    });
    const offState = playback.onState((s) => {
      pickBase();
      pv.setInputs({ playing: s.playing, rate: s.rate });
      if (s.playing && s.rate > 0) startVfc();
      else {
        stopVfc();
        if (!idle) pv.drawFrame(playback.time);
      }
      showBadge();
    });

    const offCov = pv.on('coverage', (c) => {
      const next = c.fallback.length > 0;
      if (next !== needsStill) {
        needsStill = next;
        usePreviewStatus.setState({ needsStill });
      }
      coverageCb.current?.(c);
      showBadge();
    });
    // stay transparent until a real frame was drawn (no blank / placeholder paint before the first texture, and
    // nothing at all when WebGL2 is unavailable: the video underneath shows); a kept preview shows its last frame
    if (!reused) canvas.style.opacity = '0';
    // the program monitor first: the library's live thumbnails wait while its frame is incomplete (priority.ts)
    holdThumbs(1500);
    const offStats = pv.on('stats', (s) => {
      if (s.t !== undefined) {
        Object.assign(lastDraw, { t: s.t, pending: s.pending ?? [], at: performance.now() });
        reportFrame(s.pending ?? []);
      }
      if (s.pending?.length) holdThumbs(400);
      else releaseThumbs();
      if (canvas.style.opacity === '0' && pv.backend === 'webgl2') canvas.style.opacity = '';
      if (showStats && stats.current) stats.current.textContent = `${s.fps} fps  ${s.ms.toFixed(1)} ms  ${s.w}x${s.h}  ${s.layers} layers`;
    });

    // the stage editor: boxes of what was drawn, and the gesture being dragged
    const offDrawn = pv.on('drawn', (d) => stageBus.publish(d));
    const offStage = stageBus.connect((d) => pv.setInputs({ stageDraft: d }));

    const ro = new ResizeObserver(([e]) => {
      pv.resize(e.contentRect.width, e.contentRect.height, Math.min(2, window.devicePixelRatio || 1));
      if (!playback.playing && !idle) pv.drawFrame(playback.time);
    });
    ro.observe(canvas);
    (window as unknown as { __preview?: Preview }).__preview = pv;

    return () => {
      offLocal();
      ro.disconnect();
      stopVfc();
      offTime();
      offState();
      offCov();
      offStats();
      offDrawn();
      offStage();
      unsubStore();
      base?.removeEventListener('seeked', onSeeked);
      base?.removeEventListener('loadeddata', onSeeked);
      host.registerPreview(null);
      canvas.remove();
      // kept for the same project opening again soon (its last frame stays on the canvas)
      if (!keep(project, pv, canvas)) pv.dispose();
      usePreviewStatus.setState({ backend: null, needsStill: false, idle: false });
    };
  }, [host]);

  return (
    <>
      <div ref={ref} className="layer preview-host" />
      <span ref={badge} className="preview-approx" hidden title="Some effects here are drawn by the engine only: pause to see the exact frame">
        approximate
      </span>
      <span ref={stats} className="preview-stats" />
    </>
  );
}
