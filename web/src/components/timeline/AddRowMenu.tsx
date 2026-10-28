// "+ Row" in the corner over the row headers: adds an empty row of a kind on top of its group (Overlay 2, Text 3,
// V2, A2...). Higher rows draw on top of lower ones, so a new row is where a new layer goes.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Plus } from 'lucide-react';
import type { TrackKind } from '../../api/types';
import { TRACK_BY_ID } from '../../model/tracks';
import { addRowOf } from '../../state/pieces';
import { LaneIcon } from './laneIcons';

const KINDS: { kind: TrackKind; hint: string }[] = [
  { kind: 'overlay', hint: 'graphics, cards, stickers, B-roll effects' },
  { kind: 'text', hint: 'titles and words on screen' },
  { kind: 'captions', hint: 'a second caption style or language' },
  { kind: 'camera', hint: 'camera moves that combine with others' },
  { kind: 'grade', hint: 'colour filters that stack' },
  { kind: 'video', hint: 'another video or image over the footage' },
  { kind: 'audio', hint: 'music, sound effects, another voice' },
];

export function AddRowMenu() {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const pop = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && !pop.current?.contains(e.target as Node) && setOpen(false);
    window.addEventListener('pointerdown', off, true);
    return () => window.removeEventListener('pointerdown', off, true);
  }, [open]);
  useEffect(() => {
    if (open) items.current[active]?.focus();
  }, [open, active]);

  const add = (kind: TrackKind) => {
    const id = addRowOf(kind);
    setOpen(false);
    // bring the new row into view and give it the keyboard (F2 renames it)
    requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>(`.track-head[data-row="${id}"]`);
      el?.scrollIntoView({ block: 'nearest' });
      el?.focus();
    });
  };

  return (
    <div className="popover-wrap addrow" ref={ref} onPointerDown={(e) => e.stopPropagation()}>
      <button
        className="addrow-btn"
        onClick={(e) => {
          // the menu lives outside the scrolling timeline (fixed, kept inside the window)
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ left: Math.max(4, Math.min(r.left, window.innerWidth - 284)), top: Math.max(4, Math.min(r.bottom + 4, window.innerHeight - 380)) });
          setActive(0);
          setOpen(!open);
        }}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Add a row (Overlay 2, Text 2, V2, A2...). Rows stack: higher rows draw on top of lower ones."
      >
        <Plus size={12} /> Row
      </button>
      {open &&
        pos &&
        createPortal(
        <div
          ref={pop}
          className="popover addrow-pop"
          style={{ left: pos.left, top: pos.top }}
          role="menu"
          aria-label="Add a row"
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              e.stopPropagation();
              setOpen(false);
              ref.current?.querySelector<HTMLElement>('.addrow-btn')?.focus();
            } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              e.stopPropagation();
              setActive((a) => (a + (e.key === 'ArrowDown' ? 1 : KINDS.length - 1)) % KINDS.length);
            }
          }}
        >
          <div className="muted small addrow-note">New rows go on top of their group: higher rows draw on top.</div>
          {KINDS.map((k, i) => (
            <button key={k.kind} ref={(el) => void (items.current[i] = el)} className="add-cat" role="menuitem" onClick={() => add(k.kind)} onMouseEnter={() => setActive(i)}>
              <span style={{ color: TRACK_BY_ID[k.kind].color }}>
                <LaneIcon track={k.kind} size={14} />
              </span>
              <span className="col">
                <span>{TRACK_BY_ID[k.kind].label}</span>
                <span className="muted small">{k.hint}</span>
              </span>
            </button>
          ))}
        </div>,
          (document.fullscreenElement as HTMLElement | null) ?? document.body,
        )}
    </div>
  );
}
