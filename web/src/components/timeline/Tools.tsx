// The timeline tool switcher (Premiere-style): drawn icons, the shortcut in each tooltip.
import type { ToolId } from '../../model/keymap';
import { TOOLS } from '../../model/keymap';
import { setTool, useTool } from '../../state/tools';
import { useEditor } from '../../state/store';

const S = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

/** 16 px line drawings of each tool */
export function ToolIcon({ id, size = 16 }: { id: ToolId; size?: number }) {
  const body = (() => {
    switch (id) {
      case 'select':
        return <path {...S} d="M4 2.5l8.5 6.2-3.9.6 2.2 4.3-1.6.8-2.2-4.3L4 13z" />;
      case 'razor':
        return (
          <g {...S}>
            <path d="M3 13.5L10.8 3.2a1.6 1.6 0 0 1 2.4 2.1L6.2 13.5z" />
            <path d="M8.2 10.4l2.4 2.6" />
            <path d="M2 14.5h12" strokeDasharray="1.6 1.8" />
          </g>
        );
      case 'forward':
        return (
          <g {...S}>
            <path d="M2.5 3v10" />
            <path d="M5.5 5.5h4.5M5.5 10.5h4.5" />
            <path d="M10.5 3.5l3 2-3 2M10.5 8.5l3 2-3 2" />
          </g>
        );
      case 'ripple':
        return (
          <g {...S}>
            <path d="M2 4.5h5v7H2" />
            <path d="M9 8h5M12 6l2 2-2 2" />
            <path d="M9 4.5v7" />
          </g>
        );
      case 'roll':
        return (
          <g {...S}>
            <path d="M1.5 4.5h5v7h-5M14.5 4.5h-5v7h5" />
            <path d="M8 2.5v11" />
            <path d="M5.8 8H3.6M10.2 8h2.2" />
          </g>
        );
      case 'slip':
        return (
          <g {...S}>
            <path d="M5 4.5v7M11 4.5v7" />
            <path d="M2.5 8h11M4 6.5L2.5 8 4 9.5M12 6.5L13.5 8 12 9.5" />
          </g>
        );
      case 'hand':
        return (
          <path
            {...S}
            d="M5.5 8.5V4a1 1 0 0 1 2 0v3.5V3a1 1 0 0 1 2 0v4.5V4a1 1 0 0 1 2 0v5.2c0 2.6-1.6 4.8-4.2 4.8-1.5 0-2.4-.6-3.3-1.8L2.4 9.4a1 1 0 0 1 1.5-1.3z"
          />
        );
      case 'zoom':
        return (
          <g {...S}>
            <circle cx="7" cy="7" r="4.3" />
            <path d="M10.2 10.2l3.6 3.6M5 7h4M7 5v4" />
          </g>
        );
    }
  })();
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden focusable="false">
      {body}
    </svg>
  );
}

export function ToolSwitcher() {
  const tool = useTool((s) => s.tool);
  const allRows = useTool((s) => s.allRows);
  const hasPieces = useEditor((s) => !!s.history.entries[s.history.index].doc.edl?.segments.length);
  const tools = TOOLS.filter((t) => t.id !== 'slip' || hasPieces);
  return (
    <div className="tool-switch" role="toolbar" aria-label="Timeline tools">
      {tools.map((t) => (
        <button
          key={t.id}
          className={`tool-btn ${tool === t.id ? 'on' : ''}`}
          aria-pressed={tool === t.id}
          title={`${t.label} (${t.key})${t.id === 'forward' && allRows && tool === 'forward' ? ' - every row' : ''}: ${t.help}`}
          onClick={(e) => setTool(t.id, t.id === 'forward' && e.shiftKey)}
        >
          <ToolIcon id={t.id} />
          {t.id === 'forward' && allRows && tool === 'forward' && <span className="tool-badge">all</span>}
        </button>
      ))}
    </div>
  );
}
