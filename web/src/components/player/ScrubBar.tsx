import { useEffect, useRef } from 'react';
import { capturePointer } from '../../lib/pointer';
import { formatTime } from '../../model/time';
import { playback } from '../../state/playback';
import { useEditor } from '../../state/store';

/** Thin seek bar above the transport (also the main scrubber in fullscreen). Updated outside React. */
export function ScrubBar() {
  const duration = useEditor((s) => s.duration);
  const cuts = useEditor((s) => s.project?.timeline?.cuts);
  const fill = useRef<HTMLDivElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);

  useEffect(
    () =>
      playback.onTime((t) => {
        if (fill.current) fill.current.style.transform = `scaleX(${duration > 0 ? Math.min(1, t / duration) : 0})`;
      }),
    [duration],
  );

  const timeAt = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.max(0, Math.min(1, (clientX - r.left) / r.width)) * duration;
  };
  const showTip = (clientX: number) => {
    const r = bar.current!.getBoundingClientRect();
    const el = tip.current;
    if (!el) return;
    el.style.display = 'block';
    el.style.left = `${Math.max(0, Math.min(r.width, clientX - r.left))}px`;
    el.textContent = formatTime(timeAt(clientX));
  };

  return (
    <div
      ref={bar}
      className="scrub"
      role="slider"
      aria-label="Seek"
      aria-valuemin={0}
      aria-valuemax={Math.round(duration)}
      tabIndex={-1}
      onPointerDown={(e) => {
        dragging.current = true;
        capturePointer(e.currentTarget as HTMLElement, e.pointerId);
        playback.pause();
        playback.seek(timeAt(e.clientX));
      }}
      onPointerMove={(e) => {
        showTip(e.clientX);
        if (dragging.current) playback.seek(timeAt(e.clientX));
      }}
      onPointerUp={() => (dragging.current = false)}
      onPointerLeave={() => {
        if (tip.current) tip.current.style.display = 'none';
      }}
    >
      <div className="scrub-track">
        <div ref={fill} className="scrub-fill" />
        {duration > 0 &&
          cuts?.map((c) => <span key={c} className="scrub-cut" style={{ left: `${(c / duration) * 100}%` }} />)}
      </div>
      <div ref={tip} className="scrub-tip mono" />
    </div>
  );
}
