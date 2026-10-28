// The pictures of a card effect (`media` params: refs, orbit, carousel, phone fan, grid, B-roll...). Each slot is a
// frame of this video ("@t", picked on a mini timeline or at the playhead), an uploaded photo / screenshot / clip
// (file picker, drag and drop from the desktop or the Media panel, Ctrl+V of a screenshot), and the whole list can be
// filled from the video in one click (distinct frames, one per shot). Slots reorder by drag; effects with captions
// per picture (refs labels, grid view counts) edit them here, and they move with their picture.
// The param keeps its "|" string format, so the engine and the live preview read it as before.
import { useEffect, useRef, useState } from 'react';
import { Clapperboard, ClipboardPaste, Crosshair, Folder, ImagePlus, Loader2, Upload, WandSparkles, X } from 'lucide-react';
import { api } from '../../api';
import type { Asset, Clip, ParamSpec } from '../../api/types';
import { frameSignature, thumbnail } from '../../lib/thumbnails';
import { baseName, uploadAssets } from '../../lib/uploads';
import { frameCandidates, pickDistinct, slotCount } from '../../model/autofill';
import type { MediaItem } from '../../model/media';
import { joinLines, parseMedia, serializeMedia, splitLines } from '../../model/media';
import { formatTime, r4 } from '../../model/time';
import { sealHistory, updateClipParams } from '../../state/actions';
import { playback } from '../../state/playback';
import { toast, useEditor } from '../../state/store';
import { useMediaUrl } from '../player/useMediaUrl';
import { AssetDrop } from '../upload/AssetDrop';
import { pickFiles } from '../upload/files';

const IMAGE_RE = /\.(png|jpe?g|webp|gif|bmp)$/i;
const VIDEO_RE = /\.(mp4|mov|m4v|webm|mkv)$/i;

/** URL the browser can load for a media path of the plan (absolute path or project file) */
export function fileUrl(projectId: string | null, path: string): string | null {
  if (!projectId || !path) return null;
  if (/^(https?:|blob:|data:)/.test(path)) return path;
  return api().mediaUrl(projectId, `/api/projects/${encodeURIComponent(projectId)}/preview/file?path=${encodeURIComponent(path)}`);
}

/** a still of a frame of a video, as an object URL (null while it loads / when it can't) */
export function useFrameThumb(src: string | null, t: number | null, w = 120): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let on = true;
    if (t === null) {
      setUrl(null);
      return;
    }
    // while a frame is being scrubbed only the moment the pointer rests on is grabbed (one hidden video seeks them all)
    const timer = setTimeout(() => void thumbnail(src, t, w).then((u) => on && u && setUrl(u)), 90);
    return () => {
      on = false;
      clearTimeout(timer);
    };
  }, [src, t, w]);
  return url;
}

/** the picture of one media item (or a timed frame override while it is being picked) */
export function MediaThumb({ item, cutUrl, projectId, t, className = 'ml-img' }: { item: MediaItem; cutUrl: string | null; projectId: string | null; t?: number; className?: string }) {
  const frameSrc = item.kind === 'frame' ? cutUrl : item.kind === 'clip' ? fileUrl(projectId, item.src) : item.kind === 'path' && VIDEO_RE.test(item.path) ? fileUrl(projectId, item.path) : null;
  const time = item.kind === 'path' ? (VIDEO_RE.test(item.path) ? 1 : null) : (t ?? item.t);
  const frame = useFrameThumb(frameSrc, frameSrc ? time : null);
  if (item.kind === 'path' && IMAGE_RE.test(item.path)) return <img className={className} src={fileUrl(projectId, item.path) ?? undefined} alt="" draggable={false} />;
  if (frame) return <img className={className} src={frame} alt="" draggable={false} />;
  return (
    <div className={`${className} ml-img-empty`}>
      {item.kind === 'path' && !VIDEO_RE.test(item.path) ? <Folder size={18} /> : item.kind === 'clip' ? <Clapperboard size={18} /> : null}
    </div>
  );
}

/** A mini timeline of the cut: drag (or arrow keys) to pick a moment; the frame under the pointer is shown big. */
export function FrameScrubber({ value, onPreview, onCommit }: { value: number; onPreview(t: number): void; onCommit(t: number): void }) {
  const { cutUrl } = useMediaUrl();
  const fps = useEditor((s) => s.fps);
  const duration = useEditor((s) => s.project?.timeline?.duration) || playback.duration || 0;
  const ref = useRef<HTMLDivElement>(null);
  const [strip, setStrip] = useState<(string | null)[]>([]);
  const N = 8;
  useEffect(() => {
    let on = true;
    if (!cutUrl || !(duration > 0)) return;
    void Promise.all(Array.from({ length: N }, (_, k) => thumbnail(cutUrl, ((k + 0.5) / N) * duration, 48))).then((u) => on && setStrip(u));
    return () => {
      on = false;
    };
  }, [cutUrl, duration]);
  const at = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const k = Math.min(1, Math.max(0, (clientX - r.left) / Math.max(1, r.width)));
    return r4(Math.min(duration - 1 / fps, k * duration));
  };
  const pct = duration > 0 ? Math.min(100, (value / duration) * 100) : 0;
  return (
    <div
      ref={ref}
      className="ml-scrub"
      role="slider"
      tabIndex={0}
      aria-label="Frame of the video"
      aria-valuemin={0}
      aria-valuemax={duration}
      aria-valuenow={value}
      aria-valuetext={formatTime(value)}
      onPointerDown={(e) => {
        (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
        onPreview(at(e.clientX));
      }}
      onPointerMove={(e) => {
        if (e.buttons & 1) onPreview(at(e.clientX));
      }}
      onPointerUp={(e) => onCommit(at(e.clientX))}
      onKeyDown={(e) => {
        e.stopPropagation();
        const step = e.shiftKey ? 1 : 1 / fps;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          onCommit(r4(Math.min(duration, Math.max(0, value + (e.key === 'ArrowLeft' ? -step : step)))));
        }
      }}
    >
      <div className="ml-scrub-strip">
        {Array.from({ length: N }, (_, k) => (strip[k] ? <img key={k} src={strip[k]!} alt="" draggable={false} /> : <span key={k} />))}
      </div>
      <div className="ml-scrub-head" style={{ left: `${pct}%` }} />
    </div>
  );
}

type Slot = { item: MediaItem; label: string | null };

function useAutoFill(clip: Clip) {
  const { cutUrl } = useMediaUrl();
  const [busy, setBusy] = useState(false);
  const run = async (n: number): Promise<number[] | null> => {
    const s = useEditor.getState();
    const tl = s.project?.timeline;
    const duration = tl?.duration || playback.duration || 0;
    if (!cutUrl || !(duration > 0)) {
      toast('The video is not ready yet', 'error');
      return null;
    }
    setBusy(true);
    try {
      const shots = (s.project?.analysis as { shots?: { s: number; e: number }[] } | null | undefined)?.shots;
      const cands = frameCandidates({
        duration,
        cuts: tl?.cuts,
        segments: tl?.segments,
        shots: Array.isArray(shots) ? shots : [],
        avoid: [clip.start, clip.end],
        fps: s.fps,
      }).slice(0, 40);
      if (!cands.length) return null;
      const sigs = await Promise.all(cands.map((c) => frameSignature(cutUrl, c.t)));
      return pickDistinct(cands, sigs, n);
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

export function MediaListEditor({ clip, spec }: { clip: Clip; spec: ParamSpec }) {
  const projectId = useEditor((s) => s.projectId);
  const catalog = useEditor((s) => s.catalog);
  const { cutUrl } = useMediaUrl();
  const items = parseMedia(clip[spec.key]);
  const labelKey = spec.slot_labels;
  const labels = labelKey ? splitLines(clip[labelKey]) : [];
  const slots: Slot[] = items.map((item, i) => ({ item, label: labelKey ? (labels[i] ?? '') : null }));
  const want = slotCount(spec.slots, clip as unknown as Record<string, unknown>, 6);
  const [sel, setSel] = useState<number | null>(null);
  const [scrubT, setScrubT] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ from: number; over: number | null } | null>(null);
  const [uploading, setUploading] = useState(false);
  const fill = useAutoFill(clip);
  const effect = catalog.get(clip.fx)?.label ?? clip.fx;
  const selected = sel !== null && sel < slots.length ? slots[sel] : null;

  /** one undoable step: the list (and its captions, kept in step with the pictures) */
  const commit = (next: Slot[], what: string) => {
    const patch: Record<string, string | undefined> = { [spec.key]: next.length ? serializeMedia(next.map((s) => s.item)) : undefined };
    if (labelKey) {
      const rest = labels.slice(slots.length); // captions past the pictures (the grid's own tile) stay
      const ls = [...next.map((s) => s.label ?? ''), ...rest];
      while (ls.length && ls[ls.length - 1] === '') ls.pop();
      patch[labelKey] = ls.length ? joinLines(ls) : undefined;
    }
    updateClipParams(clip.id, patch, `${what} (${effect})`);
  };
  const frame = (t: number): MediaItem => ({ kind: 'frame', t: r4(t), raw: `@${r4(t)}` });
  const path = (p: string): MediaItem => ({ kind: 'path', path: p, raw: p });
  const addAssets = (as: Asset[], at: number | null = null) => {
    if (!as.length) return;
    const add = as.map((a): Slot => ({ item: path(a.path), label: labelKey ? '' : null }));
    const next = slots.slice();
    if (at !== null && at < next.length) next.splice(at, 1, ...add.map((s, k) => (k === 0 ? { ...s, label: next[at].label } : s)));
    else next.push(...add);
    commit(next, as.length > 1 ? `Added ${as.length} pictures` : 'Added a picture');
  };
  const upload = async (files: File[], at: number | null = null) => {
    if (!projectId || !files.length) return;
    setUploading(true);
    try {
      addAssets(await uploadAssets(files, projectId), at);
    } catch (err) {
      toast(`Upload failed: ${(err as Error).message}`, 'error');
    } finally {
      setUploading(false);
    }
  };
  const pick = async (at: number | null = null) => {
    const p = await pickFiles('any', at === null);
    const ok = p.files.filter((f) => IMAGE_RE.test(f.name) || VIDEO_RE.test(f.name));
    if (ok.length < p.files.length) toast('Only images and videos can be pictures of this effect', 'error');
    await upload(ok, at);
  };
  const onPaste = (e: React.ClipboardEvent) => {
    const files = [...e.clipboardData.files].filter((f) => f.type.startsWith('image/') || f.type.startsWith('video/'));
    if (files.length) {
      e.preventDefault();
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
      void upload(files.map((f, k) => (f.name && f.name !== 'image.png' ? f : new File([f], `screenshot-${stamp}${k ? `-${k}` : ''}.${(f.type.split('/')[1] || 'png').replace('jpeg', 'jpg')}`, { type: f.type }))));
      return;
    }
    const text = e.clipboardData.getData('text/plain').trim();
    if (text && /^(@-?\d|[A-Za-z]:[\\/]|\/)/.test(text)) {
      e.preventDefault();
      commit([...slots, ...parseMedia(text.replace(/\r?\n/g, '|')).map((item) => ({ item, label: labelKey ? '' : null }))], 'Pasted pictures');
    }
  };
  const autoFill = async () => {
    const ts = await fill.run(want);
    if (!ts?.length) return;
    commit(ts.map((t, i) => ({ item: frame(t), label: slots[i]?.label ?? (labelKey ? '' : null) })), `Filled ${ts.length} frames from the video`);
    setSel(null);
  };
  const move = (from: number, to: number) => {
    if (from === to) return;
    const next = slots.slice();
    const [s] = next.splice(from, 1);
    next.splice(to, 0, s);
    commit(next, 'Reordered pictures');
    setSel(to);
  };

  return (
    <AssetDrop label="Drop pictures to add them" onAssets={(as) => addAssets(as)}>
      <div className="ml" tabIndex={0} onPaste={onPaste} aria-label={`Pictures of ${effect}`}>
        <div className="ml-grid" onDragLeave={() => drag && setDrag({ ...drag, over: null })}>
          {slots.map((s, i) => (
            <div
              key={`${i}:${s.item.raw}`}
              className={`ml-slot ${sel === i ? 'sel' : ''} ${drag?.over === i && drag.from !== i ? 'drop' : ''}`}
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-reel-slot', String(i));
                e.dataTransfer.effectAllowed = 'move';
                setDrag({ from: i, over: null });
              }}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                e.stopPropagation();
                if (drag.over !== i) setDrag({ ...drag, over: i });
              }}
              onDrop={(e) => {
                if (!drag) return;
                e.preventDefault();
                e.stopPropagation();
                move(drag.from, i);
                setDrag(null);
              }}
              onDragEnd={() => setDrag(null)}
            >
              <button className="ml-pic" title={s.item.kind === 'frame' ? `Frame at ${formatTime(s.item.t)}: click to change it` : baseName(s.item.raw)} onClick={() => setSel(sel === i ? null : i)}>
                <MediaThumb item={s.item} cutUrl={cutUrl} projectId={projectId} t={sel === i && scrubT !== null ? scrubT : undefined} />
                <span className="ml-n">{i + 1}</span>
                <span className="ml-kind">{s.item.kind === 'frame' ? formatTime(sel === i && scrubT !== null ? scrubT : s.item.t) : s.item.kind === 'clip' ? 'clip' : VIDEO_RE.test(s.item.raw) ? 'video' : IMAGE_RE.test(s.item.raw) ? 'photo' : 'folder'}</span>
              </button>
              <button className="ml-x icon-btn" title="Remove" onClick={() => {
                commit(slots.filter((_, k) => k !== i), 'Removed a picture');
                setSel(null);
              }}>
                <X size={11} />
              </button>
              {s.label !== null && (
                <input
                  className="input input-small ml-label"
                  value={s.label}
                  placeholder={spec.slot_labels === 'views' ? 'views' : 'label'}
                  aria-label={`Label of picture ${i + 1}`}
                  onChange={(e) => {
                    const next = slots.slice();
                    next[i] = { ...s, label: e.target.value };
                    const ls = [...next.map((x) => x.label ?? ''), ...labels.slice(slots.length)];
                    while (ls.length && ls[ls.length - 1] === '') ls.pop();
                    updateClipParams(clip.id, { [labelKey!]: ls.length ? joinLines(ls) : undefined }, `Changed label ${i + 1} (${effect})`, `param:${clip.id}:${labelKey}:${i}`);
                  }}
                  onBlur={sealHistory}
                  onKeyDown={(e) => e.stopPropagation()}
                />
              )}
            </div>
          ))}
          <button className="ml-slot ml-add" title="Add the frame at the playhead" onClick={() => commit([...slots, { item: frame(playback.time), label: labelKey ? '' : null }], 'Added a frame')}>
            <Crosshair size={16} />
            <span>Frame at playhead</span>
          </button>
          <button className="ml-slot ml-add" title="Upload photos, screenshots or clips" disabled={uploading} onClick={() => void pick()}>
            {uploading ? <Loader2 size={16} className="spin" /> : <Upload size={16} />}
            <span>{uploading ? 'Uploading' : 'Photo / clip'}</span>
          </button>
        </div>
        {selected && sel !== null && (
          <div className="ml-detail">
            {selected.item.kind === 'frame' ? (
              <>
                <FrameScrubber
                  value={scrubT ?? selected.item.t}
                  onPreview={setScrubT}
                  onCommit={(t) => {
                    setScrubT(null);
                    const next = slots.slice();
                    next[sel] = { ...selected, item: frame(t) };
                    commit(next, `Picture ${sel + 1}: frame at ${formatTime(t)}`);
                  }}
                />
                <div className="row wrap">
                  <button className="btn btn-small" onClick={() => {
                    const next = slots.slice();
                    next[sel] = { ...selected, item: frame(playback.time) };
                    commit(next, `Picture ${sel + 1}: frame at the playhead`);
                  }}>
                    <Crosshair size={12} /> Use playhead
                  </button>
                  <button className="btn btn-small btn-ghost" onClick={() => selected.item.kind === 'frame' && playback.seek(selected.item.t)}>
                    Go to {formatTime(selected.item.t)}
                  </button>
                  <button className="btn btn-small btn-ghost" onClick={() => void pick(sel)}>
                    <ImagePlus size={12} /> Replace with a photo
                  </button>
                </div>
              </>
            ) : (
              <div className="row wrap">
                <span className="small ellipsis grow" title={selected.item.raw}>
                  {baseName(selected.item.kind === 'clip' ? selected.item.src : selected.item.raw)}
                  {selected.item.kind === 'clip' ? ` @${selected.item.t}` : ''}
                </span>
                <button className="btn btn-small" onClick={() => void pick(sel)}>
                  <ImagePlus size={12} /> Replace
                </button>
                <button className="btn btn-small btn-ghost" onClick={() => {
                  const next = slots.slice();
                  next[sel] = { ...selected, item: frame(playback.time) };
                  commit(next, `Picture ${sel + 1}: frame at the playhead`);
                }}>
                  <Crosshair size={12} /> Use a frame instead
                </button>
              </div>
            )}
          </div>
        )}
        <div className="row wrap ml-actions">
          <button className="btn btn-small" disabled={fill.busy} onClick={() => void autoFill()} title={`Pick ${want} distinct frames of the video, one per shot`}>
            {fill.busy ? <Loader2 size={12} className="spin" /> : <WandSparkles size={12} />} Fill from video
          </button>
          {slots.length > 0 && (
            <button className="link small" onClick={() => {
              commit([], 'Cleared the pictures');
              setSel(null);
            }}>
              clear
            </button>
          )}
          <span className="muted small ml-hint">
            <ClipboardPaste size={11} /> paste or drop screenshots
          </span>
        </div>
        {!slots.length && <div className="muted small">Empty: the effect uses {want === 1 ? 'a frame' : 'frames'} of the video picked for you.</div>}
      </div>
    </AssetDrop>
  );
}
