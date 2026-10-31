// The AI view: what the connected AI "sees" of the person (studio/body.py through /api/projects/:id/body) drawn over
// the player - the skeleton, the hands, the protected regions (head, face, chest, hands: never covered by a graphic)
// and the free zones where graphics fit. Editor only: it is never part of the export. Samples come every 0.2 s,
// fetched in 30 s windows around the playhead (the server tracks a window the first time, then answers from its cache).
import { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { api } from '../../api';
import type { BodyFrames, BodySample } from '../../api/api';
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
  from: number;
  to: number;
  data: BodyFrames;
}

/** the sample nearest to t (samples sorted by time) */
function nearest(list: BodySample[], t: number): BodySample | null {
  if (!list.length) return null;
  let lo = 0;
  let hi = list.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (list[mid]!.t < t) lo = mid + 1;
    else hi = mid;
  }
  const a = list[Math.max(0, lo - 1)]!;
  const b = list[lo]!;
  return Math.abs(a.t - t) <= Math.abs(b.t - t) ? a : b;
}

function draw(ctx: CanvasRenderingContext2D, w: number, h: number, s: BodySample | null, data: BodyFrames) {
  ctx.clearRect(0, 0, w, h);
  if (!s) return;
  ctx.lineWidth = 1.5;
  for (const [x0, y0, x1, y1] of s.z) {
    ctx.fillStyle = COLORS.zone;
    ctx.strokeStyle = COLORS.zoneLine;
    ctx.fillRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h);
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(x0 * w + 0.5, y0 * h + 0.5, (x1 - x0) * w - 1, (y1 - y0) * h - 1);
    ctx.setLineDash([]);
  }
  for (const r of s.r) {
    const [x0, y0, x1, y1] = r.b;
    ctx.fillStyle = COLORS.region;
    ctx.strokeStyle = COLORS.regionLine;
    ctx.fillRect(x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h);
    ctx.strokeRect(x0 * w + 0.5, y0 * h + 0.5, (x1 - x0) * w - 1, (y1 - y0) * h - 1);
    ctx.fillStyle = COLORS.regionLine;
    ctx.font = '600 10px Inter, system-ui, sans-serif';
    ctx.fillText(r.k, x0 * w + 4, y0 * h + 12);
  }
  const p = s.p;
  if (p) {
    ctx.strokeStyle = COLORS.bone;
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    for (const [a, b] of data.skeleton) {
      const A = p[a];
      const B = p[b];
      if (!A || !B) continue;
      ctx.beginPath();
      ctx.moveTo(A[0] * w, A[1] * h);
      ctx.lineTo(B[0] * w, B[1] * h);
      ctx.stroke();
    }
    ctx.fillStyle = COLORS.joint;
    for (const q of p) {
      if (!q) continue;
      ctx.beginPath();
      ctx.arc(q[0] * w, q[1] * h, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.strokeStyle = COLORS.hand;
  ctx.lineWidth = 1.5;
  for (const hand of s.h) {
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
  const pending = useRef(new Set<number>());
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  // a new project or a new cut: what was fetched no longer matches the picture
  useEffect(() => {
    loaded.current = [];
    pending.current.clear();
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
    const fetchWindow = (start: number) => {
      if (pending.current.has(start) || loaded.current.some((l) => l.from === start)) return;
      pending.current.add(start);
      setBusy(true);
      void api()
        .bodyFrames(projectId, start, start + WINDOW)
        .then((data) => {
          if (!alive) return;
          if (!data) setFailed(true);
          else loaded.current = [...loaded.current, { from: start, to: start + WINDOW, data }];
          paint(playback.time);
        })
        .finally(() => {
          pending.current.delete(start);
          if (alive) setBusy(pending.current.size > 0);
        });
    };
    const paint = (t: number) => {
      const c = canvas.current?.getContext('2d');
      if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const win = loaded.current.find((l) => t >= l.from && t < l.to);
      if (!win) {
        c.clearRect(0, 0, width, height);
        return;
      }
      draw(c, width, height, nearest(win.data.samples, t), win.data);
    };
    const onTime = (t: number) => {
      const start = Math.floor(t / WINDOW) * WINDOW;
      fetchWindow(start);
      // the next window before the playhead gets there
      if (t - start > WINDOW * 0.6) fetchWindow(start + WINDOW);
      paint(t);
    };
    const off = playback.onTime(onTime);
    onTime(playback.time);
    return () => {
      alive = false;
      off();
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
