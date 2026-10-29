// Inside a media clip on the timeline: the frames of its file (filmstrip, one decode on the server) at the file times
// the clip shows - trims, speed and synced clips that follow the cut included - and its waveform. Drawn only for clips
// in view (the lane virtualises them); the strip and the peaks are fetched once per file.
import { memo, useEffect, useRef, useSyncExternalStore } from 'react';
import type { Clip } from '../../api/types';
import { fileTime, sourceAt } from '../../model/mediaClip';
import { mediaSource, mediaVersion, onMediaSources } from '../../preview/mediaSources';
import { useEditor } from '../../state/store';
import { ROW_H } from './viewport';

const peaksCache = new Map<string, Promise<{ rate: number; peaks: number[] } | null>>();
function peaksOf(url: string) {
  let p = peaksCache.get(url);
  if (!p) {
    p = fetch(url)
      .then((r) => (r.ok ? (r.json() as Promise<{ rate: number; peaks: number[] }>) : null))
      .catch(() => null);
    peaksCache.set(url, p);
  }
  return p;
}

export const MediaClipArt = memo(function MediaClipArt({ c, pps, width }: { c: Clip; pps: number; width: number }) {
  useSyncExternalStore(onMediaSources, mediaVersion);
  const tl = useEditor((s) => s.project?.timeline ?? null);
  const src = mediaSource(String(c.src ?? ''));
  const h = ROW_H - 2;
  const o = c as unknown as Record<string, unknown>;
  const at = (x: number) => {
    const t = c.start + x / pps;
    return fileTime(o, t - c.start, t, (u) => sourceAt(tl, u));
  };
  const canvas = useRef<HTMLCanvasElement>(null);
  const peaksUrl = src?.peaks ?? null;
  const dur = src?.duration ?? null;
  const W = Math.min(4096, Math.max(1, Math.round(width)));
  useEffect(() => {
    const cv = canvas.current;
    if (!cv || !peaksUrl) return;
    let on = true;
    void peaksOf(peaksUrl).then((d) => {
      if (!on || !d || !cv) return;
      const g = cv.getContext('2d');
      if (!g) return;
      cv.width = W;
      cv.height = 16;
      g.clearRect(0, 0, W, 16);
      g.fillStyle = 'rgba(255,255,255,0.78)';
      for (let x = 0; x < W; x++) {
        const t0 = at((x * width) / W);
        const t1 = at(((x + 1) * width) / W);
        const a = Math.max(0, Math.floor(Math.min(t0, t1) * d.rate));
        const b = Math.max(a + 1, Math.ceil(Math.max(t0, t1) * d.rate));
        let m = 0;
        for (let i = a; i < b && i < d.peaks.length; i++) m = Math.max(m, d.peaks[i]);
        const y = Math.max(0.5, m * 15);
        g.fillRect(x, 16 - y, 1, y);
      }
    });
    return () => {
      on = false;
    };
    // the shape of the clip in the file decides it (not every render)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [peaksUrl, W, pps, c.start, c.end, c.in, c.speed, c.sync, c.offset, tl]);
  const strip = src?.strip ?? null;
  const tiles: { x: number; j: number }[] = [];
  if (strip && dur) {
    const tw = Math.max(8, (h * strip.fw) / strip.fh);
    const n = Math.min(80, Math.ceil(width / tw));
    for (let k = 0; k < n; k++) {
      const x = k * tw;
      const ft = at(x + tw / 2);
      tiles.push({ x, j: Math.max(0, Math.min(strip.n - 1, Math.floor((ft / dur) * strip.n))) });
    }
  }
  const tw = strip ? Math.max(8, (h * strip.fw) / strip.fh) : 0;
  return (
    <div className="media-art" aria-hidden>
      {strip &&
        tiles.map((t) => (
          <span
            key={t.x}
            className="media-tile"
            style={{
              left: t.x,
              width: tw,
              backgroundImage: `url("${strip.url}")`,
              backgroundSize: `${strip.n * tw}px ${h}px`,
              backgroundPosition: `${-t.j * tw}px 0`,
            }}
          />
        ))}
      {!strip && src?.kind === 'image' && src.url && <span className="media-still" style={{ backgroundImage: `url("${src.url}")` }} />}
      {peaksUrl && <canvas ref={canvas} className="media-wave" style={{ width }} />}
    </div>
  );
});
