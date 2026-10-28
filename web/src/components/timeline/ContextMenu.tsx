import { useEffect, useRef } from 'react';
import * as A from '../../state/actions';
import { useEditor } from '../../state/store';

export function ContextMenu({ x, y, onClose }: { x: number; y: number; onClose(): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const n = useEditor((s) => s.selection.length);
  useEffect(() => {
    const off = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('keydown', esc);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('keydown', esc);
    };
  }, [onClose]);
  const item = (label: string, kbd: string, fn: () => void) => (
    <button
      className="menu-item"
      onClick={() => {
        fn();
        onClose();
      }}
    >
      <span>{label}</span>
      <kbd>{kbd}</kbd>
    </button>
  );
  const left = Math.min(x, window.innerWidth - 220);
  const top = Math.min(y, window.innerHeight - 260);
  return (
    <div className="menu" ref={ref} style={{ left, top }} role="menu">
      <div className="menu-head muted small">{n} clip{n === 1 ? '' : 's'}</div>
      {item('Split at playhead', 'S', A.splitAtPlayhead)}
      {item('Duplicate', 'Ctrl+D', A.duplicateSelected)}
      {item('Copy', 'Ctrl+C', () => A.copySelected())}
      {item('Cut', 'Ctrl+X', () => A.copySelected(true))}
      {item('Paste at playhead', 'Ctrl+V', () => void A.paste())}
      {item('Enable / disable', 'E', A.toggleEnabledSelected)}
      {item('Delete', 'Del', A.deleteSelected)}
    </div>
  );
}
