import { useEffect, useRef } from 'react';
import { AudioLines, FileText, Film, History, LayoutTemplate, SlidersHorizontal, Sparkles } from 'lucide-react';
import { useEditor } from '../../state/store';
import { Inspector } from '../inspector/Inspector';
import type { LeftTab } from '../../state/ui';
import { useUi } from '../../state/ui';
import { EffectsLibrary } from './EffectsLibrary';
import { TemplatesPanel } from './TemplatesPanel';
import { TranscriptPanel } from './TranscriptPanel';
import { AudioPanel } from './AudioPanel';
import { MediaPanel } from './MediaPanel';
import { HistoryPanel } from './HistoryPanel';

const TABS: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
  { id: 'effects', label: 'Effects', icon: <Sparkles size={16} /> },
  { id: 'templates', label: 'Templates', icon: <LayoutTemplate size={16} /> },
  { id: 'transcript', label: 'Transcript', icon: <FileText size={16} /> },
  { id: 'audio', label: 'Audio', icon: <AudioLines size={16} /> },
  { id: 'media', label: 'Media', icon: <Film size={16} /> },
  { id: 'history', label: 'History', icon: <History size={16} /> },
];

const INSPECTOR_TAB = { id: 'inspector' as LeftTab, label: 'Inspector', icon: <SlidersHorizontal size={16} /> };

/** Library tabs; in the compact layout it also hosts the inspector (as a tab, selected when a clip is picked). */
export function LeftPanel({ withInspector = false }: { withInspector?: boolean }) {
  const stored = useUi((s) => s.leftTab);
  const set = useUi((s) => s.set);
  const tab: LeftTab = !withInspector && stored === 'inspector' ? 'effects' : stored;
  const selKey = useEditor((s) => s.selection.join(','));
  const prevSel = useRef(selKey);
  useEffect(() => {
    if (withInspector && selKey && selKey !== prevSel.current) set({ leftTab: 'inspector' });
    prevSel.current = selKey;
  }, [selKey, withInspector, set]);
  const tabs = withInspector ? [INSPECTOR_TAB, ...TABS] : TABS;
  return (
    <aside className="panel left-panel">
      <nav className={`tabs ${tabs.length > 6 ? 'many' : ''}`} role="tablist" aria-label="Library">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`tab ${tab === t.id ? 'active' : ''}`}
            onClick={() => set({ leftTab: t.id })}
            title={t.label}
          >
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <div className="panel-body" role="tabpanel">
        {tab === 'effects' && <EffectsLibrary />}
        {tab === 'templates' && <TemplatesPanel />}
        {tab === 'transcript' && <TranscriptPanel />}
        {tab === 'audio' && <AudioPanel />}
        {tab === 'media' && <MediaPanel />}
        {tab === 'history' && <HistoryPanel />}
        {tab === 'inspector' && <Inspector embedded />}
      </div>
    </aside>
  );
}
