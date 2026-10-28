// Small form controls shared by the inspector and the settings panels. Continuous controls call onChange on
// every move (the caller coalesces them into one history entry) and seal the entry on release.
import { useEffect, useId, useState } from 'react';
import { Crosshair } from 'lucide-react';
import { formatTime, parseTime } from '../../model/time';
import { sealHistory } from '../../state/actions';
import { Select } from './Select';
import { playback } from '../../state/playback';

export function Field({ label, help, children, htmlFor }: { label: string; help?: string; children: React.ReactNode; htmlFor?: string }) {
  return (
    <div className="field">
      <label className="field-label" htmlFor={htmlFor} title={help}>
        {label}
      </label>
      <div className="field-body">{children}</div>
      {help && <div className="field-help">{help}</div>}
    </div>
  );
}

function toNum(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

export function NumberControl({
  id, value, placeholder, min, max, step, int, onChange,
}: {
  id?: string;
  value: unknown;
  placeholder?: number | null;
  min?: number;
  max?: number;
  step?: number;
  int?: boolean;
  onChange(v: number | null): void;
}) {
  const n = toNum(value);
  const shown = n ?? toNum(placeholder);
  const [text, setText] = useState(n === null ? '' : String(n));
  useEffect(() => setText(n === null ? '' : String(n)), [n]);
  const st = step ?? (int ? 1 : 0.01);
  const hasRange = min !== undefined && max !== undefined && max - min < 1e6;
  const commitText = (s: string) => {
    if (s.trim() === '') return onChange(null);
    let v = Number(s);
    if (!Number.isFinite(v)) return setText(n === null ? '' : String(n));
    if (int) v = Math.round(v);
    onChange(v);
  };
  return (
    <div className="num">
      {hasRange && (
        <input
          type="range"
          className={`slider ${n === null ? 'is-default' : ''}`}
          min={min}
          max={max}
          step={st}
          value={shown ?? min}
          onChange={(e) => onChange(int ? Math.round(Number(e.target.value)) : Number(e.target.value))}
          onPointerUp={sealHistory}
          onKeyUp={sealHistory}
          aria-label="slider"
        />
      )}
      <input
        id={id}
        className="input num-input mono"
        inputMode="decimal"
        value={text}
        placeholder={placeholder === null || placeholder === undefined ? '' : String(placeholder)}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => {
          commitText(e.target.value);
          sealHistory();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commitText((e.target as HTMLInputElement).value);
          else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const base = shown ?? 0;
            const mult = e.shiftKey ? 10 : 1;
            let v = base + (e.key === 'ArrowUp' ? st : -st) * mult;
            if (min !== undefined) v = Math.max(min, v);
            if (max !== undefined) v = Math.min(max, v);
            v = int ? Math.round(v) : Math.round(v * 1e4) / 1e4;
            onChange(v);
          }
          e.stopPropagation();
        }}
      />
    </div>
  );
}

export function ColorControl({ value, placeholder, onChange }: { value: unknown; placeholder?: string | null; onChange(v: string | null): void }) {
  const v = typeof value === 'string' && value ? value : '';
  const norm = (s: string) => (s.startsWith('#') ? s : `#${s}`);
  const shown = v ? norm(v) : placeholder ? norm(String(placeholder)) : '#ffffff';
  const [text, setText] = useState(v);
  useEffect(() => setText(v), [v]);
  return (
    <div className="row color">
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(shown) ? shown : '#ffffff'} onChange={(e) => onChange(e.target.value.toUpperCase())} onBlur={sealHistory} aria-label="color" />
      <input
        className="input mono grow"
        value={text}
        placeholder={placeholder ?? ''}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => {
          const s = e.target.value.trim();
          if (!s) onChange(null);
          else if (/^#?[0-9a-f]{6}$/i.test(s)) onChange(norm(s).toUpperCase());
          else setText(v);
          sealHistory();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          e.stopPropagation();
        }}
      />
      {v && (
        <button className="link small" onClick={() => onChange(null)}>
          reset
        </button>
      )}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange(v: boolean): void; label?: string }) {
  const id = useId();
  return (
    <label className="toggle" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="toggle-track" aria-hidden />
      {label && <span>{label}</span>}
    </label>
  );
}

export function SelectControl({ value, options, placeholder, onChange, id }: {
  id?: string;
  value: unknown;
  options: string[];
  placeholder?: string | null;
  onChange(v: string | null): void;
}) {
  const v = value === null || value === undefined ? '' : String(value);
  const opts = v && !options.includes(v) ? [...options, v] : options;
  return (
    <Select
      id={id}
      value={v}
      options={[{ value: '', label: placeholder ? `default (${placeholder})` : 'default' }, ...opts.filter((o) => o !== '').map((o) => ({ value: o }))]}
      onChange={(x) => onChange(x === '' ? null : x)}
    />
  );
}

/** Edit-time picker: mm:ss.ff or seconds, with "set to playhead". */
export function TimeControl({ value, onChange, allowEmpty = true, placeholder }: {
  value: number | null;
  onChange(v: number | null): void;
  allowEmpty?: boolean;
  placeholder?: string;
}) {
  const [text, setText] = useState(value === null ? '' : formatTime(value));
  useEffect(() => setText(value === null ? '' : formatTime(value)), [value]);
  const apply = (s: string) => {
    if (!s.trim()) {
      if (allowEmpty) onChange(null);
      else setText(value === null ? '' : formatTime(value));
      return;
    }
    const t = parseTime(s);
    if (t === null || t < 0) setText(value === null ? '' : formatTime(value));
    else onChange(t);
  };
  return (
    <div className="row time-ctl">
      <input
        className="input mono grow"
        value={text}
        placeholder={placeholder ?? 'mm:ss.ff'}
        onChange={(e) => setText(e.target.value)}
        onBlur={(e) => {
          apply(e.target.value);
          sealHistory();
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') apply((e.target as HTMLInputElement).value);
          e.stopPropagation();
        }}
        title={value !== null ? `${value} s` : ''}
      />
      <button
        className="icon-btn"
        title="Set to playhead"
        onClick={() => {
          onChange(Math.round(playback.time * 10000) / 10000);
          sealHistory();
        }}
      >
        <Crosshair size={14} />
      </button>
      <button className="link small" title="Go to this time" disabled={value === null} onClick={() => value !== null && playback.seek(value)}>
        go
      </button>
    </div>
  );
}
