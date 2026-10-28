import { memo, useMemo, useState } from 'react';
import { EmptySearch } from '../../brand/Illustrations';
import { Plus, Search } from 'lucide-react';
import type { EffectSpec } from '../../api/types';
import { TRACK_BY_ID } from '../../model/tracks';
import { addEffect } from '../../state/actions';
import { useEditor } from '../../state/store';

const ORDER = ['captions', 'text', 'motion', 'cards', 'social', 'data', 'camera', 'transition', 'grade', 'background', 'audio'];
export const DND_FX = 'application/x-reel-fx';
export const DND_TEMPLATE = 'application/x-reel-template';

const EffectItem = memo(function EffectItem({ e }: { e: EffectSpec }) {
  const color = TRACK_BY_ID[e.track]?.color ?? '#888';
  return (
    <li
      className="lib-item"
      draggable
      onDragStart={(ev) => {
        ev.dataTransfer.setData(DND_FX, e.name);
        ev.dataTransfer.setData('text/plain', e.name);
        ev.dataTransfer.effectAllowed = 'copy';
      }}
      onDoubleClick={() => addEffect(e.name)}
      title={`${e.desc ?? ''}\n\nDrag onto the timeline, or double-click to add at the playhead.`}
    >
      <span className="dot" style={{ background: color }} />
      <div className="grow">
        <div className="lib-name">{e.label}</div>
        <div className="lib-desc">{e.desc}</div>
      </div>
      <button className="icon-btn add" onClick={() => addEffect(e.name)} title="Add at playhead" aria-label={`Add ${e.label} at playhead`}>
        <Plus size={14} />
      </button>
    </li>
  );
});

export function EffectsLibrary() {
  const effects = useEditor((s) => s.effects);
  const [q, setQ] = useState('');
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const m = new Map<string, EffectSpec[]>();
    for (const e of effects) {
      if (needle && !`${e.name} ${e.label} ${e.desc ?? ''} ${e.category}`.toLowerCase().includes(needle)) continue;
      const k = e.category || 'other';
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(e);
    }
    return [...m.entries()].sort((a, b) => {
      const ia = ORDER.indexOf(a[0]);
      const ib = ORDER.indexOf(b[0]);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a[0].localeCompare(b[0]);
    });
  }, [effects, q]);

  return (
    <div className="lib">
      <label className="search block">
        <Search size={14} />
        <input placeholder={`Search ${effects.length} effects`} value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search effects" />
      </label>
      {!groups.length && (
        <div className="empty-state">
          <EmptySearch />
          <div>No effect matches “{q}”.</div>
        </div>
      )}
      {groups.map(([cat, list]) => (
        <section key={cat} className="lib-group">
          <h3 className="lib-cat">
            {cat} <span className="muted">{list.length}</span>
          </h3>
          <ul>
            {list.map((e) => (
              <EffectItem key={e.name} e={e} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
