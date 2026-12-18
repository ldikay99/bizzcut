// The AI view: what the connected AI "sees" of the person (studio/body.py through /api/projects/:id/body) drawn over
// the player - the skeleton, the hands, the protected regions (head, face, chest, hands: never covered by a graphic)
// and the free zones where graphics fit. Editor only: it is never part of the export. Samples come every 0.2 s,
// fetched in 30 s windows around the playhead (the server tracks a window the first time, then answers from its cache).
// Points move with the picture: the live preview publishes how the framing, camera moves and transitions moved the
// footage on each frame (PreviewDrawn.picture) and every point goes through it. Between two samples of the same shot
// the points glide; a sample is never used on the other side of a cut. A clip that covers the whole frame hides the
// footage's body; a video clip with a person in it gets that video's own body, drawn through the clip's box and window
// and cut to its shape (the person shrunk into a panel, a face in a frame...).
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../../api';
import type { BodyFrames, BodySample } from '../../api/api';
import type { PreviewDrawn } from '../../preview/api';
import { stageBus } from '../../preview/stageBus';
import { playback } from '../../state/playback';
import { useEditor } from '../../state/store';
import { ObjectsView } from './ObjectsView';

const WINDOW = 30;
const COLORS = {
  zone: 'rgba(72, 200, 120, 0.22)',
  zoneLine: 'rgba(72, 200, 120, 0.85)',
  region: 'rgba(240, 70, 80, 0.20)',
  regionLine: 'rgba(240, 70, 80, 0.85)',
  bone: 'rgba(255, 214, 10, 0.95)',
  joint: '#ffffff',
  hand: 'rgba(90, 220, 255, 0.95)',
};

interface Loaded {
  /** '' = the footage; else the media clip's file */
  src: string;
  from: number;
  to: number;
  data: BodyFrames;
}

type Pt = [number, number];

/** shot number of time t (cuts = shot starts in seconds, sorted) */
function shotOf(cuts: number[] | undefined, t: number): number {
  let n = 0;
  for (const c of cuts ?? []) if (c <= t + 1e-4) n++;
  return n;
}

function lerpPt(a: Pt | null, b: Pt | null, k: number): Pt | null {
  if (a && b) return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  return (k < 0.5 ? a ?? b : b ?? a) ?? null;
}

/** The body at t: the two samples around t of t's own shot, blended; null when no sample of that shot is near. */
export function sampleAt(data: BodyFrames, t: number): BodySample | null {
  const list = data.samples;
  if (!list.length) return null;
  const sh = shotOf(data.cuts, t);
  let lo = 0;
  let hi = list.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]!.t <= t) lo = mid + 1;
    else hi = mid;
  }
  const a = lo > 0 ? list[lo - 1]! : null;
  const b = lo < list.length ? list[lo]! : null;
  const okA = !!a && shotOf(data.cuts, a.t) === sh && t - a.t <= data.step * 1.5;
  const okB = !!b && shotOf(data.cuts, b.t) === sh && b.t - t <= data.step * 1.5;
  if (okA && okB) {
    const k = (t - a!.t) / Math.max(1e-6, b!.t - a!.t);
    const base = k < 0.5 ? a! : b!;
    const p = a!.p && b!.p ? a!.p.map((q, i) => lerpPt(q, b!.p![i] ?? null, k)) : base.p;
    const h = a!.h.length === b!.h.length ? a!.h.map((hand, j) => hand.map((q, i) => lerpPt(q, b!.h[j]![i] ?? null, k) ?? q)) : base.h;
    return { ...base, t, p, h };
  }
  return okA ? a : okB ? b : null;
}

/** footage fraction -> picture fraction through the frame's picture move (identity without the live preview) */
type Mapper = (x: number, y: number) => Pt;
export function mapperFor(d: PreviewDrawn | null): Mapper {
  const M = d?.picture;
  if (!d || !M) return (x, y) => [x, y];
  const { W, H } = d;
  return (x, y) => {
    const X = x * W;
    const Y = y * H;
    return [(M[0] * X + M[1] * Y + M[2]) / W, (M[3] * X + M[4] * Y + M[5]) / H];
  };
}

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, s: BodySample | null, data: BodyFrames, map: Mapper, zones = true) {
  if (!s) return;
  const box = (b: [number, number, number, number]): [number, number, number, number] => {
    const [a0, a1] = map(b[0], b[1]);
    const [c0, c1] = map(b[2], b[3]);
    return [Math.min(a0, c0), Math.min(a1, c1), Math.max(a0, c0), Math.max(a1, c1)];
  };
  ctx.lineWidth = 1.5;
  for (const z of zones ? s.z : []) {
    const [x0, y0, x1, y1] = box(z);
    ctx.fillStyle = COLORS.zone;
    ctx.strokeStyle = COLORS.zoneLine;
    ctx.fillRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h);
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x0 * w + 0.5, y0 * h + 0.5, (x1 - x0) * w - 1, (y1 - y0) * h - 1);
    ctx.setLineDash([]);
  }
  for (const r of s.r) {
    const [x0, y0, x1, y1] = box(r.b);
    ctx.fillStyle = COLORS.region;
    ctx.strokeStyle = COLORS.regionLine;
    ctx.fillRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h);
    ctx.strokeRect(x0 * w + 0.5, y0 * h + 0.5, (x1 - x0) * w - 1, (y1 - y0) * h - 1);
    ctx.fillStyle = COLORS.regionLine;
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.fillText(r.k, x0 * w + 4, y0 * h + 12);
  }
  if (s.p) {
    const P = s.p.map((q) => (q ? map(q[0], q[1]) : null));
    ctx.strokeStyle = COLORS.bone;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (const [a, b] of data.skeleton) {
      const A = P[a];
      const B = P[b];
      if (!A || !B) continue;
      ctx.beginPath();
      ctx.moveTo(A[0] * w, A[1] * h);
      ctx.lineTo(B[0] * w, B[1] * h);
      ctx.stroke();
    }
    ctx.fillStyle = COLORS.joint;
    for (const q of P) {
      if (!q) continue;
      ctx.beginPath();
      ctx.arc(q[0] * w, q[1] * h, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = COLORS.hand;
  ctx.lineWidth = 1.5;
  for (const raw of s.h) {
    const hand = raw.map((q) => map(q[0], q[1]));
    for (const [a, b] of data.hand_bones) {
      const A = hand[a];
      const B = hand[b];
      if (!A || !B) continue;
      ctx.beginPath();
      ctx.moveTo(A[0] * w, A[1] * h);
      ctx.lineTo(B[0] * w, B[1] * h);
      ctx.stroke();
    }
  }
}

export function BodyView({ width, height }: { width: number; height: number }) {
  const projectId = useEditor((s) => s.projectId);
  const cutRev = useEditor((s) => s.project?.timeline?.duration ?? null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loaded = useRef<Loaded[]>([]);
  const pending = useRef(new Set<string>());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  /** bumps when the project or the cut changes: answers asked for before are dropped */
  const gen = useRef(0);
  const mounted = useRef(true);
  const repaint = useRef<() => void>(() => undefined);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  // a new project or a new cut: what was fetched no longer matches the picture
  useEffect(() => {
    gen.current++;
    loaded.current = [];
    pending.current.clear();
    setBusy(false);
    setFailed(false);
  }, [projectId, cutRev]);

  useEffect(() => {
    if (!projectId) return;
    let alive = true;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const el = canvas.current;
    if (el) {
      el.width = Math.round(width * dpr);
      el.height = Math.round(height * dpr);
    }
    const windowOf = (src: string, t: number) => loaded.current.find((l) => l.src === src && t >= l.from && t < l.to) ?? null;
    const paint = (t: number, drawn: PreviewDrawn | null = stageBus.drawn) => {
      const c = canvas.current?.getContext('2d');
      if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      c.clearRect(0, 0, width, height);
      // the frame on screen, when it is this time's frame (its picture move, what covers the footage, the clips shown)
      const fps = useEditor.getState().fps || 30;
      const d = drawn && Math.abs(drawn.t - t) <= 1.5 / fps ? drawn : null;
      // the footage's body, unless a clip covers the whole frame; from the video the player really shows: the cut, or
      // the source played through the edited pieces (then the cut's samples would be of another moment)
      if (!d?.covered) {
        const src = d?.base?.kind === 'source' ? '@source' : '';
        const bt = d?.base ? d.base.t : t;
        if (src) fetchWindow(src, Math.floor(bt / WINDOW) * WINDOW);
        const win = windowOf(src, bt);
        if (win) draw(c, width, height, sampleAt(win.data, bt), win.data, mapperFor(d));
      }
      // every video clip shown on this frame: its own body, through its box, cut to its shape
      for (const sh of d?.shown ?? []) {
        fetchWindow(sh.src, Math.floor(sh.t / WINDOW) * WINDOW);
        const win = windowOf(sh.src, sh.t);
        if (!win) continue;
        const { W, H } = d!;
        const M = sh.M;
        const map: Mapper = (x, y) => {
          const X = x * sh.w;
          const Y = y * sh.h;
          return [(M[0] * X + M[1] * Y + M[2]) / W, (M[3] * X + M[4] * Y + M[5]) / H];
        };
        c.save();
        c.beginPath();
        c.rect((sh.clip[0] / W) * width, (sh.clip[1] / H) * height, ((sh.clip[2] - sh.clip[0]) / W) * width, ((sh.clip[3] - sh.clip[1]) / H) * height);
        c.clip();
        draw(c, width, height, sampleAt(win.data, sh.t), win.data, map, false);
        c.restore();
      }
    };
    // the answer is kept even when this effect re-ran meanwhile (the stage resized): only a new project / cut drops it
    function fetchWindow(src: string, start: number) {
      const key = `${src}|${start}`;
      if (pending.current.has(key) || loaded.current.some((l) => l.src === src && l.from === start)) return;
      pending.current.add(key);
      setBusy(true);
      const g = gen.current;
      void api()
        .bodyFrames(projectId!, start, start + WINDOW, src || undefined)
        .then((data) => {
          if (g !== gen.current) return;
          if (!data) {
            if (!src) setFailed(true);
          } else loaded.current = [...loaded.current, { src, from: start, to: start + WINDOW, data }];
          repaint.current();
        })
        .finally(() => {
          if (g !== gen.current) return;
          pending.current.delete(key);
          if (mounted.current) setBusy(pending.current.size > 0);
        });
    }
    const onTime = (t: number) => {
      const start = Math.floor(t / WINDOW) * WINDOW;
      fetchWindow('', start);
      // the next window before the playhead gets there
      if (t - start > WINDOW * 0.6) fetchWindow('', start + WINDOW);
      // with the live preview, every frame it draws repaints the view through that frame's own picture move; painting
      // on the clock too drew some frames without it (the skeleton jumped between the zoomed and the plain position)
      if (!stageBus.live) paint(t);
    };
    repaint.current = () => {
      if (alive) paint(playback.time);
    };
    const off = playback.onTime(onTime);
    // the live preview drew a frame (a camera move changes the picture over time): repaint through its picture move
    const offDrawn = stageBus.onDrawn((d) => paint(d.t, d));
    onTime(playback.time);
    return () => {
      alive = false;
      off();
      offDrawn();
    };
  }, [projectId, width, height, cutRev]);

  return (
    <div className="body-view" style={{ width, height }}>
      <canvas ref={canvas} style={{ width, height }} />
      <ObjectsView width={width} height={height} />
      <div className="body-view-badge" role="status">
        {busy && <Loader2 size={11} className="spin" />}
        <span>{failed ? 'AI view unavailable on this server' : busy ? 'AI view: reading the body' : 'AI view: not in the export'}</span>
      </div>
    </div>
  );
}
