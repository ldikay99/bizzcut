// Direct manipulation on the player: click what you see to select it (the same selection as the timeline and the
// inspector), drag to move it, corner handles to scale, the round handle to rotate (effects that turn), and the video
// itself to reframe it (plan.framing). Snap guides: frame centre, edges and the safe area; Alt drags freely. Arrow
// keys nudge the selection while the stage has focus (Shift = 10x).
//
// Smooth on weak machines: nothing here re-renders React while dragging. The pointer only records the gesture; the
// live preview draws the dragged clip through it on its next animation frame (stageBus draft) and reports the boxes
// it drew, which repaint this SVG directly. The plan changes once, when the gesture ends (one undo step).
import { useEffect, useRef, useState } from 'react';
import type { Clip, ParamValue } from '../../api/types';
import type { PreviewDrawn } from '../../preview/api';
import { stageBus } from '../../preview/stageBus';
import { renderList } from '../../preview/anim';
import { layoutEdl } from '../../model/edl';
import * as ops from '../../model/ops';
import type { Box, Caps, Gesture, StageCtx } from '../../model/stageMap';
import { IDENTITY, writeCrop, estimateBox, gestureMatrix, limitGesture, mapBox, moveGesture, stageCaps, writeGesture } from '../../model/stageMap';
import type { Framing } from '../../model/stageXf';
import { NO_FRAMING, clampFraming, framingOf, normFraming } from '../../model/stageXf';
import { clipName } from '../../model/plan';
import { clipsLabel, commitPlan, sealHistory, select, updateSettings } from '../../state/actions';
import { playback } from '../../state/playback';
import { getDoc, useEditor } from '../../state/store';
import { capturePointer } from '../../lib/pointer';
import './stage.css';
import { geometry } from '../../model/mediaClip';
import { paramsAt } from '../../preview/anim';
import { mediaSource } from '../../preview/mediaSources';
import { dividerHandle, dividerPatch, panPatch, pushHit, refPanPatch, refZoomPatch, zoomPatch } from '../../model/stagePush';

const VIDEO = '__video';
/** css px: how close a box edge / centre must come to a guide to snap */
const SNAP_PX = 6;
/** css px the pointer must travel before a press becomes a drag */
const DRAG_PX = 3;
const HANDLE = 8;

type Corner = 0 | 1 | 2 | 3;

interface Drag {
  /** pan / zoom / divider: the footage of a push / split layout inside its area (model/stagePush.ts); refpan / refzoom:
   *  the reference of a split-screen inside its pane */
  kind: 'move' | 'scale' | 'rotate' | 'crop' | 'pan' | 'zoom' | 'divider' | 'refpan' | 'refzoom';
  /** pan / zoom / divider: the area the footage went into when the gesture began (fractions) */
  push?: Box;
  /** crop: the edge dragged (0 left, 1 top, 2 right, 3 bottom) */
  edge?: 0 | 1 | 2 | 3;
  /** crop: the clip's patch so far */
  patch?: Record<string, ParamValue | undefined>;
  id: string;
  clip: Clip | null;
  caps: Caps;
  /** box at the start (fractions) and its corners as drawn (rotated stickers: rotated corners) */
  box: Box;
  corners: [number, number][];
  corner: Corner;
  ctx: StageCtx;
  x0: number;
  y0: number;
  started: boolean;
  g: Gesture;
  framing0: Framing;
  framing: Framing;
  /** an effect the live preview does not draw: the box follows the gesture itself */
  estimated: boolean;
  clamped: boolean;
  /** where the picture was on screen when the gesture began: selecting a clip opens the Inspector, which resizes and
   *  moves the player under the pointer; the gesture keeps measuring against the picture it started on */
  rect?: { left: number; top: number; width: number; height: number };
}

const r4 = (x: number) => Math.round(x * 10000) / 10000;
/** the clip's catalog spec (its param ranges bound what a gesture may write) */
const specOf = (c: Clip) => useEditor.getState().catalog.get(c.fx);

function boxOf(d: PreviewDrawn, id: string): { box: Box; corners: [number, number][] } | null {
  const b = d.boxes.get(id);
  if (!b) return null;
  const box = { x0: b.x0 / d.W, y0: b.y0 / d.H, x1: b.x1 / d.W, y1: b.y1 / d.H };
  const corners: [number, number][] =
    b.main.length === 8
      ? [0, 1, 2, 3].map((k) => [b.main[k * 2] / d.W, b.main[k * 2 + 1] / d.H] as [number, number])
      : boxCorners(box);
  return { box, corners };
}

const boxCorners = (b: Box): [number, number][] => [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]];

function videoBox(f: Framing): Box {
  return { x0: 0.5 - f.zoom / 2 + f.x, y0: 0.5 - f.zoom / 2 + f.y, x1: 0.5 + f.zoom / 2 + f.x, y1: 0.5 + f.zoom / 2 + f.y };
}

/** the Video piece under the playhead (its selection id), or null when the project has none */
function pieceAt(t: number): string | null {
  const s = useEditor.getState();
  const edl = getDoc().edl;
  if (!edl?.segments.length) return null;
  const ps = layoutEdl(edl, s.fps);
  const p = ps.find((x) => x.outStart <= t + 1e-6 && t < x.outEnd) ?? ps[ps.length - 1];
  return `piece:${p.index}`;
}

/** clips on screen at t, in render order (the last one draws on top: a higher row, else later in the plan) */
function activeClips(t: number): Clip[] {
  return renderList(getDoc().plan).filter((c) => c.start <= t + 1e-6 && t < c.end);
}

/** guides: frame edges, centre and the safe area (vertical reels keep the top and the bottom UI clear) */
function guides(ar: number): { x: number[]; y: number[]; safe: Set<number> } {
  const sx = ar < 1 ? 0.06 : 0.05;
  const [top, bottom] = ar < 1 ? [0.08, 0.82] : [0.05, 0.95];
  return { x: [0, 0.5, 1, sx, 1 - sx], y: [0, 0.5, 1, top, bottom], safe: new Set([sx, 1 - sx, top, bottom]) };
}

export function StageEdit({ width, height }: { width: number; height: number }) {
  const root = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const size = useRef({ w: width, h: height });
  size.current = { w: width, h: height };
  const [tip, setTip] = useState<{ x: number; y: number; text: string } | null>(null);
  const tipTimer = useRef(0);
  const hover = useRef<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const snapped = useRef<{ x: number[]; y: number[] }>({ x: [], y: [] });
  const videoSel = useRef(false);
  /** the fixed effect whose tooltip was shown (the next press selects the video) */
  const explained = useRef<string | null>(null);
  const paintRef = useRef<() => void>(() => {});
  /** a split-screen: the pane the last press was in (its corners zoom it, the arrows move it) */
  const pane = useRef<{ id: string; ref: boolean } | null>(null);

  const showTip = (x: number, y: number, text: string, ms = 2600) => {
    window.clearTimeout(tipTimer.current);
    setTip({ x, y, text });
    tipTimer.current = window.setTimeout(() => setTip(null), ms);
  };
  useEffect(() => () => window.clearTimeout(tipTimer.current), []);

  // ---------- reading the frame ----------
  const ctxFor = (c: Clip | null): StageCtx | null => {
    const d = stageBus.drawn;
    const W = d?.W ?? 1080;
    const H = d?.H ?? Math.round((1080 * size.current.h) / Math.max(1, size.current.w));
    const face: [number, number, number] = d ? [d.face[0] / W, d.face[1] / H, d.face[2] / W] : [0.5, 0.36, 0.2];
    return { W, H, face, lt: c ? playback.time - c.start : 0 };
  };

  const framingNow = (): Framing => {
    const dr = drag.current;
    if (dr && dr.id === VIDEO && dr.started) return dr.framing;
    return framingOf(getDoc().plan) ?? NO_FRAMING;
  };

  /** the box of a clip on the frame shown: what the preview drew, else an estimate for engine-only effects */
  const shapeOf = (c: Clip): { box: Box; corners: [number, number][]; estimated: boolean } | null => {
    const d = stageBus.drawn;
    const dr = drag.current;
    if (dr && dr.started && dr.id === c.id && dr.estimated) {
      const b = mapBox(dr.g, dr.box);
      return { box: b, corners: dr.corners.map(([x, y]) => applyG(dr.g, x, y)), estimated: true };
    }
    const hit = d ? boxOf(d, c.id) : null;
    if (hit) return { ...hit, estimated: false };
    const ctx = ctxFor(c);
    const est = ctx ? estimateBox(c, ctx) : null;
    return est ? { box: est, corners: boxCorners(est), estimated: true } : null;
  };

  /** the area a push / split layout put the footage into on the frame shown (fractions), or null (media clips keep
   *  their own box gestures) */
  const pushOf = (c: Clip | null): Box | null => {
    if (!c || c.fx === 'media') return null;
    const d = stageBus.drawn;
    const p = d?.push?.get(c.id);
    if (!d || !p) return null;
    return { x0: p.area[0] / d.W, y0: p.area[1] / d.H, x1: p.area[2] / d.W, y1: p.area[3] / d.H };
  };

  /** split-screen: the reference pane on the frame shown (fractions), or null */
  const refOf = (c: Clip | null): Box | null => {
    if (!c) return null;
    const d = stageBus.drawn;
    const r = d?.push?.get(c.id)?.ref;
    if (!d || !r) return null;
    return { x0: r[0] / d.W, y0: r[1] / d.H, x1: r[2] / d.W, y1: r[3] / d.H };
  };
  /** the reference pane of a selected split-screen is the one being edited (its last press was there) */
  const onRef = (c: Clip | null) => !!c && pane.current?.id === c.id && pane.current.ref && !!refOf(c);

  /** the clip under a point (fractions): the selected one first (it can be dragged from under another), then the
   *  topmost; `top` = only the topmost (a click selects what is on top); null = the video */
  const hitTest = (x: number, y: number, top = false): Clip | null => {
    const t = playback.time;
    const clips = activeClips(t);
    const sel = new Set(top ? [] : useEditor.getState().selection);
    const inside = (b: Box, pad: number) => x >= b.x0 - pad && x <= b.x1 + pad && y >= b.y0 - pad && y <= b.y1 + pad;
    const pad = 4 / Math.max(1, size.current.w);
    const order = clips.slice().reverse();
    const ranked = [...order.filter((c) => sel.has(c.id)), ...order.filter((c) => !sel.has(c.id))];
    for (const c of ranked) {
      // a push / split layout: its footage area is the clip (drag it to reframe the video inside)
      const pa = pushOf(c);
      if (pa && inside(pa, pad)) return c;
      const ra = refOf(c);
      if (ra && inside(ra, pad)) return c;
      const sh = shapeOf(c);
      if (!sh || !inside(sh.box, pad)) continue;
      const caps = stageCaps(c, useEditor.getState().catalog.get(c.fx));
      // something fixed that covers most of the frame must not hide the video under it
      const area = (sh.box.x1 - sh.box.x0) * (sh.box.y1 - sh.box.y0);
      if (!caps.move && area > 0.6) continue;
      return c;
    }
    return null;
  };

  // ---------- painting (imperative: no React render per frame) ----------
  const paint = () => {
    const el = svg.current;
    if (!el) return;
    const { w, h } = size.current;
    const q = (sel: string) => el.querySelector(sel) as SVGElement;
    const poly = (pts: [number, number][]) => pts.map(([x, y]) => `${(x * w).toFixed(1)},${(y * h).toFixed(1)}`).join(' ');
    const hov = q('.se-hover');
    const selP = q('.se-sel');
    const handles = el.querySelectorAll<SVGRectElement>('.se-handle');
    const crops = el.querySelectorAll<SVGRectElement>('.se-crop');
    const rot = q('.se-rot');
    const stem = q('.se-stem');
    const divEl = q('.se-div');
    let divider: { x: number; y: number; axis: 'x' | 'y' } | null = null;
    const plan = getDoc().plan;
    const byId = (id: string | null) => (id ? plan.effects.find((c) => c.id === id) ?? null : null);
    const dr = drag.current;
    // hover
    const hc = dr?.started ? null : byId(hover.current);
    const selIds = useEditor.getState().selection;
    const hs = hc && !selIds.includes(hc.id) ? shapeOf(hc) : null;
    if (hs) {
      hov.setAttribute('points', poly(hs.corners));
      hov.style.display = '';
    } else if (hover.current === VIDEO && !videoSel.current && !dr?.started) {
      hov.setAttribute('points', poly(boxCorners(videoBox(framingNow()))));
      hov.style.display = '';
    } else hov.style.display = 'none';
    // selection
    let corners: [number, number][] | null = null;
    let rotatable = false;
    let fixed = false;
    let dashed = false;
    if (videoSel.current) {
      corners = boxCorners(videoBox(framingNow()));
    } else if (selIds.length === 1) {
      const c = byId(selIds[0]);
      if (c && c.start <= playback.time + 1e-6 && playback.time < c.end) {
        const sh = shapeOf(c);
        const pa = pushOf(c);
        if (pa) {
          // push / split layout: the footage area, corners zoom the footage, the divider handle sizes the panel
          corners = boxCorners(onRef(c) ? refOf(c)! : pa);
          const d = stageBus.drawn!;
          divider = dividerHandle(c.fx, paramsAt(c, playback.time - c.start), pa, d.W, d.H);
        } else if (sh) {
          const caps = stageCaps(c, useEditor.getState().catalog.get(c.fx));
          corners = caps.rotate ? sh.corners : boxCorners(sh.box);
          rotatable = caps.rotate;
          fixed = !caps.move;
          dashed = sh.estimated;
        }
      }
    }
    if (corners) {
      selP.setAttribute('points', poly(corners));
      selP.style.display = '';
      selP.classList.toggle('fixed', fixed);
      selP.classList.toggle('estimated', dashed);
      const scalable = !fixed && (videoSel.current || canScale(selIds[0]) || !!pushOf(byId(selIds[0])));
      // handles stay inside the stage (a zoomed-in video's corners are off screen)
      handles.forEach((hd, k) => {
        const [x, y] = corners![k];
        const X = Math.max(HANDLE / 2 + 1, Math.min(w - HANDLE / 2 - 1, x * w));
        const Y = Math.max(HANDLE / 2 + 1, Math.min(h - HANDLE / 2 - 1, y * h));
        hd.setAttribute('x', (X - HANDLE / 2).toFixed(1));
        hd.setAttribute('y', (Y - HANDLE / 2).toFixed(1));
        hd.style.display = scalable ? '' : 'none';
      });
      // media clips: crop bars on the middle of each edge
      const cropable = !fixed && !videoSel.current && canCrop(selIds[0]);
      crops.forEach((cb, k) => {
        const [a, b] = [corners![k], corners![(k + 1) % 4]];
        const vert = k % 2 === 1; // top-right -> bottom-right and bottom-left -> top-left edges are vertical
        const X = Math.max(4, Math.min(w - 4, ((a[0] + b[0]) / 2) * w));
        const Y = Math.max(4, Math.min(h - 4, ((a[1] + b[1]) / 2) * h));
        cb.setAttribute('x', (X - (vert ? 2.5 : 9)).toFixed(1));
        cb.setAttribute('y', (Y - (vert ? 9 : 2.5)).toFixed(1));
        cb.setAttribute('width', vert ? '5' : '18');
        cb.setAttribute('height', vert ? '18' : '5');
        cb.style.display = cropable ? '' : 'none';
      });
      if (rotatable && !fixed) {
        const [a, b] = [corners[0], corners[1]];
        const mx = ((a[0] + b[0]) / 2) * w;
        const my = ((a[1] + b[1]) / 2) * h;
        // outward normal of the top edge
        const ex = (b[0] - a[0]) * w;
        const ey = (b[1] - a[1]) * h;
        const n = Math.hypot(ex, ey) || 1;
        const rx = mx + (ey / n) * 22;
        const ry = my - (ex / n) * 22;
        rot.setAttribute('cx', rx.toFixed(1));
        rot.setAttribute('cy', ry.toFixed(1));
        stem.setAttribute('x1', mx.toFixed(1));
        stem.setAttribute('y1', my.toFixed(1));
        stem.setAttribute('x2', rx.toFixed(1));
        stem.setAttribute('y2', ry.toFixed(1));
        rot.style.display = '';
        stem.style.display = '';
      } else {
        rot.style.display = 'none';
        stem.style.display = 'none';
      }
    } else {
      selP.style.display = 'none';
      handles.forEach((hd) => (hd.style.display = 'none'));
      divider = null;
      crops.forEach((cb) => (cb.style.display = 'none'));
      rot.style.display = 'none';
      stem.style.display = 'none';
    }
    if (divider) {
      const L = 28;
      const T = 6;
      const vert = divider.axis === 'x';
      divEl.setAttribute('x', (divider.x * w - (vert ? T : L) / 2).toFixed(1));
      divEl.setAttribute('y', (divider.y * h - (vert ? L : T) / 2).toFixed(1));
      divEl.setAttribute('width', String(vert ? T : L));
      divEl.setAttribute('height', String(vert ? L : T));
      divEl.classList.toggle('vert', vert);
      divEl.style.display = '';
    } else divEl.style.display = 'none';
    // snap guides
    const gl = el.querySelectorAll<SVGLineElement>('.se-guide');
    const lines = [...snapped.current.x.map((v) => ['x', v] as const), ...snapped.current.y.map((v) => ['y', v] as const)];
    const safe = guides(w / Math.max(1, h)).safe;
    gl.forEach((ln, k) => {
      const L = lines[k];
      if (!L || !dr?.started) {
        ln.style.display = 'none';
        return;
      }
      const [axis, v] = L;
      ln.setAttribute('x1', axis === 'x' ? (v * w).toFixed(1) : '0');
      ln.setAttribute('x2', axis === 'x' ? (v * w).toFixed(1) : String(w));
      ln.setAttribute('y1', axis === 'y' ? (v * h).toFixed(1) : '0');
      ln.setAttribute('y2', axis === 'y' ? (v * h).toFixed(1) : String(h));
      ln.classList.toggle('safe', safe.has(v));
      ln.style.display = '';
    });
  };
  paintRef.current = paint;

  const canCrop = (id: string | undefined) => {
    if (!id) return false;
    const c = getDoc().plan.effects.find((x) => x.id === id);
    // a turned clip has no straight edges to crop along on screen: crop it in the Inspector
    return !!c && !!stageCaps(c, useEditor.getState().catalog.get(c.fx)).crop && !Number(paramsAt(c, playback.time - c.start).angle ?? 0);
  };

  const canScale = (id: string | undefined) => {
    if (!id) return false;
    const c = getDoc().plan.effects.find((x) => x.id === id);
    return !!c && stageCaps(c, useEditor.getState().catalog.get(c.fx)).scale;
  };

  // repaint on every drawn frame, selection change and resize
  useEffect(() => {
    const p = () => paintRef.current();
    const a = stageBus.onDrawn(p);
    const b = useEditor.subscribe((s, prev) => {
      if (s.selection !== prev.selection) {
        // a Video piece selected (here or on the timeline) is the video; without pieces a click keeps it selected
        const piece = s.selection.length === 1 && s.selection[0].startsWith('piece:');
        if (piece) videoSel.current = true;
        else if (s.selection.length || getDoc().edl?.segments.length) videoSel.current = false;
        p();
      } else if (s.history !== prev.history) p();
    });
    const c = playback.onTime(() => {
      if (!stageBus.live) p();
    });
    return () => {
      a();
      b();
      c();
    };
  }, []);
  useEffect(() => paintRef.current(), [width, height]);

  // ---------- gestures ----------
  const frac = (e: { clientX: number; clientY: number }): [number, number] => {
    const r = drag.current?.rect ?? root.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / Math.max(1, r.width), (e.clientY - r.top) / Math.max(1, r.height)];
  };

  const rectNow = () => {
    const r = root.current!.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  };

  /** snap the moved box (edges / centre) to the guides; returns the extra move */
  const snapMove = (b: Box, caps: Caps | null): [number, number] => {
    const { w, h } = size.current;
    const G = guides(w / Math.max(1, h));
    const best = (vals: number[], lines: number[], scale: number): [number, number | null] => {
      let d = Infinity;
      let line: number | null = null;
      for (const v of vals)
        for (const l of lines) {
          const k = l - v;
          if (Math.abs(k) * scale <= SNAP_PX && Math.abs(k) < Math.abs(d)) {
            d = k;
            line = l;
          }
        }
      return [line === null ? 0 : d, line];
    };
    const [sx, lx] = caps && !caps.moveX ? [0, null] : best([b.x0, (b.x0 + b.x1) / 2, b.x1], G.x, w);
    const [sy, ly] = caps && !caps.moveY ? [0, null] : best([b.y0, (b.y0 + b.y1) / 2, b.y1], G.y, h);
    snapped.current = { x: lx === null ? [] : [lx], y: ly === null ? [] : [ly] };
    return [sx, sy];
  };

  const preview = (d: Drag) => {
    if (d.kind === 'crop' || d.push) {
      stageBus.setDraft({ id: d.id, patch: d.patch ?? {} });
      if (!stageBus.live) paint();
      return;
    }
    if (d.id === VIDEO) {
      stageBus.setDraft({ framing: d.framing });
    } else if (d.clip && !d.estimated) {
      if (d.caps.live) stageBus.setDraft({ id: d.id, patch: writeGesture(d.clip, d.g, d.ctx, d.box, specOf(d.clip)) });
      else {
        const W = d.ctx.W;
        const H = d.ctx.H;
        stageBus.setDraft({ id: d.id, M: gestureMatrix(d.g, W, H) });
      }
    }
    if (!stageBus.live || d.estimated || d.id === VIDEO) paint();
  };

  const update = (d: Drag, e: PointerEvent | React.PointerEvent) => {
    const [x, y] = frac(e);
    const free = e.altKey;
    if (d.push && d.clip) {
      const o = paramsAt(d.clip, d.ctx.lt);
      const ar = size.current.w / Math.max(1, size.current.h);
      d.patch =
        d.kind === 'refpan'
          ? refPanPatch(o, x - d.x0, y - d.y0)
          : d.kind === 'refzoom'
            ? refZoomPatch(o, d.push, [d.x0, d.y0], [x, y], ar)
            : d.kind === 'zoom'
          ? zoomPatch(d.clip.fx, o, d.push, [d.x0, d.y0], [x, y], ar)
          : d.kind === 'divider'
            ? dividerPatch(d.clip.fx, o, x - d.x0, y - d.y0)
            : panPatch(d.clip.fx, o, x - d.x0, y - d.y0);
      snapped.current = { x: [], y: [] };
      preview(d);
      return;
    }
    if (d.id === VIDEO) {
      const f0 = d.framing0;
      let f: Framing;
      if (d.kind === 'move') {
        const vb = videoBox(f0);
        let dx = x - d.x0;
        let dy = y - d.y0;
        if (!free) {
          const [sx, sy] = snapMove(mapBox(moveGesture(dx, dy), vb), null);
          dx += sx;
          dy += sy;
        } else snapped.current = { x: [], y: [] };
        f = { zoom: f0.zoom, x: f0.x + dx, y: f0.y + dy };
      } else {
        // the video scales about its centre (its corners are often off screen)
        const cx = 0.5 + f0.x;
        const cy = 0.5 + f0.y;
        const [hx, hy] = d.corners[d.corner];
        const ar = size.current.w / Math.max(1, size.current.h);
        const r0 = Math.hypot((d.x0 - cx) * ar, d.y0 - cy) || 1e-3;
        const r1 = Math.hypot((x - cx) * ar, y - cy);
        void hx;
        void hy;
        const zoom = Math.max(0.2, Math.min(4, f0.zoom * (r1 / r0)));
        f = { zoom: r4(zoom), x: f0.x, y: f0.y };
        snapped.current = { x: [], y: [] };
      }
      const c = clampFraming(f);
      d.clamped = Math.abs(c.x - f.x) > 1e-4 || Math.abs(c.y - f.y) > 1e-4;
      d.framing = c;
      preview(d);
      return;
    }
    if (d.kind === 'crop' && d.clip) {
      // the dragged edge moves inwards (crop) or back out; what stays keeps its place
      const k = d.edge ?? 0;
      const dist = k === 0 ? x - d.x0 : k === 2 ? d.x0 - x : k === 1 ? y - d.y0 : d.y0 - y;
      d.patch = writeCrop(d.clip, k, dist, d.box, shownOf(d.clip, d.ctx));
      snapped.current = { x: [], y: [] };
      preview(d);
      return;
    }
    if (d.kind === 'move') {
      let dx = d.caps.moveX ? x - d.x0 : 0;
      let dy = d.caps.moveY ? y - d.y0 : 0;
      if (!free) {
        const [sx, sy] = snapMove(mapBox(moveGesture(dx, dy), d.box), d.caps);
        dx += sx;
        dy += sy;
      } else snapped.current = { x: [], y: [] };
      d.g = moveGesture(dx, dy);
    } else if (d.kind === 'scale') {
      const pivot = d.corners[(d.corner + 2) % 4];
      const h0 = d.corners[d.corner];
      const vx = h0[0] - pivot[0];
      const vy = h0[1] - pivot[1];
      if (d.caps.freeAspect && !e.shiftKey) {
        const sx = Math.abs(vx) > 1e-4 ? Math.max(0.02, (x - pivot[0]) / vx) : 1;
        const sy = Math.abs(vy) > 1e-4 ? Math.max(0.02, (y - pivot[1]) / vy) : 1;
        d.g = { ...IDENTITY, s: Math.sqrt(sx * sy), sx, sy, pivot };
      } else {
        // uniform: the pointer projected on the diagonal (aspect kept), in screen px so it feels even
        const ar = size.current.w / Math.max(1, size.current.h);
        const ux = vx * ar;
        const px = (x - pivot[0]) * ar;
        const s = (px * ux + (y - pivot[1]) * vy) / Math.max(1e-6, ux * ux + vy * vy);
        d.g = { ...IDENTITY, s: Math.max(0.05, s), pivot };
      }
      snapped.current = { x: [], y: [] };
    } else {
      const c: [number, number] = [(d.box.x0 + d.box.x1) / 2, (d.box.y0 + d.box.y1) / 2];
      const ar = size.current.w / Math.max(1, size.current.h);
      const a0 = Math.atan2(d.y0 - c[1], (d.x0 - c[0]) * ar);
      const a1 = Math.atan2(y - c[1], (x - c[0]) * ar);
      let deg = ((a1 - a0) * 180) / Math.PI;
      if (e.shiftKey) deg = Math.round(deg / 15) * 15;
      d.g = { ...IDENTITY, rot: deg, pivot: c };
      snapped.current = { x: [], y: [] };
    }
    if (d.clip) d.g = limitGesture(d.clip, d.g, d.ctx, specOf(d.clip));
    preview(d);
  };

  const finish = (d: Drag, cancel: boolean) => {
    drag.current = null;
    snapped.current = { x: [], y: [] };
    if (d.started && !cancel) {
      if (d.id === VIDEO) {
        const f = normFraming(d.framing);
        updateSettings({ framing: f ? { zoom: r4(f.zoom), x: r4(f.x), y: r4(f.y) } : undefined }, framingLabel(d), 'stage:framing');
        sealHistory();
      } else if (d.clip && d.push) {
        if (d.patch && Object.keys(d.patch).length) {
          const patch = d.patch;
          const name = clipsLabel([d.id]);
          const what =
            d.kind === 'divider'
              ? `Resized the panel of ${name}`
              : d.kind === 'zoom'
                ? `Zoomed the video in ${name}`
                : d.kind === 'refzoom'
                  ? `Zoomed the reference in ${name}`
                  : d.kind === 'refpan'
                    ? `Moved the reference in ${name}`
                    : `Reframed the video in ${name}`;
          commitPlan((p) => ops.updateClip(p, d.id, patch), what, { coalesce: `stage-push:${d.id}` });
          sealHistory();
        }
      } else if (d.clip && d.kind === 'crop') {
        if (d.patch && Object.keys(d.patch).length) {
          const patch = d.patch;
          commitPlan((p) => ops.updateClip(p, d.id, patch), `Cropped ${clipsLabel([d.id])} on the picture`, { coalesce: `stage-crop:${d.id}` });
          sealHistory();
        }
      } else if (d.clip) {
        const patch = writeGesture(d.clip, d.g, d.ctx, d.box, specOf(d.clip));
        if (Object.keys(patch).length) {
          const verb = d.kind === 'move' ? 'Moved' : d.kind === 'scale' ? 'Scaled' : 'Rotated';
          commitPlan((p) => ops.updateClip(p, d.id, patch), `${verb} ${clipsLabel([d.id])} on the picture`, { coalesce: `stage:${d.id}` });
          sealHistory();
        }
      }
    }
    // after the commit: the next frame draws the new plan without the gesture (one redraw for both)
    stageBus.setDraft(null);
    paint();
  };

  const framingLabel = (d: Drag) => {
    const f = d.framing;
    if (d.kind === 'scale') return `Zoomed the video to ${Math.round(f.zoom * 100)}%`;
    return 'Moved the video';
  };

  const begin = (e: React.PointerEvent, kind: Drag['kind'], corner: Corner = 0, edge?: 0 | 1 | 2 | 3) => {
    if (e.button !== 0) return;
    const [x, y] = frac(e);
    root.current?.focus({ preventScroll: true });
    let id: string;
    let clip: Clip | null = null;
    if (kind === 'move') {
      clip = hitTest(x, y);
      if (clip) {
        const already = useEditor.getState().selection.includes(clip.id);
        if (e.shiftKey || e.ctrlKey || e.metaKey) {
          select([clip.id], 'toggle');
          return;
        }
        if (!already || useEditor.getState().selection.length !== 1) select([clip.id]);
        videoSel.current = false;
        id = clip.id;
        const pa = pushOf(clip);
        if (pa) {
          const d = stageBus.drawn!;
          const tol: [number, number] = [10 / Math.max(1, size.current.w), 10 / Math.max(1, size.current.h)];
          const hit = pushHit(clip.fx, paramsAt(clip, playback.time - clip.start), pa, d.W, d.H, x, y, tol);
          const ra = refOf(clip);
          if (hit !== 'divider' && ra && x >= ra.x0 && x <= ra.x1 && y >= ra.y0 && y <= ra.y1) {
            // split-screen: the reference pane, drag it to move the reference inside
            pane.current = { id: clip.id, ref: true };
            startPush(e, 'refpan', clip, ra);
          } else if (hit) {
            if (hit === 'pan') pane.current = { id: clip.id, ref: false };
            startPush(e, hit, clip, pa);
          } else paint(); // the panel: selected, nothing to drag there
          return;
        }
      } else {
        // the selected effect is fixed (a transition, a grade, a camera move): say why it did not move, once
        const sel = useEditor.getState().selection;
        const cur = sel.length === 1 ? getDoc().plan.effects.find((x) => x.id === sel[0]) : undefined;
        if (cur && explained.current !== cur.id && cur.start <= playback.time + 1e-6 && playback.time < cur.end) {
          const caps = stageCaps(cur, useEditor.getState().catalog.get(cur.fx));
          if (!caps.move) {
            explained.current = cur.id;
            showTip(x * size.current.w, y * size.current.h, caps.why ?? 'This effect cannot be moved on the picture');
            e.preventDefault();
            return;
          }
        }
        const piece = pieceAt(playback.time);
        videoSel.current = true;
        if (piece) select([piece]);
        else select([]);
        id = VIDEO;
      }
    } else {
      const sel = useEditor.getState().selection;
      if (videoSel.current) id = VIDEO;
      else {
        id = sel[0];
        clip = getDoc().plan.effects.find((c) => c.id === id) ?? null;
        if (!clip) return;
        const pa = kind === 'scale' ? pushOf(clip) : null;
        if (pa) {
          if (onRef(clip)) startPush(e, 'refzoom', clip, refOf(clip)!);
          else startPush(e, 'zoom', clip, pa);
          return;
        }
      }
    }
    e.stopPropagation();
    e.preventDefault();
    let caps: Caps = { move: true, moveX: true, moveY: true, scale: true, freeAspect: false, rotate: false };
    let box: Box;
    let corners: [number, number][];
    let estimated = false;
    if (clip) {
      caps = stageCaps(clip, useEditor.getState().catalog.get(clip.fx));
      const sh = shapeOf(clip);
      if (!caps.move) {
        showTip(x * size.current.w, y * size.current.h, caps.why ?? 'This effect cannot be moved on the picture');
        paint();
        return;
      }
      if (!sh) return;
      // the drawn corners go along: a turned media clip keeps its own size (stageMap writeTurned)
      box = { ...sh.box, quad: sh.corners };
      corners = caps.rotate ? sh.corners : boxCorners(sh.box);
      estimated = sh.estimated;
    } else {
      box = videoBox(framingNow());
      corners = boxCorners(box);
    }
    const f0 = framingOf(getDoc().plan) ?? NO_FRAMING;
    drag.current = {
      kind, edge, id, clip, caps, box, corners, corner, ctx: ctxFor(clip)!, x0: x, y0: y, started: false, g: IDENTITY,
      framing0: f0, framing: f0, estimated, clamped: false, rect: rectNow(),
    };
    capturePointer(root.current!, e.pointerId);
    paint();
  };

  /** a gesture on the footage of a selected push / split layout */
  const startPush = (e: React.PointerEvent, kind: 'pan' | 'zoom' | 'divider' | 'refpan' | 'refzoom', clip: Clip, area: Box) => {
    e.stopPropagation();
    e.preventDefault();
    const [x, y] = frac(e);
    const f0 = framingOf(getDoc().plan) ?? NO_FRAMING;
    drag.current = {
      kind, id: clip.id, clip, caps: stageCaps(clip, useEditor.getState().catalog.get(clip.fx)), box: area, corners: boxCorners(area), corner: 0,
      ctx: ctxFor(clip)!, x0: x, y0: y, started: false, g: IDENTITY, framing0: f0, framing: f0, estimated: false, clamped: false, push: area, patch: {},
      rect: rectNow(),
    };
    capturePointer(root.current!, e.pointerId);
    paint();
  };

  const dividerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const sel = useEditor.getState().selection;
    const clip = sel.length === 1 ? getDoc().plan.effects.find((c) => c.id === sel[0]) ?? null : null;
    const pa = pushOf(clip);
    if (clip && pa) startPush(e, 'divider', clip, pa);
  };

  const onMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (d) {
      if (!d.started) {
        const [x, y] = frac(e);
        if (Math.hypot((x - d.x0) * size.current.w, (y - d.y0) * size.current.h) < DRAG_PX && (d.kind === 'move' || d.kind === 'pan' || d.kind === 'refpan')) return;
        d.started = true;
        // dragging pauses playback, like scrubbing: the gesture edits the frame being shown
        if (playback.playing) playback.pause();
      }
      update(d, e);
      return;
    }
    const [x, y] = frac(e);
    const c = hitTest(x, y);
    const next = c ? c.id : VIDEO;
    const el = root.current!;
    el.classList.toggle('over-clip', !!c && (stageCaps(c, useEditor.getState().catalog.get(c.fx)).move || !!pushOf(c)));
    if (next !== hover.current) {
      hover.current = next;
      paint();
    }
  };

  const onUp = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    if (!d.started && d.kind === 'move' && d.id !== VIDEO) {
      // a click (no drag) selects what is on top, even where the selected clip overlaps it
      const [x, y] = frac(e);
      const c = hitTest(x, y, true);
      if (c && c.id !== d.id) select([c.id]);
    }
    if (d.started) update(d, e);
    if (d.started && d.id === VIDEO && d.clamped && d.kind === 'move' && d.framing0.zoom <= 1.0001) {
      const [x, y] = frac(e);
      showTip(x * size.current.w, y * size.current.h, 'Make the video bigger first (corner handles), then drag it to reframe');
    }
    finish(d, false);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape' && drag.current) {
      e.preventDefault();
      e.stopPropagation();
      finish(drag.current, true);
      return;
    }
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const v = dirs[e.key];
    if (!v || e.altKey || e.ctrlKey || e.metaKey) return;
    const k = e.shiftKey ? 10 : 1;
    const dx = (v[0] * k) / Math.max(1, size.current.w);
    const dy = (v[1] * k) / Math.max(1, size.current.h);
    if (videoSel.current) {
      e.preventDefault();
      e.stopPropagation();
      const f0 = framingOf(getDoc().plan) ?? NO_FRAMING;
      const f = normFraming(clampFraming({ zoom: f0.zoom, x: f0.x + dx, y: f0.y + dy }));
      updateSettings({ framing: f ?? undefined }, 'Nudged the video', 'stage-nudge:framing');
      return;
    }
    const sel = useEditor.getState().selection;
    if (sel.length !== 1) return;
    const c = getDoc().plan.effects.find((x) => x.id === sel[0]);
    if (!c || !(c.start <= playback.time + 1e-6 && playback.time < c.end)) return;
    if (pushOf(c)) {
      // a push / split layout: the arrows move the footage inside its area
      e.preventDefault();
      e.stopPropagation();
      const o = paramsAt(c, playback.time - c.start);
      const ref = onRef(c);
      const patch = ref ? refPanPatch(o, dx, dy) : panPatch(c.fx, o, dx, dy);
      const name = clipName(c, useEditor.getState().catalog.get(c.fx));
      commitPlan((p) => ops.updateClip(p, c.id, patch), ref ? `Moved the reference in ${name}` : `Reframed the video in ${name}`, { coalesce: `stage-nudge:${c.id}` });
      return;
    }
    const caps = stageCaps(c, useEditor.getState().catalog.get(c.fx));
    if (!caps.move) return;
    e.preventDefault();
    e.stopPropagation();
    const sh = shapeOf(c);
    const ctx = ctxFor(c)!;
    const patch = writeGesture(c, moveGesture(dx, dy), ctx, sh?.box ?? null, specOf(c));
    if (Object.keys(patch).length) commitPlan((p) => ops.updateClip(p, c.id, patch), `Nudged ${clipName(c, useEditor.getState().catalog.get(c.fx))}`, { coalesce: `stage-nudge:${c.id}` });
  };

  const handleDown = (k: Corner) => (e: React.PointerEvent) => begin(e, 'scale', k);
  const cropDown = (k: 0 | 1 | 2 | 3) => (e: React.PointerEvent) => begin(e, 'crop', 0, [1, 2, 3, 0][k] as 0 | 1 | 2 | 3);

  return (
    <div
      ref={root}
      className="stage-edit"
      tabIndex={0}
      aria-label="Picture: click to select, drag to move, corner handles to scale"
      onPointerDown={(e) => begin(e, 'move')}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={() => drag.current && finish(drag.current, true)}
      onPointerLeave={() => {
        if (!drag.current && hover.current) {
          hover.current = null;
          paint();
        }
      }}
      onKeyDown={onKey}
      onBlur={() => {
        if (drag.current) finish(drag.current, true);
      }}
    >
      <svg ref={svg} className="stage-edit-svg" width={width} height={height}>
        <polygon className="se-hover" style={{ display: 'none' }} />
        {[0, 1, 2, 3].map((k) => (
          <line key={`g${k}`} className="se-guide" style={{ display: 'none' }} />
        ))}
        <polygon className="se-sel" style={{ display: 'none' }} />
        <line className="se-stem" style={{ display: 'none' }} />
        <circle className="se-rot" r={5} style={{ display: 'none' }} onPointerDown={(e) => begin(e, 'rotate')} />
        {([0, 1, 2, 3] as Corner[]).map((k) => (
          <rect
            key={k}
            className={`se-handle c${k}`}
            width={HANDLE}
            height={HANDLE}
            rx={1.5}
            style={{ display: 'none' }}
            onPointerDown={handleDown(k)}
          />
        ))}
        <rect className="se-div" rx={3} style={{ display: 'none' }} onPointerDown={dividerDown}>
          <title>Drag to resize the panel</title>
        </rect>
        {([0, 1, 2, 3] as const).map((k) => (
          <rect key={`crop${k}`} className="se-crop" rx={2} style={{ display: 'none' }} onPointerDown={cropDown(k)}>
            <title>Drag to crop</title>
          </rect>
        ))}
      </svg>
      {tip && (
        <div className="stage-tip" role="status" style={{ left: Math.min(Math.max(8, tip.x), width - 8), top: Math.max(8, tip.y - 12) }}>
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
            <circle cx="6" cy="6" r="5.25" fill="none" stroke="currentColor" strokeWidth="1.3" />
            <rect x="5.35" y="5" width="1.3" height="3.6" rx="0.6" fill="currentColor" />
            <circle cx="6" cy="3.4" r="0.8" fill="currentColor" />
          </svg>
          {tip.text}
        </div>
      )}
    </div>
  );
}

/** the fraction of a media clip's file (width, height) its shape shows now: crops move in those units */
function shownOf(c: Clip, ctx: StageCtx): [number, number] {
  const src = mediaSource(String(c.src ?? ''));
  const iw = src?.w ?? 16;
  const ih = src?.h ?? 9;
  const g = geometry(paramsAt(c, ctx.lt), ctx.W, ctx.H, iw, ih);
  return [(g.win[2] - g.win[0]) / iw, (g.win[3] - g.win[1]) / ih];
}

function applyG(g: Gesture, x: number, y: number): [number, number] {
  const M = gestureMatrix(g);
  return [M[0] * x + M[1] * y + M[2], M[3] * x + M[4] * y + M[5]];
}
