// A virtualised grid of live effect thumbnails in sections (Styles panel, Effects library). Only the rows on screen
// are mounted; every thumbnail is drawn by the shared renderer in preview/thumbs.ts (one WebGL context, one loop).
// Effects the live renderer can't draw faithfully play the engine's own loop of the effect (fxLoops.ts) instead.
import type { ReactNode } from 'react';
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Clip, EffectSpec, Word } from '../../api/types';
import type { ThumbOptions } from '../../preview/thumbs';
import { thumbDrawable, thumbLive, thumbSpec, thumbs } from '../../preview/thumbs';
import { playback } from '../../state/playback';
import { useLoop } from './fxLoops';
import { RESIZE_END } from '../Resizer';
import type { Placed } from './gridPlace';
import { keepPlace, settle } from './gridPlace';

export interface GridItem {
  key: string;
  label: string;
  /** the clip this card draws */
  styled: Clip;
  spec: EffectSpec | undefined;
  /** engine loop of this card when it can't be drawn live: "fx" or "fx__presetId" */
  loopKey?: string;
  selected?: boolean;
  title?: string;
  onClick?: () => void;
  onDoubleClick?: () => void;
  /** drag source (Effects library: drop on the timeline) */
  onDragStart?: (ev: React.DragEvent) => void;
  /** small corner action (e.g. add at playhead) */
  action?: ReactNode;
}

export interface GridSection {
  id: string;
  title: string;
  items: GridItem[];
  /** H / W of the cards (default 5 / 4) */
  aspect?: number;
}

const GAP = 8;
const PAD = 10;
const LABEL_H = 22;
const HEAD_H = 34;
const OVERSCAN = 300;

type Row = { kind: 'head'; y: number; h: number; s: GridSection } | { kind: 'items'; y: number; h: number; s: GridSection; items: GridItem[]; thumbH: number };

/** columns of at least `minCard` px filling the width (re-laid out only when the panel settles: see ThumbGrid);
 *  `lead`: blank space above the first section (see settle) */
function layout(sections: GridSection[], width: number, minCard: number, lead: number) {
  const inner = Math.max(minCard * 2 + GAP, width - 2 * PAD);
  const cols = Math.max(2, Math.floor((inner + GAP) / (minCard + GAP)));
  const cardW = Math.floor((inner - GAP * (cols - 1)) / cols);
  const gap = GAP;
  const left = PAD;
  const rows: Row[] = [];
  const tops = new Map<string, number>();
  const ends = new Map<string, number>();
  let y = lead;
  for (const s of sections) {
    tops.set(s.id, y);
    rows.push({ kind: 'head', y, h: HEAD_H, s });
    y += HEAD_H;
    const thumbH = Math.round(cardW * (s.aspect ?? 1.25));
    const rowH = thumbH + LABEL_H + GAP;
    for (let i = 0; i < s.items.length; i += cols) {
      rows.push({ kind: 'items', y, h: rowH, s, items: s.items.slice(i, i + cols), thumbH });
      y += rowH;
    }
    ends.set(s.id, y);
  }
  return { rows, total: y + PAD, cols, cardW, gap, left, tops, ends };
}

export function ThumbGrid({
  sections,
  words,
  opts,
  minCard = 60,
  resetKey,
  chips = true,
  empty,
}: {
  sections: GridSection[];
  words: Word[];
  opts: ThumbOptions;
  minCard?: number;
  /** scroll back to the top when this changes (a new clip); other changes of the sections keep the user's place */
  resetKey?: string;
  chips?: boolean;
  empty?: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 300, h: 600, top: 0 });
  const raf = useRef(0);
  /** scroll offset as of the last scroll event (the browser clamps scrollTop when the content shrinks) */
  const scrolled = useRef(0);
  /** section of the card clicked last */
  const clicked = useRef<string | null>(null);
  const placed = useRef<(Placed & { key: string | undefined }) | null>(null);
  const [lead, setLead] = useState(0);

  // keep the player smooth: thumbnails hold still while it plays
  useEffect(() => playback.onState((st) => thumbs().setPaused(st.playing)), []);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setView((v) => (v.w === el.clientWidth && v.h === el.clientHeight ? v : { ...v, w: el.clientWidth, h: el.clientHeight }));
    // while a splitter is dragged the cards hold their columns (the panel just clips or leaves room); they reflow
    // once on release instead of re-creating thumbnails as columns come and go
    const ro = new ResizeObserver(() => {
      if (!document.body.classList.contains('resizing-x')) measure();
    });
    ro.observe(el);
    window.addEventListener(RESIZE_END, measure);
    measure();
    return () => {
      ro.disconnect();
      window.removeEventListener(RESIZE_END, measure);
    };
  }, []);

  const lay = useMemo(() => layout(sections, view.w, minCard, lead), [sections, view.w, minCard, lead]);

  // A new clip starts at the top. When the sections of the same clip change (a swap gives it other styles above the
  // swap cards, an undo, a resize) the section the user is working in stays where it was on screen, so the card just
  // clicked stays under the pointer instead of the grid sliding other cards (or another effect's styles) under it.
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const prev = placed.current;
    const next: Placed = { tops: lay.tops, ends: lay.ends, y: el.getBoundingClientRect().top };
    let to: { scroll: number; lead: number } | null = null;
    if (prev && prev.key !== resetKey) to = { scroll: 0, lead: 0 };
    else if (prev) {
      const keep = keepPlace(prev, next, scrolled.current, el.clientHeight, clicked.current);
      if (keep) to = settle(keep.top, lead, keep.clicked);
    }
    // remembered as laid out with the new lead, so the re-layout it causes is not taken for a move
    const shift = to ? to.lead - lead : 0;
    const moved = (m: Map<string, number>) => (shift ? new Map([...m].map(([k, v]) => [k, v + shift])) : m);
    placed.current = { tops: moved(next.tops), ends: moved(next.ends), y: next.y, key: resetKey };
    if (!to) return;
    if (to.lead !== lead) setLead(to.lead);
    el.scrollTop = to.scroll;
    scrolled.current = el.scrollTop;
    setView((v) => (v.top === el.scrollTop ? v : { ...v, top: el.scrollTop }));
  }, [lay, resetKey]);
  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1;
  const pw = Math.min(232, Math.round(lay.cardW * dpr));
  const lo = view.top - OVERSCAN;
  const hi = view.top + view.h + OVERSCAN;
  const visible = lay.rows.filter((r) => r.y + r.h >= lo && r.y <= hi);
  const current = [...lay.rows].reverse().find((r) => r.kind === 'head' && r.y <= view.top + 4)?.s.id ?? sections[0]?.id;
  const count = sections.reduce((n, s) => n + s.items.length, 0);

  const onScroll = () => {
    if (scroller.current) scrolled.current = scroller.current.scrollTop;
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const el = scroller.current;
      if (el) setView((v) => (v.top === el.scrollTop ? v : { ...v, top: el.scrollTop }));
    });
  };

  return (
    <>
      {chips && sections.length > 1 && (
        <nav className="styles-chips" aria-label="Sections">
          {sections.map((s) => (
            <button
              key={s.id}
              className={`style-chip ${current === s.id ? 'on' : ''}`}
              onClick={() => scroller.current?.scrollTo({ top: lay.tops.get(s.id) ?? 0, behavior: 'smooth' })}
            >
              {s.title}
              <span className="chip-n">{s.items.length}</span>
            </button>
          ))}
        </nav>
      )}
      <div className="styles-scroll" ref={scroller} onScroll={onScroll}>
        {count === 0 && empty}
        <div className="styles-canvas" style={{ height: count ? lay.total : 0 }} role="list">
          {visible.map((r) =>
            r.kind === 'head' ? (
              <h3 key={`h:${r.s.id}`} className="styles-sec" style={{ top: r.y, height: r.h }}>
                {r.s.title} <span className="muted">{r.s.items.length}</span>
              </h3>
            ) : (
              // cards are positioned one by one (keyed by item, not by row) so a change in the column count
              // moves them instead of re-creating their canvases and videos
              r.items.map((it, j) => (
                <div
                  key={`c:${r.s.id}:${it.key}`}
                  className="styles-cell"
                  style={{ top: r.y, left: lay.left + j * (lay.cardW + lay.gap) }}
                  onClickCapture={() => (clicked.current = r.s.id)}
                >
                  <ThumbCard item={it} words={words} opts={opts} w={lay.cardW} h={r.thumbH} pw={pw} ph={Math.round((pw * r.thumbH) / lay.cardW)} />
                </div>
              ))
            ),
          )}
        </div>
      </div>
    </>
  );
}

/** stable identity of what a thumbnail draws (moving the clip in time does not redraw it) */
function sigOf(c: Clip, words: Word[], opts: ThumbOptions): string {
  const o: Record<string, unknown> = {};
  for (const k of Object.keys(c).sort()) if (k !== 'start' && k !== 'end' && k !== 'id' && !k.startsWith('_')) o[k] = c[k];
  const cap = c.fx === 'captions' ? `${words.length}|${c.start.toFixed(2)}` : '';
  return `${JSON.stringify(o)}|${(c.end - c.start).toFixed(2)}|${cap}|${opts.overlayBg ?? ''}|${(opts.sceneAspect ?? 0).toFixed(3)}`;
}

const ThumbCard = memo(function ThumbCard({ item, words, opts, w, h, pw, ph }: { item: GridItem; words: Word[]; opts: ThumbOptions; w: number; h: number; pw: number; ph: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawable = useMemo(() => thumbLive(item.styled), [item.styled]);
  const inPlayer = useMemo(() => thumbDrawable(item.styled), [item.styled]);
  const [failed, setFailed] = useState(false);
  const loop = useLoop(item.loopKey, !drawable || failed);
  const sig = sigOf(item.styled, words, opts);
  // redraw only when what it draws changes
  const ts = useMemo(() => thumbSpec(item.styled, item.spec, words, opts), [sig]);
  const tsRef = useRef(ts);
  tsRef.current = ts;

  // register the canvas (it is re-created when its pixel size changes: see its key)
  useEffect(() => {
    const el = ref.current;
    if (!el || !drawable) return;
    return thumbs().observe(el, tsRef.current, () => setFailed(true));
  }, [drawable, pw, ph]);

  useEffect(() => {
    if (ref.current) thumbs().update(ref.current, ts);
  }, [ts]);

  const live = drawable && !failed;
  // the engine loops are 9:16: they fill scene-shaped cards and sit letterboxed in the square-ish overlay cards
  const fit = Math.abs(h / Math.max(1, w) - 16 / 9) < 0.2 ? 'cover' : 'contain';
  return (
    <div
      className={`style-card ${item.selected ? 'selected' : ''}`}
      style={{ width: w }}
      role="listitem"
      draggable={!!item.onDragStart}
      onDragStart={item.onDragStart}
    >
      <button
        className="style-hit"
        onClick={item.onClick}
        onDoubleClick={item.onDoubleClick}
        title={item.title ?? (item.selected ? `${item.label} (current)` : item.label)}
        aria-pressed={item.onClick ? !!item.selected : undefined}
      >
        <span className="style-thumb" style={{ height: h }}>
          {live ? (
            <canvas key={`${pw}x${ph}`} ref={ref} width={pw} height={ph} />
          ) : loop.kind === 'ready' ? (
            <LoopVideo url={loop.url} fit={fit} />
          ) : loop.kind === 'waiting' ? (
            <Generating label={item.label} />
          ) : (
            <Placeholder label={item.label} />
          )}
          {!inPlayer && (
            <span className="style-export-only" title="Not in the live preview yet: it shows in the export, the player only shows a paused frame">
              Export only
            </span>
          )}
          {item.selected && (
            <span className="style-check" aria-hidden>
              <svg viewBox="0 0 16 16" width="12" height="12">
                <path d="M3.5 8.4l3 3 6-6.6" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </span>
          )}
        </span>
        <span className="style-label">{item.label}</span>
      </button>
      {item.action && <span className="style-action">{item.action}</span>}
    </div>
  );
});

/** the engine's loop of the effect: muted, looping, playing only while on screen (and held while the player plays) */
function LoopVideo({ url, fit }: { url: string; fit: 'cover' | 'contain' }) {
  const ref = useRef<HTMLVideoElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    setShown(false);
    v.src = url; // set here (not as a prop): the cleanup below detaches it to free the decoder
    let visible = false;
    let playing = false;
    let shownOnce = false;
    const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    const sync = () => {
      if (visible && !playing && !reduced && !document.hidden) void v.play().catch(() => undefined);
      else v.pause();
    };
    const io = new IntersectionObserver(
      ([e]) => {
        visible = !!e?.isIntersecting;
        sync();
      },
      { rootMargin: '40px' },
    );
    io.observe(v);
    const offPlayback = playback.onState((st) => {
      playing = st.playing;
      sync();
    });
    const onLoaded = () => {
      // start mid-loop (like the live cards) so the card shows the effect at once, not the plain first frame;
      // a still card (reduced motion) holds the effect at its fullest
      if (!shownOnce && v.duration) v.currentTime = v.duration * (reduced ? 0.6 : 0.45);
      shownOnce = true;
      setShown(true);
    };
    v.addEventListener('loadeddata', onLoaded);
    if (v.readyState >= 2) onLoaded(); // decoded before this effect ran (cached file)
    document.addEventListener('visibilitychange', sync);
    return () => {
      io.disconnect();
      offPlayback();
      v.removeEventListener('loadeddata', onLoaded);
      document.removeEventListener('visibilitychange', sync);
      v.pause();
      // hand the decoder back at once (many cards scroll past)
      v.removeAttribute('src');
      v.load();
    };
  }, [url]);
  return (
    <span className={`style-loop ${fit} ${shown ? 'on' : ''}`}>
      <video ref={ref} muted loop playsInline preload="auto" disablePictureInPicture disableRemotePlayback aria-hidden tabIndex={-1} />
    </span>
  );
}

/** the loop of this effect is being rendered by the engine (in the background, when no other job runs) */
function Generating({ label }: { label: string }) {
  return (
    <span className="style-gen" role="img" aria-label={`${label}: preparing its preview`}>
      <svg className="style-gen-ring" viewBox="0 0 24 24" width="18" height="18" aria-hidden>
        <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.4" />
        <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
      </svg>
      <span className="style-ph-note">preparing preview</span>
    </span>
  );
}

function Placeholder({ label }: { label: string }) {
  return (
    <span className="style-ph">
      <svg viewBox="0 0 40 32" width="34" height="28" aria-hidden>
        <rect x="2" y="3" width="36" height="26" rx="5" fill="none" stroke="currentColor" strokeWidth="2" />
        <path d="M9 22l7-8 5 6 4-4 6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx="28" cy="11" r="2.6" fill="currentColor" />
      </svg>
      <span className="style-ph-name">{label}</span>
      <span className="style-ph-note">shown on the player</span>
    </span>
  );
}
