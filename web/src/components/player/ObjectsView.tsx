// The AI view's tracked objects (studio/objects.py through /api/projects/:id/objects/frames): each object the AI
// tracked (track_object) drawn over the player as a tinted outline in its colour with its label, so the user sees
// what the effects and find_space use. Editor only, never exported; mounted inside the body view's layer. Outlines
// come per key frame in 30 s windows around the playhead (nothing is computed: only objects already tracked).
import { useEffect, useRef } from 'react';
import { api } from '../../api';
import { playback } from '../../state/playback';
import { useEditor } from '../../state/store';

const WINDOW = 30;

export interface ObjectKey {
  t: number;
  /** box [x0, y0, x1, y1] (fractions), -1 = not seen at this key */
  b: [number, number, number, number];
  /** outline polygons (fractions) */
  poly: [number, number][][];
}
export interface ObjectOutlines {
  object: string;
  label: string;
  colour: string;
  keys: ObjectKey[];
}

/** the key nearest to t, if it is near enough to stand for this moment */
export function nearestKey(keys: ObjectKey[], t: number, within = 0.5): ObjectKey | null {
  let best: ObjectKey | null = null;
  for (const k of keys) if (!best || Math.abs(k.t - t) < Math.abs(best.t - t)) best = k;
  return best && Math.abs(best.t - t) <= within && best.b[0] >= 0 ? best : null;
}

/** "#22d3ee" -> "rgba(34, 211, 238, a)" */
export function tint(hex: string, a: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  const n = m ? parseInt(m[1]!, 16) : 0x22d3ee;
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

export function drawObjects(ctx: CanvasRenderingContext2D, w: number, h: number, objects: ObjectOutlines[], t: number) {
  ctx.clearRect(0, 0, w, h);
  for (const o of objects) {
    const k = nearestKey(o.keys, t);
    if (!k) continue;
    ctx.beginPath();
    for (const poly of k.poly) {
      poly.forEach(([x, y], i) => (i ? ctx.lineTo(x * w, y * h) : ctx.moveTo(x * w, y * h)));
      ctx.closePath();
    }
    ctx.fillStyle = tint(o.colour, 0.22);
    ctx.fill('evenodd');
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = tint(o.colour, 0.95);
    ctx.stroke();
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    const label = o.label.slice(0, 32);
    const x = k.b[0] * w;
    const y = Math.max(14, k.b[1] * h - 6);
    ctx.lineWidth = 3;
    ctx.strokeStyle = 'rgba(10, 10, 12, 0.75)';
    ctx.strokeText(label, x, y);
    ctx.fillStyle = tint(o.colour, 1);
    ctx.fillText(label, x, y);
  }
}

export function ObjectsView({ width, height }: { width: number; height: number }) {
  const projectId = useEditor((s) => s.projectId);
  const cutRev = useEditor((s) => s.project?.timeline?.duration ?? null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const loaded = useRef<{ from: number; at: number; objects: ObjectOutlines[] }[]>([]);

  useEffect(() => {
    loaded.current = [];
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
    const media = api().mediaUrl(projectId, 'cut.mp4') ?? '';
    const base = media.includes('/media/') ? media.slice(0, media.indexOf('/media/')) : '';
    const busy = new Set<number>();
    const fetchWindow = (start: number) => {
      const have = loaded.current.find((l) => l.from === start);
      // a new track appears in the view within 20 s (the AI may track while the user watches)
      if (busy.has(start) || (have && performance.now() - have.at < 20000)) return;
      busy.add(start);
      fetch(`${base}/api/projects/${encodeURIComponent(projectId)}/objects/frames?from=${start}&to=${start + WINDOW}`)
        .then((r) => (r.ok ? (r.json() as Promise<{ objects: ObjectOutlines[] }>) : null))
        .then((d) => {
          if (!alive || !d) return;
          loaded.current = [...loaded.current.filter((l) => l.from !== start), { from: start, at: performance.now(), objects: d.objects ?? [] }];
          paint(playback.time);
        })
        .catch(() => undefined)
        .finally(() => busy.delete(start));
    };
    const paint = (t: number) => {
      const c = canvas.current?.getContext('2d');
      if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const win = loaded.current.find((l) => t >= l.from && t < l.from + WINDOW);
      if (!win) c.clearRect(0, 0, width, height);
      else drawObjects(c, width, height, win.objects, t);
    };
    const onTime = (t: number) => {
      fetchWindow(Math.floor(t / WINDOW) * WINDOW);
      paint(t);
    };
    const off = playback.onTime(onTime);
    onTime(playback.time);
    return () => {
      alive = false;
      off();
    };
  }, [projectId, width, height, cutRev]);

  return <canvas ref={canvas} className="objects-view" style={{ width, height }} />;
}
