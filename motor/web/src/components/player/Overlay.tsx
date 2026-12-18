import { memo, useEffect, useMemo, useState } from 'react';
import type { Clip, EffectSpec, Word } from '../../api/types';
import { clipName } from '../../model/plan';
import { buildRangeIndex, queryRange } from '../../model/layout';
import { lowerBound } from '../../model/time';
import { TRACK_BY_ID, kindOf, trackDef } from '../../model/tracks';
import { renderList } from '../../preview/anim';
import { select } from '../../state/actions';
import { playback } from '../../state/playback';
import { useEditor, usePlan, useWords } from '../../state/store';

function num(v: unknown, d: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) && v !== '' && v !== null && v !== undefined ? n : d;
}

/** 2-3 word chunk around t, the way the captions effect groups words. */
function captionChunk(words: Word[], starts: Float64Array, t: number, max: number): { text: string[]; active: number } | null {
  const i = lowerBound(starts, t + 1e-4) - 1;
  if (i < 0) return null;
  // walk back to the chunk start
  let a = i;
  while (a > 0 && i - a < max - 1) {
    const prev = words[a - 1];
    if (/[.,?!:;]$/.test(prev.w) || words[a].s - prev.e > 0.35) break;
    a--;
  }
  const chunk = words.slice(a, a + max);
  const cut = chunk.findIndex((w, k) => k > 0 && (/[.,?!:;]$/.test(chunk[k - 1].w) || w.s - chunk[k - 1].e > 0.35));
  const list = cut > 0 ? chunk.slice(0, cut) : chunk;
  if (t > list[list.length - 1].e + 0.45) return null;
  return { text: list.map((w) => w.w), active: i - a };
}

const Hint = memo(function Hint({ c, spec, w, h, words, starts, t, selected }: {
  c: Clip; spec: EffectSpec | undefined; w: number; h: number; words: Word[]; starts: Float64Array; t: number; selected: boolean;
}) {
  const kind = kindOf(c.track) ?? 'overlay';
  const color = TRACK_BY_ID[kind].color;
  const label = clipName(c, spec);
  const cls = `hint hint-${kind} ${selected ? 'selected' : ''}`;
  const style = { '--c': color } as React.CSSProperties;
  if (kind === 'camera') {
    const z = Math.min(2, Math.max(1, num(c.zoom, 1.3)));
    const bw = w / z;
    const bh = h / z;
    return (
      <div className={cls} style={{ ...style, left: (w - bw) / 2, top: Math.max(0, h * 0.4 - bh * 0.45), width: bw, height: bh }}>
        <span className="hint-tag">
          {label} · {z.toFixed(2)}×
        </span>
      </div>
    );
  }
  if (kind === 'captions') {
    const y = num(c.y, 0.76);
    const chunk = captionChunk(words, starts, t, Math.round(num(c.max, 3)));
    return (
      <div className={cls} style={{ ...style, left: w * 0.07, width: w * 0.86, top: h * y - h * 0.04, height: h * 0.08 }}>
        {chunk ? (
          <span className="cap-preview" style={{ fontSize: Math.max(10, w * num(c.size, 0.074) * 0.9) }}>
            {chunk.text.map((s, k) => (
              <span key={k} className={k === chunk.active ? 'cap-on' : ''}>
                {s}
              </span>
            ))}
          </span>
        ) : (
          <span className="hint-tag">{label}</span>
        )}
      </div>
    );
  }
  if (kind === 'text') {
    const lines = String(c.text ?? '').split('|').filter(Boolean).slice(0, 4);
    return (
      <div className={cls} style={{ ...style, left: w * 0.05, width: w * 0.9, top: h * 0.06, height: h * 0.34 }}>
        <span className="hint-tag">{label}</span>
        {lines.length > 0 && (
          <div className="text-preview" style={{ fontSize: Math.max(10, w * 0.07) }}>
            {lines.map((l, k) => (
              <div key={k}>{l}</div>
            ))}
          </div>
        )}
      </div>
    );
  }
  if (kind === 'transitions') {
    const at = num(c.at, (c.start + c.end) / 2);
    const k = 1 - Math.min(1, Math.abs(t - at) / Math.max(0.05, (c.end - c.start) / 2));
    return <div className={cls} style={{ ...style, inset: 0, opacity: 0.3 + 0.7 * k }}><span className="hint-tag">{label}</span></div>;
  }
  if (kind === 'overlay') {
    const y = c.y !== undefined ? num(c.y, 0.5) : null;
    return (
      <div className={cls} style={{ ...style, left: w * 0.04, width: w * 0.92, top: y !== null ? Math.min(h * 0.8, h * y - h * 0.2) : h * 0.12, height: h * 0.32 }}>
        <span className="hint-tag">{label}</span>
      </div>
    );
  }
  return null;
});

export function Overlay({ width, height }: { width: number; height: number }) {
  const plan = usePlan();
  const words = useWords();
  const selection = useEditor((s) => s.selection);
  const catalog = useEditor((s) => s.catalog);
  // only what renders (enabled clips on rows that are not muted / hidden / outside the solo set), drawn in render
  // order: the hint of what is on top comes last
  const { index, rank } = useMemo(() => {
    const list = renderList(plan);
    return { index: buildRangeIndex(list), rank: new Map(list.map((c, i) => [c.id, i])) };
  }, [plan]);
  const starts = useMemo(() => Float64Array.from(words, (w) => w.s), [words]);
  const [state, setState] = useState<{ clips: Clip[]; t: number; key: string }>({ clips: [], t: 0, key: '' });

  useEffect(() => {
    let lastKey = '';
    return playback.onTime((t) => {
      const clips = queryRange(index, t, t + 1e-4).sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
      const kinds = new Set(clips.map((c) => kindOf(c.track)));
      const hasCaps = kinds.has('captions') || kinds.has('transitions');
      // captions follow the spoken word, transitions their ramp; everything else only when the set changes
      const wi = hasCaps ? `${lowerBound(starts, t)}:${kinds.has('transitions') ? Math.round(t * 15) : ''}` : '';
      const key = clips.map((c) => c.id).join(',') + '|' + wi;
      if (key === lastKey) return;
      lastKey = key;
      setState({ clips, t, key });
    });
  }, [index, rank, starts]);

  const sel = new Set(selection);
  return (
    <div className="overlay" style={{ width, height }}>
      {state.clips.map((c) => (
        <Hint key={c.id} c={c} spec={catalog.get(c.fx)} w={width} h={height} words={words} starts={starts} t={state.t} selected={sel.has(c.id)} />
      ))}
      {state.clips.length > 0 && (
        <div className="chips">
          {state.clips.map((c) => (
            <button
              key={c.id}
              className={`chip ${sel.has(c.id) ? 'selected' : ''}`}
              style={{ '--c': trackDef(c.track).color } as React.CSSProperties}
              onClick={(e) => select([c.id], e.shiftKey || e.ctrlKey || e.metaKey ? 'toggle' : 'set')}
              title="Select clip"
            >
              {clipName(c, catalog.get(c.fx))}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
