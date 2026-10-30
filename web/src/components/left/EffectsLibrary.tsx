// Effects library: every effect as a live animated thumbnail on the project's own frame (sample text for titles),
// grouped by category with search and category chips. Drag a card onto the timeline, double-click it or use its
// add button to place it at the playhead. Thumbnails share the renderer of the Styles panel (preview/thumbs.ts).
import { useEffect, useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { EmptySearch } from '../../brand/Illustrations';
import type { Clip, EffectSpec } from '../../api/types';
import { defaultParams } from '../../model/plan';
import { addEffect } from '../../state/actions';
import { useEditor, useWords } from '../../state/store';
import type { GridItem, GridSection } from './ThumbGrid';
import { ThumbGrid } from './ThumbGrid';
import { prefetchLoops } from './fxLoops';
import { useThumbScene } from './thumbScene';
import { EmojiLibrary } from './EmojiLibrary';
import './styles-panel.css';

const ORDER = ['captions', 'text', 'motion', 'cards', 'social', 'data', 'camera', 'transition', 'grade', 'background', 'audio'];
const TITLES: Record<string, string> = {
  captions: 'Captions', text: 'Text', motion: 'Motion', cards: 'Cards', social: 'Social', data: 'Data', camera: 'Camera',
  transition: 'Transitions', grade: 'Looks', background: 'Background', audio: 'Audio',
};
export const DND_FX = 'application/x-reel-fx';
export const DND_TEMPLATE = 'application/x-reel-template';

/** a sample clip of an effect: its defaults (titles carry their sample words) */
export function sampleClip(e: EffectSpec): Clip {
  const d = e.default_duration ?? 3;
  return { id: `lib:${e.name}`, track: e.track, fx: e.name, start: 0, end: d, enabled: true, ...defaultParams(e) } as Clip;
}

function item(e: EffectSpec): GridItem {
  return {
    key: e.name,
    label: e.label,
    styled: sampleClip(e),
    spec: e,
    loopKey: e.name,
    title: `${e.label}${e.desc ? `: ${e.desc}` : ''}\n\nDrag onto the timeline, or double-click to add at the playhead.`,
    onDoubleClick: () => void addEffect(e.name),
    onDragStart: (ev) => {
      ev.dataTransfer.setData(DND_FX, e.name);
      ev.dataTransfer.setData('text/plain', e.name);
      ev.dataTransfer.effectAllowed = 'copy';
    },
    action: (
      <button
        className="icon-btn add"
        onClick={(ev) => {
          ev.stopPropagation();
          addEffect(e.name);
        }}
        title="Add at playhead"
        aria-label={`Add ${e.label} at playhead`}
      >
        <Plus size={14} />
      </button>
    ),
  };
}

/** the Effects tab: every effect, or the emoji and sticker library */
export function EffectsLibrary() {
  const [view, setView] = useState<'effects' | 'emojis'>('effects');
  return (
    <div className="styles-panel lib">
      <div className="lib-switch">
        <div className="seg" role="tablist" aria-label="Library">
          <button className={view === 'effects' ? 'active' : ''} onClick={() => setView('effects')} role="tab" aria-selected={view === 'effects'}>
            Effects
          </button>
          <button className={view === 'emojis' ? 'active' : ''} onClick={() => setView('emojis')} role="tab" aria-selected={view === 'emojis'}>
            Emojis
          </button>
        </div>
      </div>
      {view === 'effects' ? <EffectsGrid /> : <EmojiLibrary />}
    </div>
  );
}

function EffectsGrid() {
  const effects = useEditor((s) => s.effects);
  const words = useWords();
  const sceneAspect = useThumbScene();
  const projectId = useEditor((s) => s.projectId);
  const [q, setQ] = useState('');
  // loops of what the live thumbnails can't draw are made in the background before they are scrolled to
  useEffect(() => prefetchLoops(effects, defaultParams, projectId), [effects, projectId]);
  const sections = useMemo<GridSection[]>(() => {
    const needle = q.trim().toLowerCase();
    const m = new Map<string, EffectSpec[]>();
    for (const e of effects) {
      if (e.name === 'media') continue; // media clips come from the project's files (Media panel), not from the library
      if (needle && !`${e.name} ${e.label} ${e.desc ?? ''} ${e.category}`.toLowerCase().includes(needle)) continue;
      const k = e.category || 'other';
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return [...m.entries()]
      .sort((a, b) => {
        const ia = ORDER.indexOf(a[0]);
        const ib = ORDER.indexOf(b[0]);
        return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0]);
      })
      .map(([cat, list]) => ({ id: cat, title: TITLES[cat] ?? cat, items: list.map(item), aspect: sceneAspect }));
  }, [effects, q, sceneAspect]);
  const opts = useMemo(() => ({ overlayBg: 'scene' as const, sceneAspect }), [sceneAspect]);

  return (
    <div className="styles-panel">
      <div className="styles-head">
        <label className="search block">
          <Search size={14} />
          <input placeholder={`Search ${effects.length} effects`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search effects" />
        </label>
      </div>
      <ThumbGrid
        sections={sections}
        words={words}
        opts={opts}
        resetKey={q}
        empty={
          <div className="empty-state">
            <EmptySearch />
            <div>No effect matches “{q}”.</div>
          </div>
        }
      />
    </div>
  );
}
