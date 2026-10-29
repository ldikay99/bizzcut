// The two ranges of a footage piece or a media clip, explicit and editable: where it is ON THE TIMELINE (edit seconds)
// and which part OF THE FILE it shows (file seconds), with frame steps and a small filmstrip of the whole file to pick
// the in / out by eye (click near a handle, or drag it).
import { useEffect, useRef, useState } from 'react';
import { capturePointer } from '../../lib/pointer';
import { thumbnail } from '../../lib/thumbnails';
import { sealHistory } from '../../state/actions';
import { NumberControl } from '../fields/Controls';

export interface RangeEdit {
  start?: number;
  end?: number;
  in?: number;
  out?: number;
}

const fmt = (t: number) => {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, '0')}`;
};

function TimeInput({ value, fps, label, disabled, onChange }: { value: number; fps: number; label: string; disabled?: boolean; onChange(v: number): void }) {
  const r = (x: number) => Math.round(x * 1000) / 1000;
  return (
    <div className="range-time" aria-label={label}>
      <button className="btn btn-small" title={`${label}: one frame earlier`} disabled={disabled} onClick={() => onChange(r(value - 1 / fps))}>
        -1f
      </button>
      {disabled ? <span className="mono range-ro">{value.toFixed(3)}</span> : <NumberControl value={r(value)} min={0} step={1 / fps} onChange={(v) => v !== null && onChange(v)} />}
      <button className="btn btn-small" title={`${label}: one frame later`} disabled={disabled} onClick={() => onChange(r(value + 1 / fps))}>
        +1f
      </button>
    </div>
  );
}

/** A filmstrip of the whole file with the in / out handles: click or drag to pick them. */
function FileScrub({ url, duration, inn, out, disabled, onChange, strip }: {
  url: string | null;
  duration: number;
  inn: number;
  out: number;
  disabled?: boolean;
  onChange(p: { in?: number; out?: number }, gesture: string): void;
  strip?: { url: string; n: number; fw: number; fh: number } | null;
}) {
  const N = 8;
  const [thumbs, setThumbs] = useState<(string | null)[]>([]);
  const box = useRef<HTMLDivElement>(null);
  const drag = useRef<'in' | 'out' | null>(null);
  const gesture = useRef('');
  useEffect(() => {
    if (strip || !url || !(duration > 0)) return;
    let on = true;
    void Promise.all(Array.from({ length: N }, (_, k) => thumbnail(url, ((k + 0.5) * duration) / N, 64))).then((u) => on && setThumbs(u));
    return () => {
      on = false;
    };
  }, [url, duration, strip]);
  if (!(duration > 0)) return null;
  const at = (clientX: number) => {
    const r = box.current!.getBoundingClientRect();
    return Math.max(0, Math.min(duration, ((clientX - r.left) / Math.max(1, r.width)) * duration));
  };
  const pct = (t: number) => `${(Math.max(0, Math.min(duration, t)) / duration) * 100}%`;
  return (
    <div
      ref={box}
      className={`file-scrub ${disabled ? 'off' : ''}`}
      title="The whole file: the bright part is what is shown. Click or drag near a handle to move the in / out"
      onPointerDown={(e) => {
        if (disabled || e.button !== 0) return;
        const t = at(e.clientX);
        drag.current = Math.abs(t - inn) <= Math.abs(t - out) ? 'in' : 'out';
        gesture.current = `${Date.now()}-${Math.random()}`;
        capturePointer(e.currentTarget, e.pointerId);
        onChange({ [drag.current]: t }, gesture.current);
      }}
      onPointerMove={(e) => {
        if (drag.current) onChange({ [drag.current]: at(e.clientX) }, gesture.current);
      }}
      onPointerUp={(e) => {
        if (!drag.current) return;
        onChange({ [drag.current]: at(e.clientX) }, gesture.current);
        drag.current = null;
        sealHistory();
      }}
    >
      <div className="file-scrub-frames">
        {strip
          ? Array.from({ length: N }, (_, k) => {
              const j = Math.min(strip.n - 1, Math.floor(((k + 0.5) / N) * strip.n));
              return <span key={k} className="file-scrub-tile" style={{ backgroundImage: `url("${strip.url}")`, backgroundSize: `${strip.n * 100}% 100%`, backgroundPosition: `${(j / Math.max(1, strip.n - 1)) * 100}% 0` }} />;
            })
          : Array.from({ length: N }, (_, k) => (thumbs[k] ? <img key={k} src={thumbs[k]!} alt="" draggable={false} /> : <span key={k} className="file-scrub-tile" />))}
      </div>
      <div className="file-scrub-shade" style={{ left: 0, width: pct(inn) }} />
      <div className="file-scrub-shade" style={{ left: pct(out), right: 0 }} />
      <div className="file-scrub-h" style={{ left: pct(inn) }} />
      <div className="file-scrub-h" style={{ left: pct(out) }} />
    </div>
  );
}

/**
 * "On the timeline: from / to" and "From the file: from / to", editable. `onChange(patch, label, coalesce)` gets the
 * one value that changed (edit seconds for start / end, file seconds for in / out).
 */
export function RangeFields({ id, start, end, inn, out, fps, fileUrl, fileDuration, strip, speed, fileLocked, fileNote, onChange }: {
  id: string;
  start: number;
  end: number;
  inn: number;
  out: number;
  fps: number;
  fileUrl: string | null;
  fileDuration: number | null;
  strip?: { url: string; n: number; fw: number; fh: number } | null;
  speed?: number;
  /** the file range follows something else (a synced clip): shown, not edited */
  fileLocked?: boolean;
  fileNote?: string;
  onChange(p: RangeEdit, label: string, coalesce?: string): void;
}) {
  return (
    <div className="range-fields">
      <div className="range-row">
        <span className="range-label">On the timeline</span>
        <span className="range-pair">
          <TimeInput label="Timeline from" value={start} fps={fps} onChange={(v) => onChange({ start: v }, `Moved to ${fmt(v)} on the timeline`, `tl-start:${id}`)} />
          <span className="muted">to</span>
          <TimeInput label="Timeline to" value={end} fps={fps} onChange={(v) => onChange({ end: v }, `Ends at ${fmt(v)} on the timeline`, `tl-end:${id}`)} />
        </span>
      </div>
      <div className="range-row">
        <span className="range-label">From the file</span>
        <span className="range-pair">
          <TimeInput label="File from" value={inn} fps={fps} disabled={fileLocked} onChange={(v) => onChange({ in: v }, `Shows the file from ${fmt(v)}`, `f-in:${id}`)} />
          <span className="muted">to</span>
          <TimeInput label="File to" value={out} fps={fps} disabled={fileLocked} onChange={(v) => onChange({ out: v }, `Shows the file up to ${fmt(v)}`, `f-out:${id}`)} />
        </span>
      </div>
      <div className="muted small">
        {(end - start).toFixed(2)} s on the timeline · {(out - inn).toFixed(2)} s of the file{speed && speed !== 1 ? ` · speed ${speed}x` : ''}
        {fileNote ? ` · ${fileNote}` : ''}
      </div>
      {fileDuration ? (
        <FileScrub
          url={fileUrl}
          duration={fileDuration}
          inn={inn}
          out={out}
          strip={strip}
          disabled={fileLocked}
          onChange={(p, g) => onChange(p, p.in !== undefined ? `Shows the file from ${fmt(p.in)}` : `Shows the file up to ${fmt(p.out ?? 0)}`, `scrub:${id}:${g}`)}
        />
      ) : null}
    </div>
  );
}
