// Keyframes of the selected clip (CONTRACT "Clip animation"): one row per animatable property - opacity and every
// numeric param of the effect. Diamonds sit at the key times. Double-click a row (or use the diamond button in its
// header) to key the value at that time; drag a diamond to move it; Delete removes the selected key; right-click a
// diamond for the easing (how the curve leaves it), copy / paste.
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Diamond } from 'lucide-react';
import type { Clip, EffectSpec, ParamSpec } from '../../api/types';
import type { Ease, Key } from '../../model/keyframes';
import { EASES, copyKeys, getKeys, keyValue, moveKey, pasteKeys, removeKey, setEase, setKey } from '../../model/keyframes';
import { clipName, paramValue } from '../../model/plan';
import { r4 } from '../../model/time';
import { isWidthUnit, toPx } from '../../model/units';
import { capturePointer } from '../../lib/pointer';
import { commitPlan, sealHistory } from '../../state/actions';
import { playback } from '../../state/playback';
import { getDoc, toast, useEditor } from '../../state/store';
import { HEADER_W } from './viewport';

/** "an Opacity key", "a Size key" */
export const an = (w: string) => `${/^[aeiou]/i.test(w) ? 'an' : 'a'} ${w}`;

export const KF_ROW = 24;
export const KF_HEAD = 24;

export interface KeyRow {
  prop: string;
  label: string;
  min?: number;
  max?: number;
  base: number;
  /** a fraction of the frame width: values read as px at 1080 wide */
  px?: boolean;
}

/** opacity + numeric params (catalog spec), plus any keyed prop the spec does not list */
export function keyRows(c: Clip, spec: EffectSpec | undefined): KeyRow[] {
  const rows: KeyRow[] = [{ prop: 'opacity', label: 'Opacity', min: 0, max: 1, base: Number(c.opacity ?? 1) }];
  const num = (p: ParamSpec) => p.type === 'int' || p.type === 'float';
  for (const p of spec?.params.filter(num) ?? []) {
    const v = Number(paramValue(c[p.key]) ?? p.default ?? 0);
    rows.push({ prop: p.key, label: p.label ?? p.key, min: p.min, max: p.max, base: Number.isFinite(v) ? v : 0, px: isWidthUnit(p) });
  }
  const kf = c.keyframes && typeof c.keyframes === 'object' ? Object.keys(c.keyframes) : [];
  for (const k of kf) if (!rows.some((r) => r.prop === k)) rows.push({ prop: k, label: k, base: 0 });
  return rows;
}

export function keysHeight(c: Clip | null, spec: EffectSpec | undefined, open: boolean): number {
  if (!c) return 0;
  return KF_HEAD + (open ? keyRows(c, spec).length * KF_ROW : 0);
}

/** the selected key (so Delete / Ctrl+C act on it instead of the clip) */
export const keySel: { cur: { clip: string; prop: string; t: number } | null; listeners: Set<() => void> } = { cur: null, listeners: new Set() };
function setKeySel(v: typeof keySel.cur) {
  keySel.cur = v;
  keySel.listeners.forEach((f) => f());
}
let clipboard: ReturnType<typeof copyKeys> = [];

export function deleteSelectedKey(): boolean {
  const k = keySel.cur;
  if (!k) return false;
  commitPlan((p) => ({ ...p, effects: p.effects.map((c) => (c.id === k.clip ? removeKey(c, k.prop, k.t) : c)) }), `Deleted ${an(k.prop)} key`);
  setKeySel(null);
  return true;
}

export function copySelectedKeyRow(): boolean {
  const k = keySel.cur;
  if (!k) return false;
  const c = getDoc().plan.effects.find((x) => x.id === k.clip);
  if (!c) return false;
  clipboard = copyKeys(c, [k.prop]);
  toast(`Copied ${clipboard[0]?.keys.length ?? 0} ${k.prop} key(s)`);
  return true;
}

export function pasteKeysAtPlayhead(clipId: string): boolean {
  if (!clipboard.length) return false;
  const c = getDoc().plan.effects.find((x) => x.id === clipId);
  if (!c) return false;
  const at = playback.time - c.start;
  if (at < 0 || at > c.end - c.start) {
    toast('Put the playhead over the clip to paste keys there');
    return true;
  }
  commitPlan((p) => ({ ...p, effects: p.effects.map((x) => (x.id === clipId ? pasteKeys(x, clipboard, at) : x)) }), `Pasted keys at ${playback.time.toFixed(2)} s`);
  return true;
}

function fmt(v: number | string, px = false) {
  if (px && typeof v === 'number') return `${toPx(v)} px`;
  return typeof v === 'number' ? (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2)) : String(v);
}

/** add / remove a key at the playhead (the inspector's diamond buttons use this too) */
export function toggleKeyAtPlayhead(c: Clip, row: { prop: string; base: number; label: string }, name: string) {
  const lt = r4(playback.time - c.start);
  if (lt < 0 || lt > c.end - c.start) {
    toast('Move the playhead over the clip to set a key');
    return;
  }
  const keys = getKeys(c, row.prop);
  const at = keys.find((k) => Math.abs(k[0] - lt) < 1e-3);
  if (at) commitPlan((p) => ({ ...p, effects: p.effects.map((x) => (x.id === c.id ? removeKey(x, row.prop, lt) : x)) }), `Removed ${an(row.label)} key on ${name}`);
  else {
    const v = keys.length ? keyValue(keys, lt) : row.base;
    commitPlan((p) => ({ ...p, effects: p.effects.map((x) => (x.id === c.id ? setKey(x, row.prop, lt, typeof v === 'number' ? r4(v) : v) : x)) }), `Added ${an(row.label)} key on ${name} at ${playback.time.toFixed(2)} s`);
  }
}

const KeyRowView = memo(function KeyRowView({ c, row, pps, width, name, sel }: { c: Clip; row: KeyRow; pps: number; width: number; name: string; sel: { prop: string; t: number } | null }) {
  const keys = getKeys(c, row.prop);
  const readout = useRef<HTMLSpanElement>(null);
  const drag = useRef<{ t0: number; x0: number; key: string; moved: boolean; origin: Clip } | null>(null);
  const [menu, setMenu] = useState<{ x: number; y: number; t: number } | null>(null);

  // live value at the playhead, written to the DOM (no re-render while playing)
  useEffect(
    () =>
      playback.onTime((t) => {
        const lt = t - c.start;
        const v = keys.length ? keyValue(keys, Math.max(0, Math.min(c.end - c.start, lt))) : row.base;
        if (readout.current) readout.current.textContent = fmt(v, row.px);
      }),
    [c, keys, row.base],
  );

  const onKeyDown = (e: React.PointerEvent, k: Key) => {
    e.stopPropagation();
    if (e.button !== 0) return;
    setKeySel({ clip: c.id, prop: row.prop, t: k[0] });
    drag.current = { t0: k[0], x0: e.clientX, key: `kf-${c.id}-${row.prop}-${Date.now()}`, moved: false, origin: c };
    capturePointer(e.currentTarget as HTMLElement, e.pointerId);
  };
  const onKeyMove = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x0;
    if (!d.moved && Math.abs(dx) < 3) return;
    d.moved = true;
    const to = r4(Math.max(0, Math.min(c.end - c.start, d.t0 + dx / pps)));
    commitPlan((p) => ({ ...p, effects: p.effects.map((x) => (x.id === c.id ? moveKey(d.origin, row.prop, d.t0, to) : x)) }), `Moved ${an(row.label)} key on ${name} to ${(c.start + to).toFixed(2)} s`, { coalesce: d.key });
    setKeySel({ clip: c.id, prop: row.prop, t: to });
  };

  return (
    <div className="kf-row" style={{ height: KF_ROW, width }}>
      <div className="lane-head kf-head" title={`${row.label}: value at the playhead`}>
        <span className="kf-label ellipsis">{row.label}</span>
        <span ref={readout} className="kf-value mono" />
        <button
          className={`tbtn kf-add ${keys.some((k) => Math.abs(k[0] - (playback.time - c.start)) < 1e-3) ? 'on' : ''}`}
          title="Add / remove a key at the playhead"
          onClick={() => toggleKeyAtPlayhead(c, row, name)}
        >
          <Diamond size={11} />
        </button>
      </div>
      <div className="lane-body kf-body" style={{ left: HEADER_W, width: width - HEADER_W }}>
        <div
          className="kf-band"
          style={{ transform: `translate3d(${c.start * pps}px,0,0)`, width: Math.max(2, (c.end - c.start) * pps) }}
          onDoubleClick={(e) => {
            const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
            const lt = r4((e.clientX - r.left) / pps);
            const v = keys.length ? keyValue(keys, lt) : row.base;
            commitPlan((p) => ({ ...p, effects: p.effects.map((x) => (x.id === c.id ? setKey(x, row.prop, lt, typeof v === 'number' ? r4(v) : v) : x)) }), `Added ${an(row.label)} key on ${name} at ${(c.start + lt).toFixed(2)} s`);
          }}
          onContextMenu={(e) => {
            e.preventDefault();
            if (clipboard.length) pasteKeysAtPlayhead(c.id);
          }}
          title="Double-click to add a key here; right-click to paste copied keys at the playhead"
        >
          {keys.length > 1 && (
            <svg className="kf-curve" width={Math.max(2, (c.end - c.start) * pps)} height={KF_ROW} aria-hidden>
              <polyline
                fill="none"
                points={(() => {
                  const nums = keys.map((k) => Number(k[1])).filter(Number.isFinite);
                  if (!nums.length) return '';
                  const lo = row.min ?? Math.min(...nums);
                  const hi = row.max ?? Math.max(...nums);
                  const span = hi - lo || 1;
                  const w = Math.max(2, (c.end - c.start) * pps);
                  const pts: string[] = [];
                  for (let x = 0; x <= w; x += 3) {
                    const v = Number(keyValue(keys, x / pps));
                    pts.push(`${x},${(KF_ROW - 4 - ((v - lo) / span) * (KF_ROW - 8)).toFixed(1)}`);
                  }
                  return pts.join(' ');
                })()}
              />
            </svg>
          )}
          {keys.map((k) => (
            <span
              key={k[0]}
              className={`kf-key ease-${k[2] ?? 'linear'} ${sel && sel.prop === row.prop && Math.abs(sel.t - k[0]) < 1e-3 ? 'selected' : ''}`}
              style={{ left: k[0] * pps }}
              title={`${row.label} = ${fmt(k[1], row.px)} at ${(c.start + k[0]).toFixed(2)} s · ${k[2] ?? 'linear'} (right-click: easing)`}
              onPointerDown={(e) => onKeyDown(e, k)}
              onPointerMove={onKeyMove}
              onPointerUp={() => {
                drag.current = null;
                sealHistory();
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                setKeySel({ clip: c.id, prop: row.prop, t: k[0] });
                setMenu({ x: e.clientX, y: e.clientY, t: k[0] });
              }}
            />
          ))}
        </div>
      </div>
      {menu && (
        <KeyMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          onEase={(ease) => commitPlan((p) => ({ ...p, effects: p.effects.map((x) => (x.id === c.id ? setEase(x, row.prop, menu.t, ease) : x)) }), `Set ${row.label} easing to ${ease} on ${name}`)}
          onDelete={() => deleteSelectedKey()}
          onCopy={() => copySelectedKeyRow()}
          onPaste={() => pasteKeysAtPlayhead(c.id)}
        />
      )}
    </div>
  );
});

function KeyMenu({ x, y, onClose, onEase, onDelete, onCopy, onPaste }: { x: number; y: number; onClose(): void; onEase(e: Ease): void; onDelete(): void; onCopy(): void; onPaste(): void }) {
  useEffect(() => {
    const t = window.setTimeout(() => window.addEventListener('pointerdown', onClose, { once: true }), 0);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', esc);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener('pointerdown', onClose);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  const it = (label: string, fn: () => void, hint?: string) => (
    <button
      className="menu-item"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={() => {
        fn();
        onClose();
      }}
    >
      <span>{label}</span>
      {hint && <kbd>{hint}</kbd>}
    </button>
  );
  const names: Record<Ease, string> = { linear: 'Linear', in: 'Ease in', out: 'Ease out', inout: 'Ease in-out', hold: 'Hold (step)' };
  return (
    <div className="menu" style={{ left: Math.min(x, window.innerWidth - 210), top: Math.min(y, window.innerHeight - 260) }} role="menu" onPointerDown={(e) => e.stopPropagation()}>
      <div className="menu-head muted small">Leaving this key</div>
      {EASES.map((e) => it(names[e], () => onEase(e)))}
      <div className="menu-sep" />
      {it('Copy keys of this row', onCopy, 'Ctrl+C')}
      {it('Paste at playhead', onPaste, 'Ctrl+V')}
      {it('Delete key', onDelete, 'Del')}
    </div>
  );
}

/** The keyframe section for the selected clip (between the effect lanes and the footage). */
export function KeyframeLanes({ clip, spec, pps, width }: { clip: Clip; spec: EffectSpec | undefined; pps: number; width: number }) {
  const open = useEditor((s) => s.keysOpen);
  const [, force] = useState(0);
  useEffect(() => {
    const f = () => force((x) => x + 1);
    keySel.listeners.add(f);
    return () => void keySel.listeners.delete(f);
  }, []);
  useEffect(() => {
    if (keySel.cur && keySel.cur.clip !== clip.id) setKeySel(null);
  }, [clip.id]);
  const rows = useMemo(() => keyRows(clip, spec), [clip, spec]);
  const name = clipName(clip, spec);
  const sel = keySel.cur && keySel.cur.clip === clip.id ? keySel.cur : null;
  const total = rows.reduce((n, r) => n + getKeys(clip, r.prop).length, 0);
  return (
    <div className="kf-section" style={{ width }}>
      <div className="kf-title" style={{ height: KF_HEAD, width }}>
        <div className="lane-head kf-head">
          <button className="tbtn kf-toggle" onClick={() => useEditor.setState({ keysOpen: !open })} aria-expanded={open} title={open ? 'Hide keyframes' : 'Show keyframes'}>
            <ChevronDown size={12} className={open ? '' : 'rot-90'} />
          </button>
          <Diamond size={11} className="kf-icon" />
          <span className="ellipsis kf-name">Keyframes · {name}</span>
        </div>
        <div className="kf-title-body muted small" style={{ left: HEADER_W }}>
          {total ? `${total} key${total > 1 ? 's' : ''}` : 'Double-click a row to add a key, or use the diamond at the playhead'}
        </div>
      </div>
      {open && rows.map((r) => <KeyRowView key={r.prop} c={clip} row={r} pps={pps} width={width} name={name} sel={sel} />)}
    </div>
  );
}
