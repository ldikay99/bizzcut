import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { capturePointer } from '../../lib/pointer';
import {
  Copy, Crosshair, Diamond, Eye, Magnet, Maximize2, Scissors, Trash2, ZoomIn, ZoomOut,
} from 'lucide-react';
import type { Plan, TrackId, TrackKind } from '../../api/types';
import type { LaneLayout } from '../../model/layout';
import { layoutLanes } from '../../model/layout';
import { addRow, defaultRow, deleteRow, nextRowId, rowById } from '../../model/rows';
import * as ops from '../../model/ops';
import { planEnd } from '../../model/plan';
import type { SnapTargets } from '../../model/snapping';
import { buildSnapTargets, snapMoveDelta, snapTime } from '../../model/snapping';
import { TRACK_BY_ID, canMoveToTrack, kindOf, trackForFx } from '../../model/tracks';
import * as A from '../../state/actions';
import { playback } from '../../state/playback';
import { getDoc, useEditor, usePlan, useWords } from '../../state/store';
import { DND_FX, DND_TEMPLATE } from '../left/EffectsLibrary';
import { DND_FX_PARAMS } from '../left/EmojiLibrary';
import { DND_ASSET } from '../../lib/uploads';
import { dropAsset } from '../left/mediaActions';
import { Lane, laneHeight } from './Lane';
import { Ruler } from './Ruler';
import { ContextMenu } from './ContextMenu';
import { BED_H, BedLane, VIDEO_H, VOICE_H, VideoLane, VoiceLane } from './BaseLanes';
import { KeyframeLanes, keysHeight } from './KeyframeLanes';
import { AddMenu } from './AddMenu';
import { AddRowMenu } from './AddRowMenu';
import { trackStates } from '../../model/trackState';
import { deleteRowWithClips, isBaseId, moveRowTo } from '../../state/pieces';
import { ConfirmDialog } from '../ConfirmDialog';
import type { RowUi } from './TrackHeader';
import { HEADER_W, LANE_PAD, ROW_H, RULER_H, Viewport, revealRowsScroll } from './viewport';
import { layoutEdl } from '../../model/edl';
import { clickSelect } from '../../state/selection';
import { razorAt, trackForwardAt, trimClipWithTool, useTool } from '../../state/tools';
import { ZOOM_FIT } from '../../hooks/useShortcuts';
import { ToolSwitcher } from './Tools';

const EMPTY: number[] = [];
const SNAP_PX = 8;
/** the top band of a group's first row: dropping (or dragging a clip) there makes a new row on top of the group */
const EDGE_PX = 7;
/** the strip under the last lane: dropping an effect there puts it on a new row */
const NEWROW_H = 26;
/** rows this far outside the view draw only their header */
const VMARGIN = 400;

interface LaneTop {
  track: TrackId;
  top: number;
  h: number;
  group: string;
  /** first row of its group */
  first: boolean;
}

/** where a drag is over: a row (or the top band of its group: `edge`), or the new-row strip at the bottom */
type Hit = { track: TrackId; group: string; edge: boolean } | { bottom: true };

type Gesture =
  | {
      kind: 'move';
      ids: string[];
      origin: Plan;
      x0: number;
      y0: number;
      key: string;
      moved: boolean;
      dup: boolean;
      clicked: string;
      fromTrack: TrackId | null;
      targets: SnapTargets | null;
      /** id the clips get while they are dragged over the new-row band of their group */
      newRow: TrackId | null;
    }
  | { kind: 'rowdrag'; id: TrackId; y0: number; moved: boolean; to: number; from: number }
  | { kind: 'trim'; id: string; edge: ops.Edge; origin: Plan; key: string; targets: SnapTargets | null; moved: boolean; mode?: 'ripple' | 'roll' }
  | { kind: 'pan'; x0: number; y0: number; sl: number; st: number }
  | { kind: 'marquee'; x0: number; y0: number; cx: number; additive: string[]; moved: boolean }
  | { kind: 'fade'; id: string; which: 'in' | 'out'; x0: number; f0: number; dur: number; key: string }
  | { kind: 'scrub'; targets: SnapTargets | null };

let gestureSeq = 0;

export function Timeline() {
  const plan = usePlan();
  const words = useWords();
  const pps = useEditor((s) => s.pxPerSec);
  const snapping = useEditor((s) => s.snapping);
  const selectionArr = useEditor((s) => s.selection);
  const duration = useEditor((s) => s.duration);
  const catalog = useEditor((s) => s.catalog);
  const fps = useEditor((s) => s.fps);
  const cuts = useEditor((s) => s.project?.timeline?.cuts) ?? EMPTY;

  const scrollRef = useRef<HTMLDivElement>(null);
  const playheadRef = useRef<HTMLDivElement>(null);
  /** the playhead's handle lives in the ruler (under the ruler's header corner, never over lane headers) */
  const knobRef = useRef<HTMLDivElement>(null);
  const snapLineRef = useRef<HTMLDivElement>(null);
  const marqueeRef = useRef<HTMLDivElement>(null);
  const loopRef = useRef<HTMLDivElement>(null);
  const vp = useRef(new Viewport()).current;
  const gesture = useRef<Gesture | null>(null);
  const zoomAnchor = useRef<{ t: number; px: number } | null>(null);
  const [win, setWin] = useState<[number, number]>([0, 120]);
  /** `row:<id>`, `edge:<group>` (a new row on top of the group) or `bottom` (the new-row strip) */
  const [drop, setDrop] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; piece?: number; gap?: number; row?: TrackId } | null>(null);
  const [renaming, setRenaming] = useState<TrackId | null>(null);
  const [confirmDel, setConfirmDel] = useState<TrackId | null>(null);
  const [follow, setFollow] = useState(true);
  const [vwin, setVwin] = useState<[number, number]>([0, 1600]);
  const rowLineRef = useRef<HTMLDivElement>(null);
  const razorLineRef = useRef<HTMLDivElement>(null);
  const tool = useTool((s) => s.tool);

  const selection = useMemo(() => new Set(selectionArr), [selectionArr]);
  const prevLanes = useRef<LaneLayout[] | undefined>(undefined);
  const lanes = useMemo(() => {
    const l = layoutLanes(plan, prevLanes.current);
    prevLanes.current = l;
    return l;
  }, [plan]);
  const rowUi = useMemo<RowUi>(
    () => ({
      menu: (row, x, y) => setMenu({ x, y, row }),
      rename: (row) => setRenaming(row),
      remove: (row) => {
        if (getDoc().plan.effects.some((c) => c.track === row)) setConfirmDel(row);
        else deleteRowWithClips(row);
      },
    }),
    [],
  );
  const tstates = useMemo(() => trackStates(plan), [plan]);
  const hasEdl = useEditor((s) => !!s.history.entries[s.history.index].doc.edl?.segments.length);
  const keysOpen = useEditor((s) => s.keysOpen);
  // the keyframe section shows the single selected clip
  const kfClip = selectionArr.length === 1 && !isBaseId(selectionArr[0]) ? plan.effects.find((c) => c.id === selectionArr[0]) ?? null : null;
  const kfH = keysHeight(kfClip, kfClip ? catalog.get(kfClip.fx) : undefined, keysOpen);
  const pictureLanes = useMemo(() => lanes.filter((l) => l.row.group !== 'audio' && l.row.group !== 'video'), [lanes]);
  const videoLanes = useMemo(() => lanes.filter((l) => l.row.group === 'video'), [lanes]);
  const audioLanes = useMemo(() => lanes.filter((l) => l.row.group === 'audio'), [lanes]);
  const total = Math.max(duration, planEnd(plan));
  const contentW = HEADER_W + total * pps + 240;
  // vertical layout, top to bottom: picture rows (camera, layers, transitions, grade), keyframes, video rows (V2...),
  // Video (V1), Voice, audio rows, Music, SFX, the new-row strip
  const laneTops = useMemo(() => {
    const tops: LaneTop[] = [];
    let y = RULER_H;
    const put = (l: LaneLayout) => {
      const h = laneHeight(l.rowCount);
      const prev = tops[tops.length - 1];
      tops.push({ track: l.track, top: y, h, group: l.row.group, first: !prev || prev.group !== l.row.group || prev.top + prev.h !== y });
      y += h;
    };
    pictureLanes.forEach(put);
    y += kfH;
    videoLanes.forEach(put);
    const baseTop = y;
    if (hasEdl) y += VIDEO_H + VOICE_H;
    audioLanes.forEach(put);
    y += BED_H * 2;
    const dropTop = y;
    y += NEWROW_H;
    return { tops, height: y, dropTop, baseTop };
  }, [pictureLanes, videoLanes, audioLanes, kfH, hasEdl]);
  /** per row: its place in its group, whether it shares a stacking position with a neighbour */
  const rowInfo = useMemo(() => {
    const m = new Map<TrackId, { index: number; size: number; tied: boolean }>();
    const by = new Map<string, LaneLayout[]>();
    for (const l of lanes) by.set(l.row.group, [...(by.get(l.row.group) ?? []), l]);
    for (const list of by.values()) {
      list.forEach((l, i) => {
        const near = [list[i - 1], list[i + 1]].filter(Boolean);
        const tied = l.row.group !== 'audio' && near.some((o) => o.row.order === l.row.order);
        m.set(l.track, { index: i, size: list.length, tied });
      });
    }
    return m;
  }, [lanes]);

  // ---------- viewport ----------
  const updateWin = useCallback(() => {
    const [t0, t1] = vp.range();
    const span = Math.max(2, t1 - t0);
    const q0 = Math.max(0, Math.floor(t0 / span) * span - span);
    const q1 = q0 + span * 3;
    setWin((w) => (w[0] === q0 && w[1] === q1 ? w : [q0, q1]));
  }, [vp]);

  // rows far outside the view draw only their header; quantised so scrolling only re-renders past a block
  const updateVwin = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const q = Math.floor(el.scrollTop / 200) * 200;
    const next: [number, number] = [q - VMARGIN, q + el.clientHeight + 200 + VMARGIN];
    setVwin((w) => (w[0] === next[0] && w[1] === next[1] ? w : next));
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      vp.set({ width: e.contentRect.width, height: e.contentRect.height });
      updateWin();
      updateVwin();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [vp, updateWin, updateVwin]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const a = zoomAnchor.current;
    if (a) {
      el.scrollLeft = Math.max(0, a.t * pps - a.px);
      zoomAnchor.current = null;
    }
    vp.set({ pps, scrollLeft: el.scrollLeft });
    updateWin();
  }, [pps, vp, updateWin]);

  // the video rows (V2... and V1) show without scrolling when a project opens and when a media clip is added; a
  // timeline the user already scrolled keeps its place on open
  const mediaClips = plan.effects.filter((c) => c.fx === 'media').length;
  const revealed = useRef(-1);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const count = videoLanes.length;
    const prev = revealed.current;
    revealed.current = count === 0 ? 0 : count + mediaClips;
    if (!el || count === 0) return;
    if (prev === -1 ? el.scrollTop > 0 : revealed.current <= prev) return;
    const tops = laneTops.tops.filter((t) => t.group === 'video');
    const top = Math.min(...tops.map((t) => t.top));
    const bottom = hasEdl ? laneTops.baseTop + VIDEO_H : Math.max(...tops.map((t) => t.top + t.h));
    const y = revealRowsScroll(el.scrollTop, el.clientHeight, top, bottom);
    if (y !== null) el.scrollTop = y;
  }, [videoLanes.length, mediaClips, laneTops, hasEdl]);

  const onScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    vp.set({ scrollLeft: el.scrollLeft, scrollTop: el.scrollTop });
    updateWin();
    updateVwin();
  };

  const zoomTo = useCallback(
    (next: number, anchorClientX?: number) => {
      const el = scrollRef.current;
      if (!el) return;
      const { scrollLeft, width } = vp.st;
      const cur = vp.st.pps;
      let px: number;
      let t: number;
      if (anchorClientX !== undefined) {
        px = anchorClientX - el.getBoundingClientRect().left - HEADER_W;
        t = (scrollLeft + px) / cur;
      } else {
        const ph = playback.time * cur - scrollLeft;
        const visible = ph >= 0 && ph <= width - HEADER_W;
        px = visible ? ph : (width - HEADER_W) / 2;
        t = visible ? playback.time : (scrollLeft + px) / cur;
      }
      zoomAnchor.current = { t, px };
      A.setZoom(next);
    },
    [vp],
  );

  const fit = () => {
    const w = vp.st.width - HEADER_W - 40;
    zoomAnchor.current = { t: 0, px: 0 };
    A.setZoom(w / Math.max(1, total));
  };

  // a tapped backslash: zoom to fit
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useEffect(() => {
    const on = () => fitRef.current();
    window.addEventListener(ZOOM_FIT, on);
    return () => window.removeEventListener(ZOOM_FIT, on);
  }, []);

  // ctrl + wheel zoom (non-passive listener)
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const on = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      const f = Math.exp(-e.deltaY * 0.0022);
      zoomTo(useEditor.getState().pxPerSec * f, e.clientX);
    };
    el.addEventListener('wheel', on, { passive: false });
    return () => el.removeEventListener('wheel', on);
  }, [zoomTo]);

  // ---------- playhead (rAF, transform only) ----------
  useEffect(() => {
    const ph = playheadRef.current;
    const knob = knobRef.current;
    const el = scrollRef.current;
    if (!ph || !el) return;
    return playback.onTime((t) => {
      const x = t * pps;
      ph.style.transform = `translate3d(${x}px,0,0)`;
      if (knob) knob.style.transform = `translate3d(${HEADER_W + x}px,0,0)`;
      if (follow && playback.playing) {
        const { scrollLeft, width } = vp.st;
        const w = width - HEADER_W;
        if (x > scrollLeft + w - 30 || x < scrollLeft) {
          el.scrollLeft = Math.max(0, x - w * 0.1);
        }
      }
    });
  }, [pps, follow, vp]);

  // loop shading
  useEffect(() => {
    const el = loopRef.current;
    if (!el) return;
    return playback.onState((s) => {
      const on = s.loopOut > s.loopIn && (s.loop || s.loopIn > 0 || s.loopOut < playback.duration);
      el.style.display = on ? 'block' : 'none';
      el.style.left = `${HEADER_W + s.loopIn * pps}px`;
      el.style.width = `${(s.loopOut - s.loopIn) * pps}px`;
      el.classList.toggle('active', s.loop);
    });
  }, [pps]);

  // ---------- geometry ----------
  // Container geometry is measured once when a gesture starts (layout is clean then); moves only use the
  // cached rect and the viewport's scroll offsets, so a drag never forces a synchronous layout.
  const geo = useRef({ left: 0, top: 0, right: 0 });
  const measure = () => {
    const el = scrollRef.current!;
    const r = el.getBoundingClientRect();
    geo.current = { left: r.left, top: r.top, right: r.right };
    vp.st.scrollLeft = el.scrollLeft;
    vp.st.scrollTop = el.scrollTop;
  };
  const timeAt = (clientX: number) => (clientX - geo.current.left + vp.st.scrollLeft - HEADER_W) / vp.st.pps;
  const hitAt = (clientY: number): Hit | null => {
    const y = clientY - geo.current.top + vp.st.scrollTop;
    if (y >= laneTops.dropTop) return { bottom: true };
    const l = laneTops.tops.find((x) => y >= x.top && y < x.top + x.h);
    if (!l) return null;
    return { track: l.track, group: l.group, edge: l.first && y < l.top + EDGE_PX && l.group !== 'transitions' };
  };
  const showRowLine = (y: number | null, label = '') => {
    const el = rowLineRef.current;
    if (!el) return;
    if (y === null) el.style.display = 'none';
    else {
      el.style.display = 'block';
      el.style.transform = `translate3d(0,${y - 1}px,0)`;
      el.dataset.label = label;
    }
  };
  /** the top of a group's first row (where a new row of that group appears) */
  const groupTop = (group: string) => laneTops.tops.find((l) => l.group === group)?.top ?? null;
  const targetsFor = (exclude: Set<string>, kinds?: { playhead?: boolean }) => {
    const s = useEditor.getState();
    if (!s.snapping) return null;
    return buildSnapTargets({
      playhead: kinds?.playhead === false ? null : playback.time,
      clips: getDoc().plan.effects,
      exclude,
      cuts: s.project?.timeline?.cuts ?? [],
      words: getDoc().words,
      loop: playback.st.loop ? { in: playback.st.loopIn, out: playback.st.loopOut } : null,
      kinds: s.snapKinds,
    });
  };
  const showSnap = (t: number | null) => {
    const el = snapLineRef.current;
    if (!el) return;
    if (t === null) el.style.display = 'none';
    else {
      el.style.display = 'block';
      el.style.transform = `translate3d(${HEADER_W + t * vp.st.pps}px,0,0)`;
    }
  };

  // ---------- gestures ----------
  const lastMove = useRef<PointerEvent | React.PointerEvent | null>(null);
  const edgeRaf = useRef(0);

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    setMenu(null);
    measure();
    const target = e.target as HTMLElement;
    const el = scrollRef.current!;
    const head = target.closest<HTMLElement>('.row-head');
    if (head && !target.closest('button, input, .lane-gain')) {
      // dragging a row header reorders the rows of its group
      const id = head.dataset.row!;
      const info = rowInfo.get(id);
      if (info && info.size > 1) {
        gesture.current = { kind: 'rowdrag', id, y0: e.clientY, moved: false, to: info.index, from: info.index };
        capturePointer(el, e.pointerId);
      }
      return;
    }
    if (target.closest('.lane-head') && !target.closest('.ruler')) return;
    if (target.closest('.ruler')) {
      playback.pause();
      const g: Gesture = { kind: 'scrub', targets: targetsFor(new Set(), { playhead: false }) };
      gesture.current = g;
      const s = snapTime(g.targets, timeAt(e.clientX), SNAP_PX / pps);
      playback.seek(Math.max(0, s.t));
      showSnap(s.hit ? s.hit.t : null);
      capturePointer(el, e.pointerId);
      return;
    }
    const clipEl = target.closest<HTMLElement>('[data-clip]');
    const sel = useEditor.getState().selection;
    const tool = useTool.getState();
    if (tool.tool === 'hand') {
      gesture.current = { kind: 'pan', x0: e.clientX, y0: e.clientY, sl: el.scrollLeft, st: el.scrollTop };
      capturePointer(el, e.pointerId);
      return;
    }
    if (tool.tool === 'zoom') {
      zoomTo(pps * (e.altKey ? 1 / 1.6 : 1.6), e.clientX);
      return;
    }
    if (tool.tool === 'razor' || tool.tool === 'forward') {
      const pieceEl = target.closest<HTMLElement>('[data-piece]');
      const inBase = !!target.closest('[data-lane="video"], [data-lane="voice"]');
      if (tool.tool === 'razor') {
        const t = snapTime(e.ctrlKey || e.metaKey ? null : targetsFor(new Set()), Math.max(0, timeAt(e.clientX)), SNAP_PX / pps).t;
        razorAt(t, { clip: clipEl?.dataset.clip, piece: pieceEl ? Number(pieceEl.dataset.piece) : undefined }, e.shiftKey);
      } else {
        const hit = hitAt(e.clientY);
        const row = tool.allRows || e.shiftKey ? null : inBase ? 'pieces' : hit && 'track' in hit ? hit.track : null;
        trackForwardAt(Math.max(0, timeAt(e.clientX)), row);
      }
      return;
    }
    if (clipEl) {
      const id = clipEl.dataset.clip!;
      if (e.ctrlKey || e.metaKey) {
        clickSelect(id, { ctrl: true });
        return;
      }
      const ids = clickSelect(id, { shift: e.shiftKey }).filter((x) => !isBaseId(x));
      const origin = getDoc().plan;
      const clip = origin.effects.find((c) => c.id === id);
      if (clip && tstates[clip.track]?.locked) return; // locked lane: select only
      const edge = target.dataset.edge as ops.Edge | undefined;
      const fade = target.dataset.fade as 'in' | 'out' | undefined;
      const key = `g${++gestureSeq}`;
      if (fade && clip) {
        gesture.current = { kind: 'fade', id, which: fade, x0: e.clientX, f0: Number(fade === 'in' ? clip.fade_in ?? 0 : clip.fade_out ?? 0) || 0, dur: clip.end - clip.start, key };
        capturePointer(el, e.pointerId);
        return;
      }
      const mode = tool.tool === 'ripple' || tool.tool === 'roll' ? tool.tool : undefined;
      if (edge) gesture.current = { kind: 'trim', id, edge, origin, key, targets: null, moved: false, mode };
      else {
        const clips = origin.effects.filter((c) => ids.includes(c.id));
        const fromTrack = clips.every((c) => c.track === clips[0]?.track) ? clips[0]?.track ?? null : null;
        gesture.current = { kind: 'move', ids, origin, x0: e.clientX, y0: e.clientY, key, moved: false, dup: e.altKey, clicked: id, fromTrack, targets: null, newRow: null };
      }
      capturePointer(el, e.pointerId);
      return;
    }
    if (target.closest('.lane, .lanes-bg')) {
      gesture.current = {
        kind: 'marquee',
        x0: e.clientX - geo.current.left + vp.st.scrollLeft,
        y0: e.clientY - geo.current.top + vp.st.scrollTop,
        cx: e.clientX,
        additive: e.shiftKey || e.ctrlKey || e.metaKey ? sel : [],
        moved: false,
      };
      capturePointer(el, e.pointerId);
    }
  };

  const handleMove = (e: { clientX: number; clientY: number; ctrlKey: boolean; metaKey: boolean }) => {
    const g = gesture.current;
    if (!g) return;
    const ctx = A.opsCtx();
    const noSnap = e.ctrlKey || e.metaKey;
    const thr = SNAP_PX / vp.st.pps;
    if (g.kind === 'pan') {
      const el = scrollRef.current;
      if (el) {
        el.scrollLeft = Math.max(0, g.sl - (e.clientX - g.x0));
        el.scrollTop = Math.max(0, g.st - (e.clientY - g.y0));
      }
      return;
    }
    if (g.kind === 'scrub') {
      const s = snapTime(noSnap ? null : g.targets, timeAt(e.clientX), thr);
      playback.seek(Math.max(0, s.t));
      showSnap(s.hit ? s.hit.t : null);
      return;
    }
    if (g.kind === 'move') {
      const dx = e.clientX - g.x0;
      const dy = e.clientY - g.y0;
      if (!g.moved && Math.abs(dx) < 3 && Math.abs(dy) < 4) return;
      if (!g.moved) {
        g.moved = true;
        if (g.dup) {
          const d = ops.duplicateClips(g.origin, g.ids);
          g.origin = d.plan;
          g.ids = d.ids;
          A.select(d.ids);
        }
        g.targets = targetsFor(new Set(g.ids));
      }
      const moving = g.origin.effects.filter((c) => g.ids.includes(c.id));
      const s0 = Math.min(...moving.map((c) => c.start));
      const e0 = Math.max(...moving.map((c) => c.end));
      const snap = snapMoveDelta(noSnap ? null : g.targets, s0, e0, dx / vp.st.pps, thr);
      const hit = hitAt(e.clientY);
      const fromKind = g.fromTrack ? kindOf(g.fromTrack) : null;
      // dragged up onto the top band of its own group: onto a new row of the clips' kind, on top of the group (a clip
      // grabbed near its top edge and moved sideways stays on its row)
      const toNew =
        !!fromKind && dy < -3 && !!hit && 'track' in hit && hit.edge && hit.group === TRACK_BY_ID[fromKind].group && TRACK_BY_ID[fromKind].multi;
      const lane = hit && 'track' in hit ? hit.track : null;
      if (toNew && !g.newRow) g.newRow = nextRowId(g.origin, fromKind!);
      const targetTrack = toNew ? g.newRow : g.fromTrack && lane && lane !== g.fromTrack && canMoveToTrack(g.fromTrack, lane) ? lane : null;
      setDrop(toNew ? `edge:${(hit as { group: string }).group}` : targetTrack ? `row:${targetTrack}` : null);
      const origin = toNew ? addRow(g.origin, fromKind!, { id: g.newRow! }).plan : g.origin;
      const r = ops.moveClips(origin, g.ids, snap.delta, ctx, { targetTrack, quantize: !snap.hit });
      if (!r.ok) return;
      const who = A.clipsLabel(g.ids);
      const first = r.plan.effects.find((c) => c.id === g.ids[0]);
      const label = g.dup
        ? `Duplicated ${who} to ${A.describe.secs(first?.start ?? 0)}`
        : r.track
          ? toNew
            ? `Moved ${who} to a new row ${rowById(origin, r.track)?.name ?? ''}`
            : `Moved ${who} to row ${rowById(r.plan, r.track)?.name ?? r.track}`
          : g.ids.length > 1
            ? `Moved ${who} by ${A.describe.secs(r.delta)}`
            : `Moved ${who} to ${A.describe.secs(first?.start ?? 0)}`;
      const made = g.newRow;
      // apply only the moved clips onto the current plan: an external change during the drag is kept. The new row
      // exists while the clips are on it: leaving the band takes it away again (all one undo step)
      A.commitPlan(
        (cur) => {
          let p = cur;
          const has = !!made && !!p.tracks?.[made];
          if (made && r.track === made && !has) p = addRow(p, fromKind!, { id: made }).plan;
          p = ops.applyClips(p, r.plan, g.ids, g.dup ? g.ids : []);
          if (made && r.track !== made && has && !p.effects.some((c) => c.track === made)) p = deleteRow(p, made);
          return p;
        },
        label,
        { coalesce: g.key, select: g.ids },
      );
      showSnap(snap.hit && Math.abs(r.delta - snap.delta) < 1e-4 ? snap.hit.t : null);
      const gt = toNew ? groupTop((hit as { group: string }).group) : null;
      showRowLine(gt, 'New row');
      return;
    }
    if (g.kind === 'rowdrag') {
      if (!g.moved && Math.abs(e.clientY - g.y0) < 4) return;
      g.moved = true;
      const row = lanes.find((l) => l.track === g.id)?.row;
      if (!row) return;
      const group = laneTops.tops.filter((l) => l.group === row.group);
      const y = e.clientY - geo.current.top + vp.st.scrollTop;
      // insertion slot: before the first row whose middle is below the pointer
      let slot = group.findIndex((l) => y < l.top + l.h / 2);
      if (slot < 0) slot = group.length;
      g.to = slot > g.from ? slot - 1 : slot;
      const lineY = slot < group.length ? group[slot].top : group[group.length - 1].top + group[group.length - 1].h;
      showRowLine(g.to === g.from ? null : lineY, '');
      return;
    }
    if (g.kind === 'trim') {
      if (!g.moved) {
        g.moved = true;
        g.targets = targetsFor(new Set([g.id]));
        // a trimmed clip may snap to its own other edge? no: exclude it, but keep other clips
      }
      const s = snapTime(noSnap ? null : g.targets, timeAt(e.clientX), thr);
      if (g.mode) {
        trimClipWithTool(g.origin, g.id, g.edge, s.t, g.mode, g.key);
        showSnap(s.hit ? s.hit.t : null);
        return;
      }
      const p = ops.trimClip(g.origin, g.id, g.edge, s.t, ctx);
      const tc = p.effects.find((x) => x.id === g.id);
      const tl = `Trimmed ${A.clipsLabel([g.id])} ${g.edge === 'start' ? 'start' : 'end'} to ${A.describe.secs(g.edge === 'start' ? tc?.start ?? 0 : tc?.end ?? 0)}`;
      A.commitPlan((cur) => ops.applyClips(cur, p, [g.id]), tl, { coalesce: g.key });
      const c = p.effects.find((x) => x.id === g.id);
      showSnap(s.hit && c && Math.abs((g.edge === 'start' ? c.start : c.end) - s.hit.t) < 1e-3 ? s.hit.t : null);
      return;
    }
    if (g.kind === 'fade') {
      const d = (e.clientX - g.x0) / vp.st.pps;
      const v = Math.round(Math.max(0, Math.min(g.dur, g.f0 + (g.which === 'in' ? d : -d))) * 100) / 100;
      const k = g.which === 'in' ? 'fade_in' : 'fade_out';
      A.commitPlan((p) => ops.updateClip(p, g.id, { [k]: v || undefined }), `Set the fade ${g.which} of ${A.clipsLabel([g.id])} to ${v.toFixed(2)} s`, { coalesce: g.key });
      return;
    }
    if (g.kind === 'marquee') {
      const x = e.clientX - geo.current.left + vp.st.scrollLeft;
      const y = e.clientY - geo.current.top + vp.st.scrollTop;
      if (!g.moved && Math.abs(x - g.x0) < 4 && Math.abs(y - g.y0) < 4) return;
      g.moved = true;
      const x0 = Math.min(x, g.x0);
      const x1 = Math.max(x, g.x0);
      const y0 = Math.min(y, g.y0);
      const y1 = Math.max(y, g.y0);
      const m = marqueeRef.current;
      if (m) {
        m.style.display = 'block';
        m.style.transform = `translate3d(${x0}px,${y0}px,0)`;
        m.style.width = `${x1 - x0}px`;
        m.style.height = `${y1 - y0}px`;
      }
      const t0 = (x0 - HEADER_W) / vp.st.pps;
      const t1 = (x1 - HEADER_W) / vp.st.pps;
      const hits: string[] = [];
      lanes.forEach((l) => {
        const lt = laneTops.tops.find((t) => t.track === l.track);
        if (!lt) return;
        const top = lt.top + LANE_PAD;
        for (const c of l.clips) {
          if (c.end < t0 || c.start > t1) continue;
          const cy0 = top + (l.rows.get(c.id) ?? 0) * ROW_H;
          if (cy0 + ROW_H < y0 || cy0 > y1) continue;
          hits.push(c.id);
        }
      });
      // the footage pieces (Video and Voice lanes) are selectable in the same box
      const edl = getDoc().edl;
      if (hasEdl && edl && y1 >= laneTops.baseTop && y0 <= laneTops.baseTop + VIDEO_H + VOICE_H) {
        for (const p of layoutEdl(edl, useEditor.getState().fps)) if (p.outEnd > t0 && p.outStart < t1) hits.push(`piece:${p.index}`);
      }
      A.select([...new Set([...g.additive, ...hits])]);
    }
  };

  const edgeLoop = () => {
    const el = scrollRef.current;
    const ev = lastMove.current;
    const g = gesture.current;
    if (!el || !ev || !g || g.kind === 'scrub' || g.kind === 'rowdrag' || g.kind === 'pan') {
      edgeRaf.current = 0;
      return;
    }
    const r = geo.current;
    const left = r.left + HEADER_W;
    let v = 0;
    if (ev.clientX > r.right - 40) v = Math.min(30, (ev.clientX - (r.right - 40)) / 2);
    else if (ev.clientX < left + 30) v = -Math.min(30, (left + 30 - ev.clientX) / 2);
    if (v === 0) {
      edgeRaf.current = 0;
      return;
    }
    const next = Math.max(0, vp.st.scrollLeft + v);
    el.scrollLeft = next;
    vp.st.scrollLeft = next;
    handleMove(ev);
    edgeRaf.current = requestAnimationFrame(edgeLoop);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!gesture.current) {
      razorHover(e);
      return;
    }
    lastMove.current = e;
    handleMove(e);
    if (!edgeRaf.current) edgeRaf.current = requestAnimationFrame(edgeLoop);
  };

  /** the razor's cut line follows the mouse (snapped like the cut will be) */
  const hoverTargets = useRef<{ at: number; t: SnapTargets | null }>({ at: 0, t: null });
  const razorHover = (e: React.PointerEvent) => {
    const line = razorLineRef.current;
    if (!line) return;
    const over = useTool.getState().tool === 'razor' && !!(e.target as HTMLElement).closest('.lane-body, .lanes-bg');
    if (!over) {
      line.style.display = 'none';
      return;
    }
    measure();
    const now = performance.now();
    if (now - hoverTargets.current.at > 400) hoverTargets.current = { at: now, t: targetsFor(new Set()) };
    const s = snapTime(e.ctrlKey || e.metaKey ? null : hoverTargets.current.t, Math.max(0, timeAt(e.clientX)), SNAP_PX / vp.st.pps);
    line.style.display = 'block';
    line.style.transform = `translate3d(${HEADER_W + s.t * vp.st.pps}px,0,0)`;
    line.classList.toggle('snapped', !!s.hit);
  };

  const endGesture = (e: React.PointerEvent) => {
    const g = gesture.current;
    gesture.current = null;
    cancelAnimationFrame(edgeRaf.current);
    edgeRaf.current = 0;
    showSnap(null);
    showRowLine(null);
    setDrop(null);
    if (marqueeRef.current) marqueeRef.current.style.display = 'none';
    if (!g) return;
    if (g.kind === 'rowdrag') {
      if (g.moved && g.to !== g.from) moveRowTo(g.id, g.to);
      return;
    }
    if (g.kind === 'move' && !g.moved && !e.shiftKey && useEditor.getState().selection.length > 1) A.select([g.clicked]);
    if (g.kind === 'marquee' && !g.moved) {
      if (!g.additive.length) A.clearSelection();
      playback.pause();
      playback.seek(Math.max(0, timeAt(g.cx)));
    }
    A.sealHistory();
  };

  // ---------- drag & drop from the library ----------
  const onDragOver = (e: React.DragEvent) => {
    const types = e.dataTransfer.types;
    if (!types.includes(DND_FX) && !types.includes(DND_TEMPLATE) && !types.includes(DND_ASSET)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
    measure();
    // the effect being dragged is not readable before the drop: show rows, the top bands and the new-row strip
    const hit = hitAt(e.clientY);
    const key = !hit ? null : 'bottom' in hit ? 'bottom' : hit.edge && types.includes(DND_FX) ? `edge:${hit.group}` : `row:${hit.track}`;
    if (key !== drop) {
      setDrop(key);
      showRowLine(key?.startsWith('edge:') ? groupTop(key.slice(5)) : null, 'New row');
    }
  };
  /** where a dropped effect goes: the row under the pointer when it takes that kind; a new row on the top band of
   *  its group or on the strip under the last lane (a busy row also sends it to a free row above, else a new one) */
  const dropPlace = (fx: string, hit: Hit | null): { track?: TrackId; newRow?: boolean } => {
    const kind: TrackKind = trackForFx(fx, catalog);
    if (!hit) return {};
    if ('bottom' in hit) return { newRow: true };
    if (hit.edge && hit.group === TRACK_BY_ID[kind].group) return { newRow: true };
    return canMoveToTrack(defaultRow(getDoc().plan, kind), hit.track) ? { track: hit.track } : {};
  };
  const onDrop = (e: React.DragEvent) => {
    const fx = e.dataTransfer.getData(DND_FX);
    const tpl = e.dataTransfer.getData(DND_TEMPLATE);
    const asset = e.dataTransfer.getData(DND_ASSET);
    setDrop(null);
    showRowLine(null);
    if (!fx && !tpl && !asset) return;
    e.preventDefault();
    measure();
    const t = snapTime(targetsFor(new Set()), Math.max(0, timeAt(e.clientX)), SNAP_PX / pps).t;
    if (asset) return void dropAsset(asset, t, dropPlace('media', hitAt(e.clientY)));
    if (tpl) {
      const template = useEditor.getState().templates.find((x) => x.name === tpl);
      if (template) A.insertTemplate(template, t);
      return;
    }
    // a library drag may carry the clip's params (an emoji: its name and style)
    let params: Record<string, string> | undefined;
    try {
      const raw = e.dataTransfer.getData(DND_FX_PARAMS);
      if (raw) params = JSON.parse(raw) as Record<string, string>;
    } catch {
      params = undefined;
    }
    A.addEffect(fx, t, { ...dropPlace(fx, hitAt(e.clientY)), ...(params ? { params } : {}) });
  };

  const onContextMenu = (e: React.MouseEvent) => {
    const gapEl = (e.target as HTMLElement).closest<HTMLElement>('[data-gap]');
    if (gapEl) {
      e.preventDefault();
      const i = Number(gapEl.dataset.gap);
      A.select([`gap:${i}`]);
      setMenu({ x: e.clientX, y: e.clientY, gap: i });
      return;
    }
    const pieceEl = (e.target as HTMLElement).closest<HTMLElement>('[data-piece]');
    if (pieceEl) {
      e.preventDefault();
      const i = Number(pieceEl.dataset.piece);
      if (!useEditor.getState().selection.includes(`piece:${i}`)) A.select([`piece:${i}`]);
      setMenu({ x: e.clientX, y: e.clientY, piece: i });
      return;
    }
    const clipEl = (e.target as HTMLElement).closest<HTMLElement>('[data-clip]');
    if (!clipEl) return;
    e.preventDefault();
    const id = clipEl.dataset.clip!;
    if (!useEditor.getState().selection.includes(id)) A.select([id]);
    setMenu({ x: e.clientX, y: e.clientY });
  };

  const laneEl = (l: LaneLayout) => {
    const info = rowInfo.get(l.track);
    const lt = laneTops.tops.find((x) => x.track === l.track);
    const offscreen = !!lt && (lt.top + lt.h < vwin[0] || lt.top > vwin[1]);
    return (
      <Lane
        key={l.track}
        lane={l}
        pps={pps}
        win={win}
        selection={selection}
        catalog={catalog}
        width={contentW}
        dropTarget={drop === `row:${l.track}`}
        st={tstates[l.track]}
        index={info?.index ?? 0}
        groupSize={info?.size ?? 1}
        ui={rowUi}
        renaming={renaming === l.track}
        tied={!!info?.tied}
        groupStart={!!lt?.first && lt.top > RULER_H}
        offscreen={offscreen}
      />
    );
  };

  // visible cut lines
  const visibleCuts = useMemo(() => cuts.filter((c) => c >= win[0] && c <= win[1]), [cuts, win]);
  const logZoom = Math.log(pps);

  return (
    <section className="timeline panel">
      <div className="tl-toolbar">
        <AddMenu />
        <div className="sep" />
        <ToolSwitcher />
        <div className="sep" />
        <button className="icon-btn" title="Split at the playhead: the selection, or everything under it (S / Ctrl+K)" onClick={A.splitAtPlayhead}>
          <Scissors size={15} />
        </button>
        <button className="icon-btn" title="Duplicate (Ctrl+D)" onClick={A.duplicateSelected} disabled={!selectionArr.length}>
          <Copy size={15} />
        </button>
        <button className="icon-btn" title="Enable / disable (E)" onClick={A.toggleEnabledSelected} disabled={!selectionArr.length}>
          <Eye size={15} />
        </button>
        <button className="icon-btn" title="Delete the selection (Del). Shift+Del: ripple delete" onClick={(e) => (e.shiftKey ? A.rippleDeleteSelected() : A.deleteSelected())} disabled={!selectionArr.length}>
          <Trash2 size={15} />
        </button>
        <div className="sep" />
        <button
          className={`icon-btn ${snapping ? 'on' : ''}`}
          title={`Snapping ${snapping ? 'on' : 'off'} (Shift+S) - playhead, clip edges, cuts, words. Hold Ctrl while dragging to bypass.`}
          onClick={() => useEditor.setState({ snapping: !snapping })}
        >
          <Magnet size={15} />
        </button>
        <SnapKinds />
        <button
          className={`icon-btn ${keysOpen ? 'on' : ''}`}
          title="Show the keyframes of the selected clip (opacity and every numeric setting)"
          onClick={() => useEditor.setState({ keysOpen: !keysOpen })}
        >
          <Diamond size={14} />
        </button>
        <button className={`icon-btn ${follow ? 'on' : ''}`} title="Follow playhead while playing" onClick={() => setFollow(!follow)}>
          <Crosshair size={15} />
        </button>
        <span className="muted small tl-sel">{selectionArr.length ? `${selectionArr.length} selected` : `${plan.effects.length} clips`}</span>
        <div className="grow" />
        <button className="icon-btn" title="Zoom out (-)" onClick={() => zoomTo(pps / 1.4)}>
          <ZoomOut size={15} />
        </button>
        <input
          type="range"
          className="slider zoom-slider"
          min={Math.log(2)}
          max={Math.log(800)}
          step={0.01}
          value={logZoom}
          onChange={(e) => zoomTo(Math.exp(Number(e.target.value)))}
          aria-label="Zoom"
        />
        <button className="icon-btn" title="Zoom in (+)" onClick={() => zoomTo(pps * 1.4)}>
          <ZoomIn size={15} />
        </button>
        <button className="icon-btn" title={`Fit the whole timeline (${String.fromCharCode(92)})`} onClick={fit}>
          <Maximize2 size={15} />
        </button>
      </div>
      <div
        className="tl-scroll"
        data-tool={tool}
        ref={scrollRef}
        onPointerLeave={() => {
          if (razorLineRef.current) razorLineRef.current.style.display = 'none';
        }}
        onScroll={onScroll}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endGesture}
        onPointerCancel={endGesture}
        onDragOver={onDragOver}
        onDragLeave={(e) => {
          if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
          setDrop(null);
          showRowLine(null);
        }}
        onDrop={onDrop}
        onContextMenu={onContextMenu}
      >
        <div className="tl-content" style={{ width: contentW, height: laneTops.height }}>
          <div className="ruler" style={{ width: contentW, height: RULER_H }}>
            <div className="lane-head ruler-head">
              <AddRowMenu />
              <span className="muted small ruler-pps">{Math.round(pps)} px/s</span>
            </div>
            <Ruler vp={vp} cuts={cuts} fps={fps} />
            <div ref={knobRef} className="playhead-knob" aria-hidden />
          </div>
          {pictureLanes.map(laneEl)}
          {kfClip && <KeyframeLanes clip={kfClip} spec={catalog.get(kfClip.fx)} pps={pps} width={contentW} />}
          {videoLanes.map(laneEl)}
          {hasEdl && <VideoLane pps={pps} width={contentW} win={win} />}
          {hasEdl && <VoiceLane vp={vp} pps={pps} width={contentW} win={win} words={words} st={tstates.voice} />}
          {audioLanes.map(laneEl)}
          <BedLane lane="music" pps={pps} width={contentW} duration={total} st={tstates.music} />
          <BedLane lane="sfx" pps={pps} width={contentW} duration={total} st={tstates.sfx} />
          <div className={`newrow-zone ${drop === 'bottom' ? 'drop' : ''}`} style={{ width: contentW, height: NEWROW_H }} aria-hidden>
            <span className="newrow-hint">Drop an effect here to put it on a new row</span>
          </div>
          {plan.effects.length === 0 && <EmptyGuide />}
          <div className="lanes-bg" style={{ left: HEADER_W, top: RULER_H, height: laneTops.height - RULER_H }} />
          {visibleCuts.map((c) => (
            <div key={c} className="cut-line" style={{ transform: `translate3d(${HEADER_W + c * pps}px,0,0)`, top: RULER_H, height: laneTops.height - RULER_H }} />
          ))}
          <div ref={loopRef} className="loop-region" style={{ top: RULER_H, height: laneTops.height - RULER_H }} />
          <div ref={snapLineRef} className="snap-line" style={{ height: laneTops.height }} />
          <div ref={razorLineRef} className="razor-line" style={{ top: RULER_H, height: laneTops.height - RULER_H }} aria-hidden />
          <div ref={marqueeRef} className="marquee" />
          <div ref={rowLineRef} className="row-insert" style={{ width: contentW }} aria-hidden />
          <div className="playhead-track" style={{ left: HEADER_W, height: laneTops.height }}>
            <div ref={playheadRef} className="playhead" />
          </div>
        </div>
      </div>
      {menu && <ContextMenu x={menu.x} y={menu.y} piece={menu.piece} gap={menu.gap} row={menu.row} rowUi={rowUi} onClose={() => setMenu(null)} />}
      {confirmDel && <DeleteRowDialog id={confirmDel} onClose={() => setConfirmDel(null)} />}
    </section>
  );
}

/** First-run guide over the empty lanes. */
function EmptyGuide() {
  return (
    <div className="tl-guide" role="note">
      <div className="tl-guide-title">Your edit starts here</div>
      <ol>
        <li>
          <b>Add</b> text, a sticker, B-roll or a transition at the playhead (button above, or <kbd>Ctrl+I</kbd>) - or drag one from Effects.
        </li>
        <li>Drag clips to move them, their edges to trim, the corners of a selected clip to fade.</li>
        <li>The Video and Voice lanes are your footage: trim, reorder or split them; everything after follows.</li>
        <li>
          When it looks right, <b>Export</b>. Ctrl+Z works across reloads.
        </li>
      </ol>
    </div>
  );
}

function SnapKinds() {
  const kinds = useEditor((s) => s.snapKinds);
  const [open, setOpen] = useState(false);
  const labels: [keyof typeof kinds, string][] = [
    ['playhead', 'Playhead'],
    ['clip', 'Clip edges'],
    ['cut', 'Cut points'],
    ['word', 'Word boundaries'],
    ['loop', 'Loop in / out'],
  ];
  return (
    <div className="popover-wrap snap-kinds">
      <button className="link small" onClick={() => setOpen(!open)} title="What to snap to">
        snap to…
      </button>
      {open && (
        <div className="popover snap-pop" onMouseLeave={() => setOpen(false)}>
          {labels.map(([k, l]) => (
            <label key={k} className="check">
              <input type="checkbox" checked={kinds[k]} onChange={(e) => useEditor.setState((s) => ({ snapKinds: { ...s.snapKinds, [k]: e.target.checked } }))} />
              {l}
            </label>
          ))}
        </div>
      )}
    </div>
  );
}

/** Deleting a row that has clips: they go with it (one undo step brings both back). */
function DeleteRowDialog({ id, onClose }: { id: TrackId; onClose(): void }) {
  const plan = usePlan();
  const row = rowById(plan, id);
  const n = plan.effects.filter((c) => c.track === id).length;
  if (!row) return null;
  return (
    <ConfirmDialog
      title={`Delete the row ${row.name}?`}
      confirmLabel={n ? `Delete the row and ${n} clip${n === 1 ? '' : 's'}` : 'Delete the row'}
      danger
      onConfirm={() => {
        deleteRowWithClips(id);
        onClose();
      }}
      onCancel={onClose}
    >
      <p>
        {n ? `Its ${n} clip${n === 1 ? ' is' : 's are'} deleted with it.` : 'The row is empty.'} Undo (Ctrl+Z) brings {n ? 'them' : 'it'} back.
      </p>
    </ConfirmDialog>
  );
}
