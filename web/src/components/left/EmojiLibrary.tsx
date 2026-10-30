// Emojis and stickers of our own library (docs/EMOJI.md) in the Effects tab: search by keyword, category chips, the
// two styles (soft 3D / flat), drawn live from the same drawings the engine exports. Drag one onto the timeline,
// double-click it or use its add button: it becomes an `emoji` clip with that item and style.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { EmptySearch } from '../../brand/Illustrations';
import { drawNodes, emojiLoaded, itemColors, onEmojis, prefetchEmojis } from '../../preview/emoji';
import { addEffect } from '../../state/actions';
import { DND_FX } from './EffectsLibrary';
import './emoji-library.css';

/** clip params carried by a library drag (JSON), read by the timeline drop */
export const DND_FX_PARAMS = 'application/x-reel-fx-params';
const BASE = (import.meta.env?.VITE_API_BASE as string | undefined) ?? '';

export interface EmojiEntry {
  name: string;
  category: string;
  keywords: string[];
}
interface Cat {
  about: string;
  count: number;
}

let catalog: Promise<{ categories: Record<string, Cat>; items: EmojiEntry[] }> | null = null;

/** names and keywords of the whole library for the editor (one request per category, kept for the session) */
export function emojiCatalog() {
  if (!catalog) {
    catalog = (async () => {
      const first = (await (await fetch(`${BASE}/api/emojis?page_size=1`)).json()) as { categories: Record<string, Cat> };
      const lists = await Promise.all(
        Object.keys(first.categories ?? {}).map(async (c) => ((await (await fetch(`${BASE}/api/emojis?category=${c}&page_size=40`)).json()) as { items: EmojiEntry[] }).items ?? []),
      );
      return { categories: first.categories ?? {}, items: lists.flat() };
    })().catch((err) => {
      catalog = null;
      throw err;
    });
  }
  return catalog;
}

export function useEmojiCatalog() {
  const [data, setData] = useState<{ categories: Record<string, Cat>; items: EmojiEntry[] } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    emojiCatalog().then(
      (d) => live && setData(d),
      () => live && setError(true),
    );
    return () => {
      live = false;
    };
  }, []);
  return { data, error };
}

/** one item drawn live (re-drawn when its drawing arrives) */
export function EmojiThumb({ name, style, size = 56 }: { name: string; style: string; size?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [tick, setTick] = useState(0);
  useEffect(() => onEmojis(() => setTick((t) => t + 1)), []);
  useEffect(() => {
    const cv = ref.current;
    const dr = emojiLoaded(name);
    if (!cv) return;
    if (!dr) {
      void prefetchEmojis([name]);
      return;
    }
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    cv.width = cv.height = Math.round(size * dpr);
    const g = cv.getContext('2d');
    if (!g) return;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, cv.width, cv.height);
    g.setTransform((size * dpr) / 128, 0, 0, (size * dpr) / 128, 0, 0);
    drawNodes(g, style === 'flat' ? dr.flat : dr.volume, itemColors(dr));
  }, [name, style, size, tick]);
  return <canvas ref={ref} className="emoji-thumb" style={{ width: size, height: size }} aria-hidden />;
}

export function EmojiLibrary() {
  const { data, error } = useEmojiCatalog();
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('');
  const [style, setStyle] = useState<'volume' | 'flat'>('volume');
  const items = useMemo(() => {
    if (!data) return [];
    const words = q.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
    return data.items.filter(
      (i) => (!cat || i.category === cat) && words.every((w) => i.name.includes(w) || i.keywords.some((k) => k.toLowerCase().includes(w)) || i.category.includes(w)),
    );
  }, [data, q, cat]);
  // the drawings of what is listed, in batches
  useEffect(() => {
    void prefetchEmojis(items.slice(0, 120).map((i) => i.name));
  }, [items]);
  const add = (name: string) => addEffect('emoji', undefined, { params: { name, style }, label: `${name} emoji` });

  return (
    <div className="emoji-lib">
      <div className="styles-head">
        <label className="search block">
          <Search size={14} />
          <input placeholder={`Search ${data?.items.length ?? ''} emojis and stickers (English)`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search emojis" />
        </label>
        <div className="emoji-row">
          <div className="seg" role="radiogroup" aria-label="Style">
            <button className={style === 'volume' ? 'active' : ''} onClick={() => setStyle('volume')} role="radio" aria-checked={style === 'volume'} title="Soft 3D: gradients, light and shadow">
              3D
            </button>
            <button className={style === 'flat' ? 'active' : ''} onClick={() => setStyle('flat')} role="radio" aria-checked={style === 'flat'} title="Flat 2D colours">
              Flat
            </button>
          </div>
        </div>
        {data && (
          <div className="emoji-cats" role="tablist" aria-label="Categories">
            <button className={`emoji-cat ${!cat ? 'on' : ''}`} onClick={() => setCat('')} role="tab" aria-selected={!cat}>
              All
            </button>
            {Object.entries(data.categories).map(([c, v]) => (
              <button key={c} className={`emoji-cat ${cat === c ? 'on' : ''}`} onClick={() => setCat(c === cat ? '' : c)} role="tab" aria-selected={cat === c} title={v.about}>
                {c} <span className="chip-n">{v.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
      {error && <div className="empty-state">The emoji library could not be loaded.</div>}
      {data && !items.length && (
        <div className="empty-state">
          <EmptySearch />
          <div>No emoji matches “{q}”. Try another English word.</div>
        </div>
      )}
      <div className="emoji-grid" role="list">
        {items.map((i) => (
          <div
            key={i.name}
            className="emoji-cell"
            role="listitem"
            draggable
            title={`${i.name}: ${i.keywords.join(', ')}\n\nDrag onto the timeline, or double-click to add at the playhead.`}
            onDoubleClick={() => add(i.name)}
            onDragStart={(ev) => {
              ev.dataTransfer.setData(DND_FX, 'emoji');
              ev.dataTransfer.setData(DND_FX_PARAMS, JSON.stringify({ name: i.name, style }));
              ev.dataTransfer.setData('text/plain', i.name);
              ev.dataTransfer.effectAllowed = 'copy';
            }}
          >
            <EmojiThumb name={i.name} style={style} />
            <span className="emoji-name">{i.name}</span>
            <button
              className="icon-btn add"
              onClick={(ev) => {
                ev.stopPropagation();
                add(i.name);
              }}
              title="Add at playhead"
              aria-label={`Add ${i.name} at playhead`}
            >
              <Plus size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
