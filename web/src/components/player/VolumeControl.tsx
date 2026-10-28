// Volume: icon (muted / low / high) that toggles mute, plus a custom slider revealed on hover or focus.
// Drag or click to set, mouse wheel over it, arrow keys when focused; M toggles mute globally.
import { useRef } from 'react';
import { capturePointer } from '../../lib/pointer';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { setVolume, toggleMute, usePlayerUi } from './playerUi';

export function VolumeControl() {
  const volume = usePlayerUi((s) => s.volume);
  const muted = usePlayerUi((s) => s.muted);
  const track = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const level = muted ? 0 : volume;
  const pct = Math.round(level * 100);

  const fromPointer = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    setVolume((clientX - r.left) / Math.max(1, r.width));
  };
  const step = (d: number) => setVolume((muted ? 0 : volume) + d);

  return (
    <div className="vol">
      <button
        className="icon-btn"
        onClick={toggleMute}
        title={`${muted ? 'Unmute' : 'Mute'} (M)`}
        aria-label={muted ? 'Unmute' : 'Mute'}
        aria-pressed={muted}
      >
        {level === 0 ? <VolumeX size={15} /> : level < 0.5 ? <Volume1 size={15} /> : <Volume2 size={15} />}
      </button>
      <div
        className="vol-slider"
        role="slider"
        tabIndex={0}
        aria-label="Volume"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={`${pct}%`}
        title={`Volume ${pct}%`}
        onPointerDown={(e) => {
          dragging.current = true;
          capturePointer(e.currentTarget as HTMLElement, e.pointerId);
          fromPointer(e.clientX);
        }}
        onPointerMove={(e) => dragging.current && fromPointer(e.clientX)}
        onPointerUp={() => (dragging.current = false)}
        onWheel={(e) => step(e.deltaY < 0 ? 0.05 : -0.05)}
        onKeyDown={(e) => {
          const map: Record<string, number> = { ArrowUp: 0.05, ArrowRight: 0.05, ArrowDown: -0.05, ArrowLeft: -0.05, PageUp: 0.2, PageDown: -0.2 };
          if (e.key in map) step(map[e.key]);
          else if (e.key === 'Home') setVolume(0);
          else if (e.key === 'End') setVolume(1);
          else return;
          e.preventDefault();
          e.stopPropagation();
        }}
      >
        <div className="vol-track" ref={track}>
          <div className="vol-fill" style={{ width: `${pct}%` }} />
          <div className="vol-thumb" style={{ left: `${pct}%` }} />
        </div>
      </div>
    </div>
  );
}
