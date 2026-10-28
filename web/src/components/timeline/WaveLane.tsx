import { useEffect, useRef, useState } from 'react';
import type { Word } from '../../api/types';
import type { Peaks } from '../../lib/waveform';
import { loadPeaks } from '../../lib/waveform';
import { lowerBound } from '../../model/time';
import type { Viewport } from './viewport';
import { HEADER_W, WAVE_H } from './viewport';

/** Voice waveform + word ticks (and words when zoomed in), drawn for the visible window only. */
export function WaveLane({ vp, projectId, mediaUrl, words, width }: {
  vp: Viewport;
  projectId: string;
  mediaUrl: string | null;
  words: Word[];
  width: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [peaks, setPeaks] = useState<Peaks | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'none'>('loading');

  useEffect(() => {
    let on = true;
    setState('loading');
    loadPeaks(projectId, mediaUrl).then((p) => {
      if (!on) return;
      setPeaks(p);
      setState(p ? 'ready' : 'none');
    });
    return () => {
      on = false;
    };
  }, [projectId, mediaUrl]);

  useEffect(() => {
    const cv = ref.current;
    if (!cv) return;
    const starts = Float64Array.from(words, (w) => w.s);
    const draw = () => {
      const { scrollLeft, width: vw, pps } = vp.st;
      const w = Math.max(1, vw - HEADER_W);
      const h = WAVE_H;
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
      const t0 = scrollLeft / pps;
      const t1 = (scrollLeft + w) / pps;
      const mid = h / 2 - 6;
      // word spans as soft blocks
      const i0 = Math.max(0, lowerBound(starts, t0) - 1);
      g.fillStyle = 'rgba(89,214,107,0.10)';
      for (let i = i0; i < words.length && words[i].s <= t1; i++) {
        const x = words[i].s * pps - scrollLeft;
        g.fillRect(x, 4, Math.max(1, (words[i].e - words[i].s) * pps), h - 20);
      }
      if (peaks) {
        g.fillStyle = 'rgba(120,220,140,0.85)';
        const { rate, peaks: pk } = peaks;
        for (let x = 0; x < w; x++) {
          const a = Math.floor(((scrollLeft + x) / pps) * rate);
          const b = Math.max(a + 1, Math.floor(((scrollLeft + x + 1) / pps) * rate));
          if (a >= pk.length) break;
          let m = 0;
          for (let k = a; k < b && k < pk.length; k++) if (pk[k] > m) m = pk[k];
          const amp = m * (mid - 3);
          g.fillRect(x, mid - amp, 1, Math.max(1, amp * 2));
        }
      } else {
        g.fillStyle = 'rgba(255,255,255,0.08)';
        g.fillRect(0, mid, w, 1);
      }
      // word ticks + text when there is room
      g.fillStyle = 'rgba(255,255,255,0.5)';
      const showText = pps >= 70;
      g.font = '10px system-ui, sans-serif';
      g.textBaseline = 'bottom';
      let lastTextEnd = -1e9;
      for (let i = i0; i < words.length && words[i].s <= t1; i++) {
        const x = Math.round(words[i].s * pps - scrollLeft);
        g.fillRect(x, h - 14, 1, 5);
        if (showText && x > lastTextEnd + 2) {
          const tw = g.measureText(words[i].w).width;
          const room = (words[i].e - words[i].s) * pps + 8;
          if (tw <= room + 20) {
            g.fillStyle = 'rgba(255,255,255,0.75)';
            g.fillText(words[i].w, x + 2, h - 1);
            g.fillStyle = 'rgba(255,255,255,0.5)';
            lastTextEnd = x + tw;
          }
        }
      }
    };
    return vp.subscribe(draw);
  }, [vp, peaks, words]);

  return (
    <div className="lane wave-lane" style={{ height: WAVE_H, width }}>
      <div className="lane-head">
        <span className="dot" style={{ background: '#59d66b' }} />
        Voice
        {state === 'loading' && <span className="muted small"> · decoding…</span>}
        {state === 'none' && <span className="muted small"> · no audio</span>}
      </div>
      <canvas ref={ref} className="wave-canvas" />
    </div>
  );
}
