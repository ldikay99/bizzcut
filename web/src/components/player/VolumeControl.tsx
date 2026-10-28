// Volume: icon (muted / low / high) that toggles mute, plus a custom slider revealed on hover or keyboard focus.
// It closes shortly after the pointer leaves (not while dragging), on Escape and on a click elsewhere.
// Drag or click to set, mouse wheel over it, arrow keys when focused; M toggles mute globally.
import { useEffect, useRef, useState } from 'react';
import { Volume1, Volume2, VolumeX } from 'lucide-react';
import { capturePointer } from '../../lib/pointer';
import { setVolume, toggleMute, usePlayerUi } from './playerUi';

const CLOSE_DELAY = 400;

export function VolumeControl() {
  const volume = usePlayerUi((s) => s.volume);
  const muted = usePlayerUi((s) => s.muted);
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const slider = useRef<HTMLDivElement>(null);
  const dragging = useRef(false);
  const closeTimer = useRef<number | undefined>(undefined);
  const level = muted ? 0 : volume;
  const pct = Math.round(level * 100);

  const cancelClose = () => window.clearTimeout(closeTimer.current);
  const closeSoon = () => {
    cancelClose();
    closeTimer.current = window.setTimeout(() => {
      if (!dragging.current) setOpen(false);
    }, CLOSE_DELAY);
  };
  const closeNow = () => {
    cancelClose();
    setOpen(false);
    if (wrap.current?.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
  };

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) closeNow();
    };
    window.addEventListener('pointerdown', outside, true);
    return () => window.removeEventListener('pointerdown', outside, true);
  }, [open]);
  useEffect(() => () => cancelClose(), []);

  const fromPointer = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    setVolume((clientX - r.left) / Math.max(1, r.width));
  };
  const step = (d: number) => setVolume((muted ? 0 : volume) + d);

  return (
    <div
      ref={wrap}
      className={`vol ${open ? 'open' : ''}`}
      onPointerEnter={() => {
        cancelClose();
        setOpen(true);
      }}
      onPointerLeave={closeSoon}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && open) {
          e.stopPropagation();
          closeNow();
        }
      }}
    >
      <button
        className="icon-btn"
        onClick={toggleMute}
        onFocus={(e) => e.currentTarget.matches(':focus-visible') && setOpen(true)}
        title={`${muted ? 'Unmute' : 'Mute'} (M) - hover for the volume slider`}
        aria-label={muted ? 'Unmute' : 'Mute'}
        aria-pressed={muted}
      >
        {level === 0 ? <VolumeX size={15} /> : level < 0.5 ? <Volume1 size={15} /> : <Volume2 size={15} />}
      </button>
      <div
        ref={slider}
        className="vol-slider"
        role="slider"
        tabIndex={open ? 0 : -1}
        aria-hidden={!open}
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
        onPointerUp={() => {
          dragging.current = false;
          // released outside the control: close like a normal leave
          if (!wrap.current?.matches(':hover')) closeSoon();
        }}
        onLostPointerCapture={() => (dragging.current = false)}
        onWheel={(e) => step(e.deltaY < 0 ? 0.05 : -0.05)}
        onBlur={(e) => {
          if (!wrap.current?.contains(e.relatedTarget as Node)) closeSoon();
        }}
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
