import { useRef } from 'react';
import { capturePointer } from '../lib/pointer';

/** fired on window when a splitter drag ends (panels that hold their layout during the drag re-measure) */
export const RESIZE_END = 'reel:resize-end';

interface Props {
  axis: 'x' | 'y';
  value: number;
  min: number;
  max: number;
  /** grow when dragging left/up (panels on the right/bottom) */
  invert?: boolean;
  onChange(v: number): void;
  /** while dragging: show the size without committing it (the commit happens on release) */
  onPreview?(v: number): void;
}

export function Resizer({ axis, value, min, max, invert, onChange, onPreview }: Props) {
  const start = useRef<{ p: number; v: number; last: number } | null>(null);
  const end = () => {
    const s = start.current;
    if (s && onPreview && s.last !== s.v) onChange(s.last);
    start.current = null;
    document.body.classList.remove('resizing-x', 'resizing-y');
    window.dispatchEvent(new Event(RESIZE_END));
  };
  return (
    <div
      className={`resizer resizer-${axis}`}
      role="separator"
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-valuenow={value}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 40 : 10;
        const dec = axis === 'x' ? 'ArrowLeft' : 'ArrowUp';
        const inc = axis === 'x' ? 'ArrowRight' : 'ArrowDown';
        if (e.key !== dec && e.key !== inc) return;
        e.preventDefault();
        e.stopPropagation();
        const d = (e.key === inc ? step : -step) * (invert ? -1 : 1);
        onChange(Math.max(min, Math.min(max, value + d)));
      }}
      onPointerDown={(e) => {
        capturePointer(e.target as HTMLElement, e.pointerId);
        start.current = { p: axis === 'x' ? e.clientX : e.clientY, v: value, last: value };
        document.body.classList.add(axis === 'x' ? 'resizing-x' : 'resizing-y');
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const d = (axis === 'x' ? e.clientX : e.clientY) - start.current.p;
        const v = Math.max(min, Math.min(max, start.current.v + (invert ? -d : d)));
        if (v === start.current.last) return;
        start.current.last = v;
        if (onPreview) onPreview(v);
        else onChange(v);
      }}
      onPointerUp={end}
      onPointerCancel={end}
    />
  );
}
