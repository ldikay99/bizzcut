import { useEffect, useRef } from 'react';
import { formatRuler } from '../../model/time';
import type { PlaybackState } from '../../state/playback';
import { playback } from '../../state/playback';
import type { Viewport } from './viewport';
import { HEADER_W, RULER_H, tickSteps } from './viewport';

/** Canvas ruler: ticks, time labels, cut markers and loop region. Redrawn on scroll/zoom only. */
export function Ruler({ vp, cuts, fps }: { vp: Viewport; cuts: number[]; fps: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    let loop: PlaybackState = playback.st;
    const draw = () => {
      const { scrollLeft, width, pps } = vp.st;
      const w = Math.max(1, width - HEADER_W);
      const dpr = window.devicePixelRatio || 1;
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(RULER_H * dpr)) {
        cv.width = Math.round(w * dpr);
        cv.height = Math.round(RULER_H * dpr);
        cv.style.width = `${w}px`;
        cv.style.height = `${RULER_H}px`;
      }
      const g = cv.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, RULER_H);
      const t0 = scrollLeft / pps;
      const t1 = (scrollLeft + w) / pps;
      // loop region
      if (loop.loopOut > loop.loopIn) {
        const a = loop.loopIn * pps - scrollLeft;
        const b = loop.loopOut * pps - scrollLeft;
        g.fillStyle = loop.loop ? 'rgba(255,214,10,0.18)' : 'rgba(255,255,255,0.05)';
        g.fillRect(a, 0, b - a, RULER_H);
        g.fillStyle = loop.loop ? '#ffd60a' : 'rgba(255,255,255,0.25)';
        g.fillRect(a, 0, 2, RULER_H);
        g.fillRect(b - 2, 0, 2, RULER_H);
      }
      const { major, minor, frames } = tickSteps(pps, fps);
      g.strokeStyle = 'rgba(255,255,255,0.18)';
      g.beginPath();
      for (let t = Math.floor(t0 / minor) * minor; t <= t1; t += minor) {
        const x = Math.round(t * pps - scrollLeft) + 0.5;
        g.moveTo(x, RULER_H - 6);
        g.lineTo(x, RULER_H);
      }
      g.stroke();
      g.strokeStyle = 'rgba(255,255,255,0.45)';
      g.fillStyle = 'rgba(255,255,255,0.7)';
      g.font = '10px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
      g.textBaseline = 'top';
      g.beginPath();
      const first = Math.floor(t0 / major) * major;
      for (let i = 0, t = first; t <= t1 + major; i++, t = first + i * major) {
        const x = Math.round(t * pps - scrollLeft) + 0.5;
        g.moveTo(x, RULER_H - 13);
        g.lineTo(x, RULER_H);
        g.fillText(formatRuler(t + 1e-6, frames, fps), x + 3, 4);
      }
      g.stroke();
      // cut markers
      g.fillStyle = '#ff5b5b';
      for (const c of cuts) {
        if (c < t0 - 1 || c > t1 + 1) continue;
        const x = c * pps - scrollLeft;
        g.beginPath();
        g.moveTo(x - 4, RULER_H - 9);
        g.lineTo(x + 4, RULER_H - 9);
        g.lineTo(x, RULER_H - 3);
        g.closePath();
        g.fill();
      }
    };
    const offVp = vp.subscribe(draw);
    const offPb = playback.onState((s) => {
      if (s.loop !== loop.loop || s.loopIn !== loop.loopIn || s.loopOut !== loop.loopOut) {
        loop = s;
        draw();
      }
    });
    return () => {
      offVp();
      offPb();
    };
  }, [vp, cuts, fps]);
  return <canvas ref={ref} className="ruler-canvas" />;
}
