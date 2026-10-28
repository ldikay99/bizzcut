import { LayoutTemplate } from 'lucide-react';
import { trackDef, trackForFx } from '../../model/tracks';
import { insertTemplate } from '../../state/actions';
import { useEditor } from '../../state/store';
import { DND_TEMPLATE } from './EffectsLibrary';

export function TemplatesPanel() {
  const templates = useEditor((s) => s.templates);
  const catalog = useEditor((s) => s.catalog);
  if (!templates.length) return <div className="muted pad">The catalog has no templates.</div>;
  return (
    <ul className="tpl-list">
      {templates.map((t) => {
        const len = Math.max(0, ...t.clips.map((c) => c.end));
        return (
          <li
            key={t.name}
            className="tpl"
            draggable
            onDragStart={(ev) => {
              ev.dataTransfer.setData(DND_TEMPLATE, t.name);
              ev.dataTransfer.effectAllowed = 'copy';
            }}
          >
            <div className="row between">
              <div className="lib-name">
                <LayoutTemplate size={14} className="muted" /> {t.label}
              </div>
              <span className="mono small muted">{len.toFixed(1)} s</span>
            </div>
            {t.desc && <div className="lib-desc">{t.desc}</div>}
            {/* mini timeline of the template */}
            <div className="tpl-mini" aria-hidden>
              {t.clips.map((c, i) => {
                const tr = c.track ?? trackForFx(c.fx, catalog);
                return (
                  <span
                    key={i}
                    title={c.fx}
                    style={{
                      left: `${(c.start / (len || 1)) * 100}%`,
                      width: `${Math.max(2, ((c.end - c.start) / (len || 1)) * 100)}%`,
                      top: `${['camera', 'overlay', 'text', 'captions', 'transitions', 'grade', 'audio'].indexOf(trackDef(tr).id) * 4}px`,
                      background: trackDef(tr).color,
                    }}
                  />
                );
              })}
            </div>
            <div className="row between">
              <span className="muted small">{t.clips.map((c) => c.fx).join(' · ')}</span>
              <button className="btn btn-small" onClick={() => insertTemplate(t)}>
                Insert at playhead
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
