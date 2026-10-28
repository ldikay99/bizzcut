// Small status pieces of the dashboard cards: a progress ring and the state pill.
import { Loader2, TriangleAlert } from 'lucide-react';
import type { ProjectState } from '../../lib/dashboard';

/** Circular progress (0..1); indeterminate spins when the fraction is unknown. */
export function ProgressRing({ fraction, size = 54, stroke = 4, indeterminate = false, label }: { fraction: number; size?: number; stroke?: number; indeterminate?: boolean; label?: string }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <div className={`ring ${indeterminate ? 'indeterminate' : ''}`} style={{ width: size, height: size }} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={indeterminate ? undefined : Math.round(f * 100)} aria-label={label}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          className="ring-bar"
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={indeterminate ? c * 0.72 : c * (1 - Math.max(0.02, f))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      {!indeterminate && <span className="ring-text mono">{Math.round(f * 100)}%</span>}
    </div>
  );
}

export function StatePill({ state, label }: { state: ProjectState | 'uploading' | 'paused' | 'offline' | 'error'; label: string }) {
  const icon =
    state === 'processing' || state === 'uploading' ? <Loader2 size={11} className="spin" /> : state === 'failed' || state === 'error' || state === 'incomplete' ? <TriangleAlert size={11} /> : <span className="pill-dot" />;
  return (
    <span className={`pill pill-${state}`}>
      {icon}
      <span className="ellipsis">{label}</span>
    </span>
  );
}
