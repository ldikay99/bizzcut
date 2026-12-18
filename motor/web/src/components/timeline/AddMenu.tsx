// "Add" menu: pick what to add (text, sticker, B-roll, reference, transition, filter, template...), it lands at the
// playhead in the right lane. Categories come from the effect catalog; empty ones are hidden.
import { useEffect, useMemo, useRef, useState } from 'react';
import { LayoutTemplate, Plus } from 'lucide-react';
import type { EffectSpec, TrackKind } from '../../api/types';
import { addEffect, insertTemplate } from '../../state/actions';
import { playback } from '../../state/playback';
import { useEditor } from '../../state/store';
import { TRACK_BY_ID } from '../../model/tracks';
import { LaneIcon } from './laneIcons';

interface Cat {
  id: string;
  label: string;
  hint: string;
  icon: TrackKind;
  match(e: EffectSpec): boolean;
}

const has = (e: EffectSpec, re: RegExp) => re.test(`${e.name} ${e.label}`.toLowerCase());

const CATS: Cat[] = [
  { id: 'text', label: 'Text', hint: 'titles, headlines, kinetic words', icon: 'text', match: (e) => e.category === 'text' },
  { id: 'captions', label: 'Captions', hint: 'the spoken words on screen', icon: 'captions', match: (e) => e.category === 'captions' },
  { id: 'sticker', label: 'Sticker', hint: 'drawn marks, stamps, pop-ups', icon: 'overlay', match: (e) => has(e, /sticker|scribble|stamp|arrow|doodle|tap|pause-point|countdown|emoji|badge/) || e.category === 'social' },
  { id: 'broll', label: 'B-roll', hint: 'another clip over or beside you', icon: 'overlay', match: (e) => has(e, /b-?roll|pip|picture|insert|cutaway|split/) },
  { id: 'reference', label: 'Reference', hint: 'cards with examples, frames of this video', icon: 'overlay', match: (e) => e.name === 'refs' || e.category === 'cards' },
  { id: 'motion', label: 'Motion & data', hint: 'orbits, graphs, walls', icon: 'overlay', match: (e) => ['motion', 'data', 'background'].includes(e.category) },
  { id: 'camera', label: 'Camera', hint: 'punch-ins and pushes', icon: 'camera', match: (e) => e.category === 'camera' },
  { id: 'transition', label: 'Transition', hint: 'on the cut nearest the playhead', icon: 'transitions', match: (e) => e.category === 'transition' },
  { id: 'filter', label: 'Filter', hint: 'colour and looks', icon: 'grade', match: (e) => e.category === 'grade' },
];

export const OPEN_ADD_MENU = 'reel:add-menu';

export function AddMenu() {
  const effects = useEditor((s) => s.effects);
  const templates = useEditor((s) => s.templates);
  const [open, setOpen] = useState(false);
  const [cat, setCat] = useState('text');
  const ref = useRef<HTMLDivElement>(null);
  const cats = useMemo(() => CATS.map((c) => ({ ...c, items: effects.filter((e) => e.name !== 'media' && c.match(e)) })).filter((c) => c.items.length), [effects]);

  useEffect(() => {
    const on = () => setOpen(true);
    window.addEventListener(OPEN_ADD_MENU, on);
    return () => window.removeEventListener(OPEN_ADD_MENU, on);
  }, []);
  useEffect(() => {
    if (!open) return;
    const off = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('keydown', esc);
    };
  }, [open]);

  const current = cat === 'template' ? null : cats.find((c) => c.id === cat) ?? cats[0];
  return (
    <div className="popover-wrap add-menu" ref={ref}>
      <button className="btn btn-small add-btn" onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} title="Add text, a sticker, B-roll, a transition, a filter or a template at the playhead (A)">
        <Plus size={14} /> Add
      </button>
      {open && (
        <div className="popover add-pop" role="menu">
          <div className="add-cats">
            {cats.map((c) => (
              <button key={c.id} className={`add-cat ${current?.id === c.id && cat !== 'template' ? 'active' : ''}`} onClick={() => setCat(c.id)} onMouseEnter={() => setCat(c.id)}>
                <span style={{ color: TRACK_BY_ID[c.icon].color }}>
                  <LaneIcon track={c.icon} size={14} />
                </span>
                <span className="col">
                  <span>{c.label}</span>
                  <span className="muted small">{c.hint}</span>
                </span>
              </button>
            ))}
            {templates.length > 0 && (
              <button className={`add-cat ${cat === 'template' ? 'active' : ''}`} onClick={() => setCat('template')} onMouseEnter={() => setCat('template')}>
                <LayoutTemplate size={14} />
                <span className="col">
                  <span>Template</span>
                  <span className="muted small">a ready-made group of clips</span>
                </span>
              </button>
            )}
          </div>
          <div className="add-items">
            <div className="muted small add-where">Adds at {playback.time.toFixed(2)} s</div>
            {cat === 'template'
              ? templates.map((t) => (
                  <button
                    key={t.name}
                    className="add-item"
                    onClick={() => {
                      insertTemplate(t);
                      setOpen(false);
                    }}
                  >
                    <span className="add-name">{t.label}</span>
                    <span className="muted small">{t.desc ?? `${t.clips.length} clips`}</span>
                  </button>
                ))
              : current?.items.map((e) => (
                  <button
                    key={e.name}
                    className="add-item"
                    onClick={() => {
                      addEffect(e.name);
                      setOpen(false);
                    }}
                    title={e.desc}
                  >
                    <span className="add-name">{e.label}</span>
                    <span className="muted small add-desc">{e.desc}</span>
                  </button>
                ))}
          </div>
        </div>
      )}
    </div>
  );
}
