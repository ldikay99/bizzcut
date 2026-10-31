// The base media as clips (CONTRACT "Base video and audio as editable pieces"): the Video lane (picture pieces
// with a filmstrip) and the linked Voice lane (waveform). Drag a piece to reorder, drag its edges to trim (the V tool:
// only the trimmed footage goes and a gap stays, nothing else moves; the B tool: ripple), Delete lifts it (gap),
// Shift+Delete ripple-deletes it, S splits it. A gap is selectable: Delete closes it (ripple). Alt+click (or the context menu) unlinks the voice of a piece: dragging the voice
// then slides it against the picture (audio_offset) to fix sync. Music and SFX lanes summarise the audio beds.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Link2Off, VolumeX } from 'lucide-react';
import { api } from '../../api';
import type { CutTimeline, Word } from '../../api/types';
import type { Piece } from '../../model/edl';
import { gapsOf, layoutEdl } from '../../model/edl';
import type { TrackState } from '../../model/trackState';
import { thumbnail } from '../../lib/thumbnails';
import { loadPeaks, type Peaks } from '../../lib/waveform';
import { capturePointer } from '../../lib/pointer';
import { baseName } from '../../lib/uploads';
import { lowerBound } from '../../model/time';
import { select, sealHistory } from '../../state/actions';
import { gapId, gapIndex, isGapId, isPieceId, movePieceTo, pieceId, pieceIndex, placePieceFrom, removeSuggestedPieces, setPieceAudioFrom, trimPieceFrom } from '../../state/pieces';
import { getDoc, useEditor } from '../../state/store';
import { useUi } from '../../state/ui';
import { TrackHeader } from './TrackHeader';
import { clickSelect } from '../../state/selection';
import { rollPieceFrom, slipPieceFrom, useTool } from '../../state/tools';
import { LaneIcon } from './laneIcons';
import type { Viewport } from './viewport';
import { HEADER_W } from './viewport';

export const VIDEO_H = 54;
export const VOICE_H = 58;
export const BED_H = 30;

const VIDEO_COLOR = '#8b93a7';
const VOICE_COLOR = '#59d66b';

let seq = 0;

/** source time -> time in the CURRENT cut (what cut.mp4 and its waveform show), null if not in it */
function srcToCut(tl: CutTimeline | null | undefined, src: number): number | null {
  if (!tl?.segments?.length) return src;
  for (const s of tl.segments) if (s.src_start <= src && src < s.src_end) return s.out_start + (src - s.src_start);
  return null;
}

function usePieces(): Piece[] {
  const edl = useEditor((s) => s.history.entries[s.history.index].doc.edl);
  const fps = useEditor((s) => s.fps);
  return useMemo(() => (edl ? layoutEdl(edl, fps) : []), [edl, fps]);
}

type PieceGesture =
  | { kind: 'move'; i: number; x0: number; moved: boolean; dx: number }
  | { kind: 'trim'; i: number; edge: 'start' | 'end'; x0: number; key: string; ripple: boolean }
  | { kind: 'slide'; i: number; x0: number; key: string; off0: number }
  | { kind: 'roll'; i: number; edge: 'start' | 'end'; x0: number; key: string }
  | { kind: 'slip'; i: number; x0: number; key: string };

/** Pointer handling shared by the Video and Voice lanes (both edit the same pieces). */
function usePieceGestures(pps: number, pieces: Piece[], voice: boolean) {
  const g = useRef<PieceGesture | null>(null);
  const origin = useRef(getDoc());
  const [ghost, setGhost] = useState<{ i: number; dx: number; target: number } | null>(null);
  const unlinked = useEditor((s) => s.unlinkedPieces);

  const targetIndex = (i: number, dx: number) => {
    const p = pieces[i];
    const center = (p.outStart + p.outEnd) / 2 + dx / pps;
    let t = pieces.findIndex((q) => center < (q.outStart + q.outEnd) / 2);
    if (t < 0) t = pieces.length - 1;
    else if (t > i) t -= 1;
    return Math.max(0, Math.min(pieces.length - 1, t));
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    // razor, track select, hand and zoom work the same on every lane: the timeline handles them
    const tool = useTool.getState().tool;
    if (tool === 'razor' || tool === 'forward' || tool === 'hand' || tool === 'zoom') return;
    const gapEl = (e.target as HTMLElement).closest<HTMLElement>('[data-gap]');
    if (gapEl) {
      // a gap of the footage: select it (Delete closes it)
      e.stopPropagation();
      clickSelect(gapId(Number(gapEl.dataset.gap)), { ctrl: e.ctrlKey || e.metaKey });
      return;
    }
    const el = (e.target as HTMLElement).closest<HTMLElement>('[data-piece]');
    if (!el) return;
    e.stopPropagation();
    const i = Number(el.dataset.piece);
    const id = pieceId(i);
    if (e.altKey && voice) {
      // unlink / relink this piece's voice
      useEditor.setState((s) => ({ unlinkedPieces: s.unlinkedPieces.includes(i) ? s.unlinkedPieces.filter((x) => x !== i) : [...s.unlinkedPieces, i] }));
      select([id]);
      return;
    }
    if (e.ctrlKey || e.metaKey) {
      clickSelect(id, { ctrl: true });
      return;
    }
    clickSelect(id, { shift: e.shiftKey });
    origin.current = getDoc();
    const edge = (e.target as HTMLElement).dataset.edge as 'start' | 'end' | undefined;
    const isUnlinked = unlinked.includes(i) || !!pieces[i]?.audioOffset;
    if (edge && tool === 'roll' && (edge === 'end' ? i < pieces.length - 1 : i > 0)) g.current = { kind: 'roll', i, edge, x0: e.clientX, key: `piece-roll-${++seq}` };
    else if (!edge && tool === 'slip') g.current = { kind: 'slip', i, x0: e.clientX, key: `piece-slip-${++seq}` };
    else if (edge) g.current = { kind: 'trim', i, edge, x0: e.clientX, key: `piece-trim-${++seq}`, ripple: tool === 'ripple' };
    else if (voice && isUnlinked) g.current = { kind: 'slide', i, x0: e.clientX, key: `piece-slide-${++seq}`, off0: pieces[i]?.audioOffset ?? 0 };
    else g.current = { kind: 'move', i, x0: e.clientX, moved: false, dx: 0 };
    capturePointer(e.currentTarget as HTMLElement, e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const gg = g.current;
    if (!gg) return;
    const dx = e.clientX - gg.x0;
    if (gg.kind === 'trim') trimPieceFrom(origin.current, gg.i, gg.edge, dx / pps, gg.key, gg.ripple);
    else if (gg.kind === 'roll') rollPieceFrom(origin.current, gg.i, gg.edge, dx / pps, gg.key);
    // drag the picture: moving right shows an earlier part of the source in the same slot
    else if (gg.kind === 'slip') slipPieceFrom(origin.current, gg.i, -dx / pps, gg.key);
    else if (gg.kind === 'slide') {
      const off = Math.round((gg.off0 + dx / pps) * 1000) / 1000;
      setPieceAudioFrom(origin.current, gg.i, { audio_offset: off }, `Slid the voice of piece ${gg.i + 1} to ${off >= 0 ? '+' : ''}${off.toFixed(3)} s`, gg.key);
    } else {
      if (!gg.moved && Math.abs(dx) < 4) return;
      gg.moved = true;
      gg.dx = dx;
      setGhost({ i: gg.i, dx, target: targetIndex(gg.i, dx) });
    }
  };

  const onPointerUp = () => {
    const gg = g.current;
    g.current = null;
    setGhost(null);
    if (!gg) return;
    if (gg.kind === 'move' && gg.moved) {
      const to = targetIndex(gg.i, gg.dx);
      // dropped in its own place: slide it in time into the gap next to it (nothing else moves); past a neighbour: reorder
      if (to === gg.i) placePieceFrom(origin.current, gg.i, { start: pieces[gg.i].outStart + gg.dx / pps }, `Slid Video piece ${gg.i + 1} to ${(pieces[gg.i].outStart + gg.dx / pps).toFixed(2)} s`);
      else movePieceTo(origin.current, gg.i, to);
    }
    sealHistory();
  };

  return { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, ghost };
}

const Filmstrip = memo(function Filmstrip({ piece, width, src, tl }: { piece: Piece; width: number; src: { cut: string | null; source: string | null }; tl: CutTimeline | null | undefined }) {
  const n = Math.max(1, Math.min(8, Math.floor(width / 46)));
  const [urls, setUrls] = useState<(string | null)[]>([]);
  useEffect(() => {
    let on = true;
    const d = piece.srcEnd - piece.srcStart;
    const times = Array.from({ length: n }, (_, k) => piece.srcStart + ((k + 0.5) * d) / n);
    Promise.all(
      times.map((t) => {
        const at = srcToCut(tl, t);
        if (at !== null && src.cut) return thumbnail(src.cut, at, 64);
        return src.source ? thumbnail(src.source, t, 64) : Promise.resolve(null);
      }),
    ).then((u) => on && setUrls(u));
    return () => {
      on = false;
    };
  }, [piece.srcStart, piece.srcEnd, n, src.cut, src.source, tl]);
  return (
    <div className="filmstrip">
      {Array.from({ length: n }, (_, k) => (urls[k] ? <img key={k} src={urls[k]!} alt="" draggable={false} /> : <span key={k} className="film-empty" />))}
    </div>
  );
});

/** The empty spaces of the footage (black picture, silence in the export): selectable, Delete closes them. */
function GapRegions({ pieces, pps, win, sel }: { pieces: Piece[]; pps: number; win: [number, number]; sel: Set<number> }) {
  return (
    <>
      {gapsOf(pieces)
        .filter((g) => g.end > win[0] && g.start < win[1])
        .map((g) => (
          <div
            key={`gap-${g.index}`}
            data-gap={g.index}
            className={`piece-gap ${sel.has(g.index) ? 'selected' : ''}`}
            style={{ transform: `translate3d(${g.start * pps}px,0,0)`, width: Math.max(2, (g.end - g.start) * pps) }}
            title={`Gap of ${(g.end - g.start).toFixed(2)} s (black picture, silence). Click it and press Delete to close it: the pieces after move left`}
          />
        ))}
    </>
  );
}

export const VideoLane = memo(function VideoLane({ pps, width, win }: { pps: number; width: number; win: [number, number] }) {
  const pieces = usePieces();
  const sel = useEditor((s) => s.selection);
  const id = useEditor((s) => s.projectId);
  const media = useEditor((s) => s.project?.media);
  const tl = useEditor((s) => s.project?.timeline);
  const recut = useEditor((s) => s.recutJob);
  const gest = usePieceGestures(pps, pieces, false);
  // frames inside the cut come from the cut's light playback copy (kept in the browser: no network), the source only
  // for the parts of a piece the cut does not have (measured on the VPS: grabbing every frame from the full-quality
  // source cost 31 requests, 30 of them cancelled, and 64 s before the filmstrip was complete)
  const src = useMemo(
    () => ({ cut: id ? api().mediaUrl(id, media?.cut) : null, source: id && media?.source ? api().mediaUrl(id, media.source) : null }),
    [id, media?.source, media?.cut],
  );
  const selSet = new Set(sel.filter(isPieceId).map(pieceIndex));
  const gapSel = new Set(sel.filter(isGapId).map(gapIndex));
  const suggested = pieces.filter((p) => p.suggested);
  if (!pieces.length) return null;
  const suggestedBtn = suggested.length ? (
    <button
      className="badge suggest-badge"
      title={`The analysis marked ${suggested.length} piece(s) as pauses or dead air (${suggested.reduce((a, p) => a + p.outEnd - p.outStart, 0).toFixed(1)} s). Nothing is removed until you click here or delete them yourself.`}
      onClick={(e) => {
        e.stopPropagation();
        removeSuggestedPieces();
      }}
    >
      Remove {suggested.length} suggested
    </button>
  ) : undefined;
  return (
    <div className="lane base-lane" data-lane="video" style={{ height: VIDEO_H, width }}>
      <TrackHeader
        lane="video"
        name="V1 Video"
        icon={<LaneIcon track="video" />}
        color={VIDEO_COLOR}
        kind="base"
        count={pieces.length}
        title="V1, the footage: drag a piece to reorder, its edges to trim (a gap stays; the ripple tool B closes up), Delete to lift (gap), Shift+Delete to ripple delete, S to split. Click a gap and press Delete to close it. Video rows (V2, V3...) above it draw on top of it"
        extra={recut ? <span className="badge recut-badge" title="The server is re-cutting the video to match">updating</span> : suggestedBtn}
      />
      <div className="lane-body" style={{ left: HEADER_W, width: width - HEADER_W }} {...gest}>
        <GapRegions pieces={pieces} pps={pps} win={win} sel={gapSel} />
        {pieces
          .filter((p) => p.outEnd > win[0] && p.outStart < win[1])
          .map((p) => {
            const w = Math.max(4, (p.outEnd - p.outStart) * pps);
            const isGhost = gest.ghost?.i === p.index;
            return (
              <div
                key={p.index}
                data-piece={p.index}
                className={`piece video ${p.suggested ? 'suggested' : ''} ${selSet.has(p.index) ? 'selected' : ''} ${isGhost ? 'dragging' : ''}`}
                style={{ transform: `translate3d(${p.outStart * pps + (isGhost ? gest.ghost!.dx : 0)}px,0,0)`, width: w }}
                title={`Video piece ${p.index + 1}
on the timeline ${p.outStart.toFixed(2)} - ${p.outEnd.toFixed(2)} s
from the file ${p.srcStart.toFixed(2)} - ${p.srcEnd.toFixed(2)} s (${(p.srcEnd - p.srcStart).toFixed(2)} s)${p.gapBefore ? `
${p.gapBefore.toFixed(2)} s gap before it` : ''}${p.suggested ? ` - suggested cut: ${p.note || 'pause'} (kept until you delete it)` : ''}`}
              >
                <Filmstrip piece={p} width={w} src={src} tl={tl} />
                <span className="piece-label">{p.index + 1}</span>
                <div className="clip-h l" data-edge="start" />
                <div className="clip-h r" data-edge="end" />
              </div>
            );
          })}
        {gest.ghost && pieces[gest.ghost.target] && (
          <div className="piece-drop" style={{ transform: `translate3d(${(gest.ghost.target > gest.ghost.i ? pieces[gest.ghost.target].outEnd : pieces[gest.ghost.target].outStart) * pps}px,0,0)` }} />
        )}
      </div>
    </div>
  );
});

export const VoiceLane = memo(function VoiceLane({ vp, pps, width, win, words, st }: { vp: Viewport; pps: number; width: number; win: [number, number]; words: Word[]; st: TrackState | undefined }) {
  const pieces = usePieces();
  const sel = useEditor((s) => s.selection);
  const id = useEditor((s) => s.projectId) ?? '';
  const media = useEditor((s) => s.project?.media);
  const tl = useEditor((s) => s.project?.timeline);
  const manual = useEditor((s) => s.unlinkedPieces);
  const gest = usePieceGestures(pps, pieces, true);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const cutUrl = id ? api().mediaUrl(id, media?.cut) : null;

  useEffect(() => {
    let on = true;
    loadPeaks(id, cutUrl).then((p) => on && setPeaks(p));
    return () => {
      on = false;
    };
  }, [id, cutUrl]);

  // waveform: per piece, the voice heard there (source time - offset), looked up in the current cut's peaks
  useEffect(() => {
    const cv = canvas.current;
    if (!cv) return;
    const starts = Float64Array.from(words, (w) => w.s);
    return vp.subscribe(({ scrollLeft, width: vw }) => {
      const w = Math.max(1, vw - HEADER_W);
      const h = VOICE_H;
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(h * dpr);
        cv.style.width = `${w}px`;
        cv.style.height = `${h}px`;
      }
      const g = cv.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const mid = h / 2 - 4;
      if (peaks) {
        g.fillStyle = st && st.muted ? 'rgba(160,160,170,0.5)' : 'rgba(120,220,140,0.85)';
        let k = 0;
        for (let x = 0; x < w; x++) {
          const t = (scrollLeft + x) / pps;
          while (k < pieces.length - 1 && t >= pieces[k].outEnd) k++;
          while (k > 0 && t < pieces[k].outStart) k--;
          const p = pieces[k];
          if (!p || t < p.outStart || t >= p.outEnd) continue;
          if (p.muteAudio) continue;
          const src = p.srcStart + (t - p.outStart) - p.audioOffset;
          const ct = srcToCut(tl, src);
          if (ct === null) continue;
          const a = Math.floor(ct * peaks.rate);
          const b = Math.max(a + 1, Math.floor((ct + 1 / pps) * peaks.rate));
          let m = 0;
          for (let i = a; i < b && i < peaks.peaks.length; i++) if (peaks.peaks[i] > m) m = peaks.peaks[i];
          const gain = Math.pow(10, p.gainDb / 40);
          const amp = Math.min(1, m * gain) * (mid - 3);
          g.fillRect(x, mid - amp, 1, Math.max(1, amp * 2));
        }
      }
      // word ticks (edit time)
      g.fillStyle = 'rgba(255,255,255,0.45)';
      const t0 = scrollLeft / pps;
      const t1 = (scrollLeft + w) / pps;
      for (let i = Math.max(0, lowerBound(starts, t0) - 1); i < words.length && words[i].s <= t1; i++) {
        g.fillRect(Math.round(words[i].s * pps - scrollLeft), h - 8, 1, 5);
      }
    });
  }, [vp, peaks, pieces, pps, tl, words, st]);

  const selSet = new Set(sel.filter(isPieceId).map(pieceIndex));
  const gapSel = new Set(sel.filter(isGapId).map(gapIndex));
  if (!pieces.length) return null;
  return (
    <div className={`lane base-lane voice ${st && st.muted ? 'lane-off' : ''}`} data-lane="voice" style={{ height: VOICE_H, width }}>
      <TrackHeader
        lane="voice"
        name="A1 Voice"
        icon={<LaneIcon track="voice" />}
        color={VOICE_COLOR}
        st={st}
        kind="audio"
        title="The voice under each video piece. Alt+click a piece to unlink it, then drag to fix sync"
      />
      <canvas ref={canvas} className="wave-canvas" />
      <div className="lane-body" style={{ left: HEADER_W, width: width - HEADER_W }} {...gest}>
        <GapRegions pieces={pieces} pps={pps} win={win} sel={gapSel} />
        {pieces
          .filter((p) => p.outEnd > win[0] && p.outStart < win[1])
          .map((p) => {
            const unl = manual.includes(p.index) || !!p.audioOffset;
            return (
              <div
                key={p.index}
                data-piece={p.index}
                className={`piece voice ${selSet.has(p.index) ? 'selected' : ''} ${unl ? 'unlinked' : ''} ${p.muteAudio ? 'muted' : ''}`}
                style={{ transform: `translate3d(${p.outStart * pps}px,0,0)`, width: Math.max(4, (p.outEnd - p.outStart) * pps) }}
                title={`Voice of piece ${p.index + 1}${unl ? ` (unlinked, offset ${p.audioOffset >= 0 ? '+' : ''}${p.audioOffset.toFixed(3)} s): drag to slide` : ': Alt+click to unlink'}${p.gainDb ? `, ${p.gainDb} dB` : ''}${p.muteAudio ? ', muted' : ''}`}
              >
                {unl && (
                  <span className="piece-flag">
                    <Link2Off size={11} /> {p.audioOffset >= 0 ? '+' : ''}
                    {p.audioOffset.toFixed(2)}s
                  </span>
                )}
                {p.muteAudio && (
                  <span className="piece-flag right">
                    <VolumeX size={11} />
                  </span>
                )}
                {!unl && <div className="clip-h l" data-edge="start" />}
                {!unl && <div className="clip-h r" data-edge="end" />}
              </div>
            );
          })}
      </div>
    </div>
  );
});

/** Music bed (plan.music) and automatic sound design (plan.sfx): one bar each, click to open their settings. */
export const BedLane = memo(function BedLane({ lane, pps, width, duration, st }: { lane: 'music' | 'sfx'; pps: number; width: number; duration: number; st: TrackState | undefined }) {
  const music = useEditor((s) => s.history.entries[s.history.index].doc.plan.music);
  const sfx = useEditor((s) => s.history.entries[s.history.index].doc.plan.sfx);
  const open = () => useUi.getState().set({ leftTab: 'audio' });
  const file = lane === 'music' ? (typeof music === 'object' && music ? music.file : typeof music === 'string' ? music : undefined) : undefined;
  const on = lane === 'music' ? !!file : sfx !== false;
  const label = lane === 'music' ? (file ? baseName(file) : 'No music - click to choose a track') : on ? 'Automatic sound design (whooshes, hits, pops)' : 'Sound design off - click to turn on';
  return (
    <div className={`lane bed-lane ${st && st.muted ? 'lane-off' : ''}`} data-lane={lane} style={{ height: BED_H, width }}>
      <TrackHeader lane={lane} name={lane === 'music' ? 'Music' : 'SFX'} icon={<LaneIcon track={lane} />} color={lane === 'music' ? '#e8a33d' : '#c58cff'} st={st} kind="audio" />
      <div className="lane-body" style={{ left: HEADER_W, width: width - HEADER_W }}>
        <button className={`bed ${on ? 'on' : 'off'} ${lane}`} style={{ width: on ? Math.max(40, duration * pps) : 260 }} onClick={open} title="Open the audio settings">
          <span className="ellipsis">{label}</span>
        </button>
      </div>
    </div>
  );
});
