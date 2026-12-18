// Inspector section of a media clip (another video, photo or sound of the project): quick layouts drawn as small
// diagrams, sync with the main video by sound and nudge it by frames, the clip's sound, and showing the main video in a
// corner over this one. Every button is one undo step; the full list of params stays below (Effect section).
import { AudioLines, Unlink } from 'lucide-react';
import type { Clip } from '../../api/types';
import type { Layout } from '../../model/mediaClip';
import { customBox, isSynced, layoutOf, layoutPatch, mediaKind, mediaOut, mediaRangePatch, sourceAt } from '../../model/mediaClip';
import { RangeFields } from './RangeFields';
import { placeMedia, syncClip } from '../../lib/mediaAdd';
import { mediaSource } from '../../preview/mediaSources';
import { commitPlan, updateClipParams } from '../../state/actions';
import { useEditor } from '../../state/store';
import { Field, NumberControl, Toggle } from '../fields/Controls';

const LAYOUT_LIST: { id: Layout; label: string; box: [number, number, number, number] }[] = [
  { id: 'full', label: 'Full frame', box: [0, 0, 1, 1] },
  { id: 'pip-br', label: 'Corner, bottom right', box: [0.56, 0.6, 0.94, 0.86] },
  { id: 'pip-bl', label: 'Corner, bottom left', box: [0.06, 0.6, 0.44, 0.86] },
  { id: 'pip-tr', label: 'Corner, top right', box: [0.56, 0.08, 0.94, 0.34] },
  { id: 'pip-tl', label: 'Corner, top left', box: [0.06, 0.08, 0.44, 0.34] },
  { id: 'top', label: 'Split: top half', box: [0, 0, 1, 0.5] },
  { id: 'bottom', label: 'Split: bottom half', box: [0, 0.5, 1, 1] },
  { id: 'left', label: 'Side by side: left', box: [0, 0, 0.5, 1] },
  { id: 'right', label: 'Side by side: right', box: [0.5, 0, 1, 1] },
];

/** a drawn diagram of a layout: the frame, and this clip's box filled */
function LayoutGlyph({ box, portrait }: { box: [number, number, number, number]; portrait: boolean }) {
  const W = portrait ? 18 : 28;
  const H = portrait ? 28 : 18;
  const [x0, y0, x1, y1] = box;
  return (
    <svg width={W + 2} height={H + 2} viewBox={`-1 -1 ${W + 2} ${H + 2}`} aria-hidden>
      <rect x={0} y={0} width={W} height={H} rx={2} fill="none" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.2} />
      <rect x={x0 * W + 1} y={y0 * H + 1} width={Math.max(2, (x1 - x0) * W - 2)} height={Math.max(2, (y1 - y0) * H - 2)} rx={1.2} fill="currentColor" />
    </svg>
  );
}

const fmtOff = (s: number) => `${s >= 0 ? '+' : ''}${s.toFixed(3)} s`;

export function MediaClipPanel({ clip }: { clip: Clip }) {
  const project = useEditor((s) => s.project);
  const fps = useEditor((s) => s.fps) || 30;
  const o = clip as unknown as Record<string, unknown>;
  const src = String(clip.src ?? '');
  const kind = mediaSource(src)?.kind ?? mediaKind(src);
  const layout = layoutOf(o);
  const synced = isSynced(o);
  const offset = Number(clip.offset ?? 0) || 0;
  const probe = (project?.analysis as { probe?: { w?: number; h?: number } } | null | undefined)?.probe;
  const portrait = probe?.w && probe?.h ? probe.w < probe.h : true;
  const muted = ['1', 'true'].includes(String(clip.mute ?? '').toLowerCase());
  const isMain = !!project?.source && src.toLowerCase() === project.source.toLowerCase();
  const nudge = (d: number) => updateClipParams(clip.id, { offset: Math.round((offset + d) * 10000) / 10000 }, `Sync nudged ${fmtOff(d)}`, `nudge:${clip.id}`);
  const unsync = () => {
    // keep showing the same moment at the clip start, now from a fixed point of the file
    const tl = project?.timeline ?? null;
    const at = sourceAt(tl, clip.start) + offset;
    updateClipParams(clip.id, { sync: undefined, offset: undefined, in: Math.max(0, Math.round(at * 1000) / 1000) }, 'No longer follows the edit');
  };
  const setLayout = (l: Layout) => updateClipParams(clip.id, layoutPatch(clip, l), `Layout: ${LAYOUT_LIST.find((x) => x.id === l)?.label ?? 'custom box'}`);
  const toCustom = () => {
    const s = mediaSource(src);
    const W = 1080;
    const H = portrait ? 1920 : 608;
    updateClipParams(clip.id, customBox(clip, W, H, s?.w ?? 16, s?.h ?? 9), 'Layout: custom box');
  };
  const ms = mediaSource(src);
  const speed = Math.max(0.05, Number(clip.speed ?? 1) || 1);
  const syncIn = synced ? sourceAt(project?.timeline ?? null, clip.start) + offset : 0;
  const fileIn = synced ? syncIn : Number(clip.in ?? 0) || 0;
  const fileOut = synced ? syncIn + (clip.end - clip.start) : mediaOut(clip);
  const setRange = (w: { start?: number; end?: number; in?: number; out?: number }, label: string, key?: string) => {
    const p = mediaRangePatch(clip, synced ? { start: w.start, end: w.end } : w, fps, ms?.duration ?? Infinity);
    commitPlan(
      (plan) => ({ ...plan, effects: plan.effects.map((c) => (c.id === clip.id ? { ...c, start: p.start, end: p.end, ...(synced ? {} : { in: p.in || undefined }) } : c)) }),
      label,
      { coalesce: key },
    );
  };
  return (
    <div className="media-panel">
      <h4 className="form-sub">{kind === 'audio' ? 'Sound clip' : kind === 'image' ? 'Photo' : 'Video clip'}</h4>
      <RangeFields
        id={clip.id}
        start={clip.start}
        end={clip.end}
        inn={kind === 'image' ? 0 : fileIn}
        out={kind === 'image' ? clip.end - clip.start : fileOut}
        fps={fps}
        speed={speed}
        fileUrl={ms?.url ?? null}
        fileDuration={kind === 'image' ? null : ms?.duration ?? null}
        strip={ms?.strip ?? null}
        fileLocked={synced || kind === 'image'}
        fileNote={synced ? 'follows the edit (synced)' : kind === 'image' ? 'a still' : undefined}
        onChange={setRange}
      />
      {kind !== 'audio' && (
        <>
          <div className="layout-grid" role="radiogroup" aria-label="Layout">
            {LAYOUT_LIST.map((l) => (
              <button key={l.id} role="radio" aria-checked={layout === l.id} className={`layout-btn ${layout === l.id ? 'on' : ''}`} title={l.label} onClick={() => setLayout(l.id)}>
                <LayoutGlyph box={l.box} portrait={portrait} />
              </button>
            ))}
            <button role="radio" aria-checked={layout === 'custom'} className={`layout-btn ${layout === 'custom' ? 'on' : ''}`} title="Custom box: drag and scale it on the picture" onClick={toCustom}>
              <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden>
                <rect x="3.5" y="3.5" width="13" height="13" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray="2.2 1.6" />
                <rect x="1.5" y="1.5" width="4" height="4" rx="0.8" fill="currentColor" />
                <rect x="14.5" y="14.5" width="4" height="4" rx="0.8" fill="currentColor" />
              </svg>
            </button>
          </div>
          <p className="muted small">Drag the picture on the player to move it, the corners to scale it (Shift keeps the shape), the edge handles to crop.</p>
        </>
      )}
      {kind !== 'image' && (
        <div className="media-sync">
          {synced ? (
            <>
              <div className="row between small">
                <span>
                  Follows the edit <span className="mono">{fmtOff(offset)}</span>
                </span>
                <button className="icon-btn" title="Stop following the edit (play from a fixed point of the file)" onClick={unsync}>
                  <Unlink size={13} />
                </button>
              </div>
              <div className="row nudge-row" role="group" aria-label="Nudge the sync">
                <button className="btn btn-small" title="0.1 s earlier" onClick={() => nudge(-0.1)}>-0.1 s</button>
                <button className="btn btn-small" title="one frame earlier" onClick={() => nudge(-1 / fps)}>-1 f</button>
                <button className="btn btn-small" title="one frame later" onClick={() => nudge(1 / fps)}>+1 f</button>
                <button className="btn btn-small" title="0.1 s later" onClick={() => nudge(0.1)}>+0.1 s</button>
              </div>
            </>
          ) : (
            !isMain && (
              <button className="btn btn-small" title="A second recording of the same moment: line it up with the main video by sound, then it follows every cut" onClick={() => void syncClip(clip.id)}>
                <AudioLines size={13} /> Sync by sound
              </button>
            )
          )}
          {synced && layout === 'full' && kind === 'video' && project?.source && !isMain && (
            <button
              className="btn btn-small"
              title="Put the main video in a corner over this one (in sync)"
              onClick={() => placeMedia(project.source!, clip.start, { layout: 'pip-br', sync: { offset: 0 }, duration: clip.end - clip.start, label: 'Main camera', row: { newRow: true } })}
            >
              Main video in a corner
            </button>
          )}
        </div>
      )}
      {kind !== 'image' && (
        <div className="grid2">
          <Field label="Sound">
            <Toggle checked={!muted} onChange={(v) => updateClipParams(clip.id, { mute: v ? undefined : '1' }, v ? 'Sound on' : 'Muted')} label={muted ? 'muted' : 'on'} />
          </Field>
          <Field label="Volume (dB)" help="0 = as loud as the voice">
            <NumberControl value={clip.volume ?? null} placeholder={0} min={-40} max={12} step={0.5} onChange={(v) => updateClipParams(clip.id, { volume: v === null || v === 0 ? undefined : v }, 'Volume', `vol:${clip.id}`)} />
          </Field>
        </div>
      )}
      {!synced && kind !== 'image' && (
        <div className="grid2">
          <Field label="Speed" help="Changing it keeps the start in the file and the timeline length">
            <NumberControl value={clip.speed ?? null} placeholder={1} min={0.25} max={4} step={0.05} onChange={(v) => updateClipParams(clip.id, { speed: v === null || v === 1 ? undefined : v }, 'Speed', `speed:${clip.id}`)} />
          </Field>
        </div>
      )}
    </div>
  );
}
