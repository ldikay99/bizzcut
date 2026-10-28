import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { editorHost } from '../../state/editorHost';

// The live preview compositor (web/src/preview, another engineer) takes over the drawing surface once its
// PreviewCanvas exists; until then the built-in overlay shows clip hints. Found at build time, never required.
const previewModules = import.meta.glob('../../preview/PreviewCanvas.tsx');
const loadPreview = previewModules['../../preview/PreviewCanvas.tsx'];
const PreviewCanvas = loadPreview ? lazy(loadPreview as () => Promise<{ default: ComponentType<Record<string, unknown>> }>) : null;
import { capturePointer } from '../../lib/pointer';
import { EmptyMedia } from '../../brand/Illustrations';
import {
  Columns2, Image as ImageIcon, Layers, Loader2, Maximize, Minimize, SplitSquareHorizontal,
} from 'lucide-react';
import { api } from '../../api';
import { frameAt, seekTimeForFrame } from '../../model/time';
import { playback } from '../../state/playback';
import { useEditor, usePlan } from '../../state/store';
import { Select } from '../fields/Select';
import { Overlay } from './Overlay';
import { FULLSCREEN_EVENT, usePlayerUi } from './playerUi';
import { ScrubBar } from './ScrubBar';
import { Transport } from './Transport';
import { useMediaUrl } from './useMediaUrl';
import { VolumeControl } from './VolumeControl';

function useFit(ar: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const W = e.contentRect.width;
      const H = e.contentRect.height;
      let w = W;
      let h = W / ar;
      if (h > H) {
        h = H;
        w = H * ar;
      }
      setSize({ w: Math.max(0, Math.floor(w)), h: Math.max(0, Math.floor(h)) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [ar]);
  return { ref, size };
}

/**
 * Exact frames from the engine, only when they are needed: (a) paused on a frame where the live preview reports
 * clips it cannot draw (`autoNeeded`, only if the user allows it), or (b) explicitly requested ("Render exact
 * frame", `request` changes). Otherwise the player never calls the server.
 */
function useStill(autoNeeded: boolean, request: number) {
  const id = useEditor((s) => s.projectId);
  const plan = usePlan();
  const fps = useEditor((s) => s.fps);
  const [still, setStill] = useState<{ url: string; frame: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [frame, setFrame] = useState(-1);
  const [playing, setPlaying] = useState(false);
  useEffect(
    () =>
      playback.onState((s) => {
        setPlaying(s.playing);
        if (!s.playing) setFrame(frameAt(playback.time, fps));
      }),
    [fps],
  );
  // only track the frame while paused: playing must not re-render the player every frame
  useEffect(() => {
    let last = -1;
    return playback.onTime((t) => {
      if (playback.playing) return;
      const f = frameAt(t, fps);
      if (f !== last) {
        last = f;
        setFrame(f);
      }
    });
  }, [fps]);
  const lastRequest = useRef(request);
  useEffect(() => {
    setStill((cur) => (cur === null ? cur : null));
    const asked = request !== lastRequest.current;
    lastRequest.current = request;
    if (!(asked || autoNeeded) || playing || !id || frame < 0) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setLoading(true);
      try {
        const r = await api().still(id, frame / fps);
        if (!cancelled && r?.url) {
          const img = new Image();
          img.src = r.url;
          // only an image that decoded replaces the live picture: a failed still must never show as a broken image
          const ok = await img.decode().then(
            () => img.naturalWidth > 0,
            () => false,
          );
          if (!cancelled && ok) setStill({ url: r.url, frame });
        }
      } catch {
        /* the live overlay stays */
      } finally {
        if (!cancelled) setLoading(false);
      }
    }, asked ? 0 : 450);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setLoading(false);
    };
  }, [autoNeeded, request, playing, id, frame, fps, plan]);
  return { still: still && still.frame === frame && !playing ? still : null, loading };
}

/** Keep a second <video> (the original cut) on the playback clock: same time, play/pause together. */
function useFollower(ref: React.RefObject<HTMLVideoElement | null>, active: boolean, fps: number) {
  useEffect(() => {
    const o = ref.current;
    if (!active || !o) return;
    const sync = () => {
      const t = playback.time;
      const { playing, rate } = playback.st;
      if (playing && rate > 0) {
        if (o.paused) o.play().catch(() => {});
        // large drift: jump; small drift: nudge the rate for a few frames (seeking would stutter)
        const d = o.currentTime - t;
        if (Math.abs(d) > 0.25) o.currentTime = t;
        const want = Math.abs(d) > 0.015 ? rate * (d > 0 ? 0.92 : 1.08) : rate;
        if (o.playbackRate !== want) o.playbackRate = want;
      } else {
        if (!o.paused) o.pause();
        const target = seekTimeForFrame(frameAt(t, fps), fps);
        if (Math.abs(o.currentTime - target) > 0.5 / fps) o.currentTime = target;
      }
    };
    const a = playback.onTime(sync);
    const b = playback.onState(sync);
    const settle = () => {
      if (!playback.playing) sync();
    };
    o.addEventListener('loadedmetadata', sync);
    o.addEventListener('seeked', settle);
    return () => {
      a();
      b();
      o.removeEventListener('loadedmetadata', sync);
      o.removeEventListener('seeked', settle);
      o.pause();
    };
  }, [ref, active, fps]);
}

function SplitDivider({ width }: { width: number }) {
  const split = usePlayerUi((s) => s.split);
  const set = usePlayerUi((s) => s.set);
  const drag = useRef<{ x: number; v: number } | null>(null);
  return (
    <>
      <div
        className="split-divider"
        style={{ left: `${split * 100}%` }}
        role="separator"
        aria-label="Original / edited divider"
        aria-valuenow={Math.round(split * 100)}
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          e.stopPropagation();
          set({ split: Math.max(0, Math.min(1, split + (e.key === 'ArrowLeft' ? -0.05 : 0.05))) });
        }}
        onPointerDown={(e) => {
          e.stopPropagation();
          capturePointer(e.currentTarget as HTMLElement, e.pointerId);
          drag.current = { x: e.clientX, v: split };
        }}
        onPointerMove={(e) => {
          if (!drag.current || width <= 0) return;
          set({ split: Math.max(0, Math.min(1, drag.current.v + (e.clientX - drag.current.x) / width)) });
        }}
        onPointerUp={() => (drag.current = null)}
      >
        <span className="split-knob" aria-hidden>
          <Columns2 size={12} />
        </span>
      </div>
      <span className="split-label left">Original</span>
      <span className="split-label right">Edited</span>
    </>
  );
}

export function Player() {
  const { url, isPreview, previewUrl, cutUrl } = useMediaUrl();
  const showStill = useEditor((s) => s.showStill);
  const previewSource = useEditor((s) => s.previewSource);
  const plan = usePlan();
  const previewPlan = useEditor((s) => s.previewPlan);
  const duration = useEditor((s) => s.duration);
  const fps = useEditor((s) => s.fps);
  const mode = usePlayerUi((s) => s.mode);
  const hold = usePlayerUi((s) => s.hold);
  const split = usePlayerUi((s) => s.split);
  const setUi = usePlayerUi((s) => s.set);
  const section = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const origRef = useRef<HTMLVideoElement>(null);
  const [ar, setAr] = useState(9 / 16);
  const [error, setError] = useState<string | null>(null);
  // with the live preview the picture is the edit itself: the labelled boxes become an opt-in guide layer
  const [overlayOn, setOverlayOn] = useState(!PreviewCanvas);
  const [fullscreen, setFullscreen] = useState(false);
  const { ref, size } = useFit(ar);
  const stillRequest = useEditor((s) => s.stillRequest);
  const [coverageFallback, setCoverageFallback] = useState(false);
  const { still, loading } = useStill(showStill && coverageFallback, stillRequest);

  const showOriginal = hold || mode === 'original';
  const splitOn = mode === 'split' && !hold;
  // a separate original video is only needed when the edit is a rendered preview
  const needOriginalVideo = isPreview && !!cutUrl && (showOriginal || splitOn);

  useEffect(() => setError(null), [url]);
  // the main video moves between layers (base / edited) and remounts: attach whatever element is mounted
  const attachMain = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el) {
      const { volume: vol, muted: m } = usePlayerUi.getState();
      el.volume = vol;
      el.muted = m;
      playback.attach(el);
    }
    else if (playback.video === null || !playback.video.isConnected) playback.attach(null);
  }, []);
  useEffect(() => () => playback.attach(null), []);

  // volume applies to the audible (main) video; the compare original is always muted
  const volume = usePlayerUi((s) => s.volume);
  const muted = usePlayerUi((s) => s.muted);
  const applyVolume = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    v.volume = volume;
    v.muted = muted;
  }, [volume, muted]);
  useEffect(applyVolume, [applyVolume, url, isPreview]);

  useFollower(origRef, needOriginalVideo, fps);

  // fullscreen: button, F key (window event) and Esc (native)
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === section.current);
    const onToggle = () => {
      if (document.fullscreenElement) void document.exitFullscreen();
      else void section.current?.requestFullscreen?.().catch(() => {});
    };
    document.addEventListener('fullscreenchange', onChange);
    window.addEventListener(FULLSCREEN_EVENT, onToggle);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      window.removeEventListener(FULLSCREEN_EVENT, onToggle);
    };
  }, []);

  const stale = isPreview && previewPlan !== null && previewPlan !== plan;
  const editedStyle: React.CSSProperties = showOriginal
    ? { visibility: 'hidden' }
    : splitOn
      ? { clipPath: `inset(0 0 0 ${split * 100}%)` }
      : {};

  const mainVideo = url ? (
    <video
      key={url}
      ref={attachMain}
      className="layer"
      src={url}
      preload="auto"
      playsInline
      crossOrigin="anonymous"
      onLoadedMetadata={(e) => {
        const v = e.currentTarget;
        if (v.videoWidth && v.videoHeight) setAr(v.videoWidth / v.videoHeight);
        if (Number.isFinite(v.duration) && v.duration > duration + 0.05) useEditor.setState({ duration: v.duration });
        playback.videoReady();
      }}
      onError={() => setError('Could not load the video')}
    />
  ) : null;

  return (
    <section ref={section} className={`player panel ${fullscreen ? 'is-fullscreen' : ''}`}>
      <div className="stage-wrap" ref={ref}>
        <div className="stage" style={{ width: size.w, height: size.h }}>
          {/* base layer: the original cut */}
          {!isPreview && mainVideo}
          {needOriginalVideo && <video ref={origRef} className="layer" src={cutUrl!} preload="auto" playsInline muted crossOrigin="anonymous" />}
          {!url && (
            <div className="no-media">
              <EmptyMedia />
              <div>No video for this project yet</div>
              <div className="muted small">The timeline still plays on a clock.</div>
            </div>
          )}
          {/* edited layer: rendered preview and/or exact still + live overlay; clipped in split mode */}
          <div className="edited-layer" style={editedStyle}>
            {isPreview && mainVideo}
            {/* live preview: stays mounted under an exact still (re-creating its GL context per still is slow) */}
            {PreviewCanvas && (
              <Suspense fallback={null}>
                <PreviewCanvas
                  host={editorHost}
                  baseVideo={videoRef.current}
                  width={size.w}
                  height={size.h}
                  onCoverage={(c: { fallback: string[] }) => setCoverageFallback(c.fallback.length > 0)}
                />
              </Suspense>
            )}
            {still && <img className="layer still" src={still.url} alt="" draggable={false} onError={(e) => (e.currentTarget.style.display = 'none')} />}
            {overlayOn && !still && <Overlay width={size.w} height={size.h} />}
          </div>
          {splitOn && <SplitDivider width={size.w} />}
          {error && <div className="player-error">{error}</div>}
          <div className={`stage-badges ${splitOn ? 'below' : ''}`}>
            {showOriginal && <span className="badge badge-ok">original</span>}
            {isPreview && !showOriginal && <span className={`badge ${stale ? 'badge-warn' : ''}`}>{stale ? 'preview (outdated)' : 'preview'}</span>}
            {still && !showOriginal && <span className="badge badge-ok">exact frame</span>}
            {loading && (
              <span className="badge">
                <Loader2 size={11} className="spin" /> frame
              </span>
            )}
          </div>
        </div>
      </div>
      <ScrubBar />
      <Transport>
        <button className={`icon-btn opt-overlay ${overlayOn ? 'on' : ''}`} onClick={() => setOverlayOn(!overlayOn)} title="Clip overlay (labels, safe areas)">
          <Layers size={15} />
        </button>
        <button
          className={`icon-btn opt-still ${showStill ? 'on' : ''}`}
          onClick={() => useEditor.setState({ showStill: !showStill })}
          title={
            PreviewCanvas
              ? 'Exact frames: when paused on an effect the live preview cannot draw, show the engine frame'
              : 'Exact frames: use Export > Render exact frame to check pixels (the live preview is not installed)'
          }
        >
          <ImageIcon size={15} />
        </button>
        <button
          className={`icon-btn ab-btn ${mode === 'original' ? 'on' : ''}`}
          onClick={() => setUi({ mode: mode === 'original' ? 'edited' : 'original' })}
          title="Before / after: show the original (hold \\ to peek)"
          aria-pressed={mode === 'original'}
        >
          <span className="ab-text">
            {mode === 'original' ? <b>A</b> : 'A'}/{mode === 'original' ? 'B' : <b>B</b>}
          </span>
        </button>
        <button
          className={`icon-btn ${mode === 'split' ? 'on' : ''}`}
          onClick={() => setUi({ mode: mode === 'split' ? 'edited' : 'split' })}
          title="Split compare: original | edited with a draggable divider"
          aria-pressed={mode === 'split'}
        >
          <SplitSquareHorizontal size={15} />
        </button>
        {previewUrl && (
          <span className="opt-source">
            <Select
              small
              value={previewSource === 'preview' ? 'preview' : 'cut'}
              options={[
                { value: 'cut', label: 'Live edit' },
                { value: 'preview', label: 'Last draft render' },
              ]}
              onChange={(v) => useEditor.setState({ previewSource: v as 'cut' | 'preview' })}
              title="What the player shows: the live edit, or the last draft render you made"
            />
          </span>
        )}
        <VolumeControl />
        <button
          className="icon-btn"
          onClick={() => window.dispatchEvent(new Event(FULLSCREEN_EVENT))}
          title={fullscreen ? 'Exit fullscreen (F / Esc)' : 'Fullscreen (F)'}
        >
          {fullscreen ? <Minimize size={15} /> : <Maximize size={15} />}
        </button>
      </Transport>
    </section>
  );
}
