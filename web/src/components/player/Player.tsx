import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentType } from 'react';
import { editorHost } from '../../state/editorHost';

// The live preview compositor (web/src/preview, another engineer) takes over the drawing surface once its
// PreviewCanvas exists; until then the built-in overlay shows clip hints. Found at build time, never required.
const previewModules = import.meta.glob('../../preview/PreviewCanvas.tsx');
const loadPreview = previewModules['../../preview/PreviewCanvas.tsx'];
const PreviewCanvas = loadPreview ? lazy(loadPreview as () => Promise<{ default: ComponentType<Record<string, unknown>> }>) : null;
// fetch the compositor's code while the project loads, not after the player first renders
if (loadPreview) void loadPreview().catch(() => undefined);
import { capturePointer } from '../../lib/pointer';
import { EmptyMedia } from '../../brand/Illustrations';
import {
  Columns2, Image as ImageIcon, Layers, Loader2, Maximize, Minimize, PersonStanding, SplitSquareHorizontal,
} from 'lucide-react';
import { BodyView } from './BodyView';
import { finishOpening } from '../../state/opening';
import { api } from '../../api';
import { frameAt, seekTimeForFrame } from '../../model/time';
import { buildEdlMap } from '../../model/edlMap';
import { isActive, jobFraction } from '../../lib/jobs';
import { playback } from '../../state/playback';
import { selectDoc, selectPlan, useEditor } from '../../state/store';
import { prefetchMeta } from '../../preview/media';
import { Select } from '../fields/Select';
import { Overlay } from './Overlay';
import { StageEdit } from './StageEdit';
import { FULLSCREEN_EVENT, usePlayerUi } from './playerUi';
import { ScrubBar } from './ScrubBar';
import { Transport } from './Transport';
import { useMediaUrl } from './useMediaUrl';
import { KeptVideo } from './KeptVideo';
import { VolumeControl } from './VolumeControl';
import { setVoiceMode, soundtrack, startSoundtrack } from '../../preview/audio/controller';
import { SoundtrackBadge } from '../../preview/audio/SoundtrackBadge';
import { DND_ASSET } from '../../lib/uploads';
import { dropAsset } from '../left/mediaActions';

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
  const fps = useEditor((s) => s.fps);
  const [still, setStill] = useState<{ url: string; frame: number } | null>(null);
  // the plan only matters while an exact still is shown or wanted (an edit makes it stale): otherwise edits do not
  // re-render the player at all
  const [planRev, setPlanRev] = useState(0);
  const wantPlan = useRef(false);
  wantPlan.current = autoNeeded || still !== null;
  useEffect(
    () =>
      useEditor.subscribe((s, prev) => {
        if (wantPlan.current && selectPlan(s) !== selectPlan(prev)) setPlanRev((n) => n + 1);
      }),
    [],
  );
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
    }, asked ? 0 : 700);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      setLoading(false);
    };
  }, [autoNeeded, request, playing, id, frame, fps, planRev]);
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
  const { url, isPreview, previewUrl, cutUrl, liveSource, updatingCut, sourceUrl, cutStale } = useMediaUrl();
  const showStill = useEditor((s) => s.showStill);
  const previewSource = useEditor((s) => s.previewSource);
  // a draft render is outdated once the plan moved on (a boolean: edits do not re-render the player)
  const planMoved = useEditor((s) => s.previewPlan !== null && s.previewPlan !== selectPlan(s));
  const duration = useEditor((s) => s.duration);
  const fps = useEditor((s) => s.fps);
  const mode = usePlayerUi((s) => s.mode);
  const hold = usePlayerUi((s) => s.hold);
  const split = usePlayerUi((s) => s.split);
  const eyes = usePlayerUi((s) => s.eyes);
  const setUi = usePlayerUi((s) => s.set);
  const section = useRef<HTMLElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const origRef = useRef<HTMLVideoElement>(null);
  const [ar, setAr] = useState(9 / 16);
  const [error, setError] = useState<string | null>(null);
  // with the live preview the picture is the edit itself: the labelled boxes become an opt-in guide layer
  const [overlayOn, setOverlayOn] = useState(!PreviewCanvas);
  // opening a project (state/opening.ts): without a live preview, or before the project has any video, nothing more
  // will be drawn to wait for
  const hasMedia = !!url;
  useEffect(() => {
    if (!PreviewCanvas || !hasMedia) finishOpening();
  }, [hasMedia]);
  const [fullscreen, setFullscreen] = useState(false);
  const { ref, size } = useFit(ar);
  const stillRequest = useEditor((s) => s.stillRequest);
  const [fallbackIds, setFallbackIds] = useState<string[]>([]);
  const coverageFallback = fallbackIds.length > 0;
  // the engine's still renders the saved cut: not while the pieces changed and the cut is being rebuilt
  const { still, loading } = useStill(showStill && coverageFallback && !cutStale, stillRequest);
  const onCoverage = useCallback(
    (c: { fallback: string[] }) => setFallbackIds((cur) => (cur.length === c.fallback.length && cur.every((x, i) => x === c.fallback[i]) ? cur : c.fallback)),
    [],
  );
  const fallbackNames = useEditor((s) => {
    if (!fallbackIds.length) return '';
    const fx = selectPlan(s).effects ?? [];
    return [...new Set(fallbackIds.map((id) => fx.find((e) => e.id === id)?.fx).filter(Boolean))].join(', ');
  });

  const showOriginal = hold || mode === 'original';
  const splitOn = mode === 'split' && !hold;
  // a separate original video is only needed when the edit is a rendered preview
  const needOriginalVideo = isPreview && !!cutUrl && (showOriginal || splitOn);

  useEffect(() => setError(null), [url]);
  // the live preview's face track / grade / matte list: requested as soon as the project is known
  const projectId = useEditor((s) => s.projectId);
  const look = useEditor((s) => String(selectPlan(s).grade ?? 'none'));
  useEffect(() => {
    if (PreviewCanvas && projectId && cutUrl) prefetchMeta((import.meta.env.VITE_API_BASE as string | undefined) ?? '', projectId, look);
  }, [projectId, cutUrl, look]);
  // the last draft render is a snapshot: as soon as the plan is edited, go back to the live edit so every change
  // shows at once (the menu still offers the draft)
  useEffect(
    () =>
      useEditor.subscribe((s, prev) => {
        if (s.previewSource === 'preview' && s.history !== prev.history && selectPlan(s) !== selectPlan(prev)) useEditor.setState({ previewSource: 'cut' });
      }),
    [],
  );
  // the main video moves between layers (base / edited) and remounts: attach whatever element is mounted
  // Video pieces edited and the cut not rebuilt yet: the source plays through the edited pieces (edit time ->
  // piece -> source time), so a deleted / moved / trimmed piece shows at once
  const edl = useEditor((s) => selectDoc(s).edl);
  const timeline = useEditor((s) => s.project?.timeline);
  const edlMap = useMemo(() => (liveSource && edl ? buildEdlMap(edl, fps, timeline) : null), [liveSource, edl, fps, timeline]);
  const mapRef = useRef(edlMap);
  mapRef.current = edlMap;
  const liveUrl = useRef<string | null>(null);
  liveUrl.current = liveSource ? url : null;
  useEffect(() => {
    // only while the source is the attached element (a remount sets it in attachMain first)
    const v = playback.video;
    if (v && liveUrl.current && v.getAttribute('src') === liveUrl.current) playback.setMap(edlMap);
    else if (!edlMap) playback.setMap(null);
  }, [edlMap]);
  // the re-cut this editor asked for, else one the server runs (the first cut of a new project, cut lines following the words)
  // a new project whose source the browser cannot play: the scan makes the playable copy first
  const reading = useEditor((s) => Object.values(s.jobs).find((j) => (j.kind === 'scan' || j.kind === 'analyze') && j.project === s.projectId && isActive(j)) ?? null);
  const readingText = reading && typeof reading.progress === 'object' && reading.progress?.stage === 'proxy'
    ? `Making a playable copy ${Math.round(jobFraction(reading) * 100)}%`
    : 'Preparing the video…';
  const recut = useEditor((s) => (s.recutJob ? s.jobs[s.recutJob] ?? null : Object.values(s.jobs).find((j) => j.kind === 'cut' && j.project === s.projectId && isActive(j)) ?? null));

  const attachMain = useCallback((el: HTMLVideoElement | null) => {
    videoRef.current = el;
    if (el) {
      const { volume: vol, muted: m } = usePlayerUi.getState();
      el.volume = soundtrack.owns(el) ? 1 : vol;
      el.muted = soundtrack.owns(el) ? false : m;
      // the media map must be in place before the element is attached (attaching seeks it to the playhead)
      playback.setMap(liveUrl.current && el.getAttribute('src') === liveUrl.current ? mapRef.current : null);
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
    // routed through the live soundtrack: the volume is applied to the whole mix there (voice + music + effects)
    v.volume = soundtrack.owns(v) ? 1 : volume;
    v.muted = soundtrack.owns(v) ? false : muted;
  }, [volume, muted]);
  useEffect(applyVolume, [applyVolume, url, isPreview]);

  useFollower(origRef, needOriginalVideo, fps);

  // live soundtrack: music, sound design and media sound with the export's mix, on the playback clock
  useEffect(() => startSoundtrack(), []);
  useEffect(() => setVoiceMode(isPreview ? 'preview' : liveSource ? 'mapped' : 'cut'), [isPreview, liveSource]);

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

  const stale = isPreview && planMoved;
  const editedStyle: React.CSSProperties = showOriginal
    ? { visibility: 'hidden' }
    : splitOn
      ? { clipPath: `inset(0 0 0 ${split * 100}%)` }
      : {};

  // kept a little while when the player goes away: re-opening the project gets it back loaded (KeptVideo)
  const mainVideo = url ? (
    <KeptVideo
      key={url}
      onRef={attachMain}
      className="layer"
      src={url}
      onLoadedMetadata={(v) => {
        if (v.videoWidth && v.videoHeight) setAr(v.videoWidth / v.videoHeight);
        // the source (or a cut that is being rebuilt) does not have the edit's length
        if (!cutStale && Number.isFinite(v.duration) && v.duration > duration + 0.05) useEditor.setState({ duration: v.duration });
        if (liveSource && !v.videoWidth) usePlayerUi.getState().set({ sourceFailed: sourceUrl });
        playback.videoReady();
      }}
      onError={() => {
        // a source this browser cannot decode: keep the old cut (with an "updating" state) until the re-cut is done
        if (liveSource) usePlayerUi.getState().set({ sourceFailed: sourceUrl });
        else setError('Could not load the video');
      }}
    />
  ) : null;

  return (
    <section
      ref={section}
      className={`player panel ${fullscreen ? 'is-fullscreen' : ''}`}
      onDragOver={(e) => {
        if (!e.dataTransfer.types.includes(DND_ASSET)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
      }}
      onDrop={(e) => {
        const a = e.dataTransfer.getData(DND_ASSET);
        if (!a) return;
        e.preventDefault();
        dropAsset(a, playback.time); // a file of the project dropped on the picture: in the edit at the playhead
      }}
    >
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
                  onCoverage={onCoverage}
                />
              </Suspense>
            )}
            {still && <img className="layer still" src={still.url} alt="" draggable={false} onError={(e) => (e.currentTarget.style.display = 'none')} />}
            {/* select / move / scale what is on the picture (not over a draft render, which is a finished video) */}
            {url && !isPreview && size.w > 0 && <StageEdit width={size.w} height={size.h} />}
            {overlayOn && !still && <Overlay width={size.w} height={size.h} />}
            {eyes && url && !showOriginal && size.w > 0 && <BodyView width={size.w} height={size.h} />}
          </div>
          {splitOn && <SplitDivider width={size.w} />}
          {error && <div className="player-error">{error}</div>}
          {!url && !cutUrl && reading && (
            <div className="cut-updating" role="status">
              <Loader2 size={13} className="spin" />
              <span>{readingText}</span>
              <span className="muted">this browser cannot play the original; you can edit meanwhile</span>
            </div>
          )}
          {updatingCut && !showOriginal && (
            <div className="cut-updating" role="status">
              <Loader2 size={13} className="spin" />
              <span>
                Updating the cut{recut && isActive(recut) ? ` ${Math.round(jobFraction(recut) * 100)}%` : '…'}
              </span>
              <span className="muted">showing the previous cut until it is ready</span>
            </div>
          )}
          <div className={`stage-badges ${splitOn ? 'below' : ''}`}>
            <SoundtrackBadge />
            {showOriginal && <span className="badge badge-ok">original</span>}
            {isPreview && !showOriginal && (
              <span className={`badge badge-soft ${stale ? 'badge-warn' : ''}`} title="The player shows the last draft render; choose Live edit to see changes as you make them">
                {stale ? 'draft, outdated' : 'draft render'}
              </span>
            )}
            {liveSource && !showOriginal && (
              <span className="badge badge-soft" title="Your piece edits play live from the source; the exact cut is being rebuilt in the background">
                {recut && isActive(recut) ? `${cutUrl ? 'new cut' : 'first cut'} ${Math.round(jobFraction(recut) * 100)}%` : 'new cut, live'}
              </span>
            )}
            {still && !showOriginal && <span className="badge badge-ok">exact frame</span>}
            {coverageFallback && !still && !loading && !showOriginal && (
              <button
                className="badge badge-soft badge-btn"
                onClick={() => useEditor.setState((s) => ({ stillRequest: s.stillRequest + 1 }))}
                title="This effect is not drawn by the live preview yet; it is in the export. Click to render this exact frame"
              >
                {fallbackNames || 'effect'}: render frame
              </button>
            )}
            {loading && (
              <span className="badge">
                <Loader2 size={11} className="spin" /> {fallbackNames || 'effect'}: not live yet, the engine is drawing this frame
              </span>
            )}
          </div>
        </div>
      </div>
      <ScrubBar />
      <Transport>
        <button
          className={`icon-btn opt-eyes ${eyes ? 'on' : ''}`}
          onClick={() => setUi({ eyes: !eyes })}
          title="AI view: the body, hands, protected regions (red) and free space (green) the AI sees. Only in the editor, never in the export"
          aria-pressed={eyes}
        >
          <PersonStanding size={15} />
        </button>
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
