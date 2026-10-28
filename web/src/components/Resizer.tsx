import { useRef } from 'react';
import { capturePointer } from '../lib/pointer';

interface Props {
  axis: 'x' | 'y';
  value: number;
  min: number;
  max: number;
  /** grow when dragging left/up (panels on the right/bottom) */
  invert?: boolean;
  onChange(v: number): void;
}

export function Resizer({ axis, value, min, max, invert, onChange }: Props) {
  const start = useRef<{ p: number; v: number } | null>(null);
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
        start.current = { p: axis === 'x' ? e.clientX : e.clientY, v: value };
        document.body.classList.add(axis === 'x' ? 'resizing-x' : 'resizing-y');
      }}
      onPointerMove={(e) => {
        if (!start.current) return;
        const d = (axis === 'x' ? e.clientX : e.clientY) - start.current.p;
        onChange(Math.max(min, Math.min(max, start.current.v + (invert ? -d : d))));
      }}
      onPointerUp={() => {
        start.current = null;
        document.body.classList.remove('resizing-x', 'resizing-y');
      }}
    />
  );
}
