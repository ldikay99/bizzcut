import { useEffect, useRef } from 'react';
import { AudioLines, FileText, Film, History, LayoutTemplate, MessageSquare, Palette, Shapes, SlidersHorizontal, Sparkles } from 'lucide-react';
import { presetsOf, swapTargets } from '../../model/presets';
import { selectPlan, useEditor } from '../../state/store';
import { Inspector } from '../inspector/Inspector';
import { ChatPanel } from '../chat/ChatPanel';
import { inspectorOnSelect, useChat } from '../../state/chat';
import type { LeftTab } from '../../state/ui';
import { useUi } from '../../state/ui';
import { EffectsLibrary } from './EffectsLibrary';
import { TemplatesPanel } from './TemplatesPanel';
import { TranscriptPanel } from './TranscriptPanel';
import { AudioPanel } from './AudioPanel';
import { MediaPanel } from './MediaPanel';
import { HistoryPanel } from './HistoryPanel';
import { StylesPanel } from './StylesPanel';
import { BrandPanel } from './BrandPanel';

const TABS: { id: LeftTab; label: string; icon: React.ReactNode }[] = [
  { id: 'effects', label: 'Effects', icon: <Sparkles size={16} /> },
  { id: 'styles', label: 'Styles', icon: <Palette size={16} /> },
  { id: 'templates', label: 'Templates', icon: <LayoutTemplate size={16} /> },
  { id: 'transcript', label: 'Transcript', icon: <FileText size={16} /> },
  { id: 'audio', label: 'Audio', icon: <AudioLines size={16} /> },
  { id: 'media', label: 'Media', icon: <Film size={16} /> },
  { id: 'brand', label: 'Brand', icon: <Shapes size={16} /> },
  { id: 'history', label: 'History', icon: <History size={16} /> },
];

const TIPS: Partial<Record<LeftTab, string>> = { media: 'Media - your videos, photos and audio', brand: 'Brand - colours, fonts and logo every scene and title uses' };

const INSPECTOR_TAB = { id: 'inspector' as LeftTab, label: 'Inspector', icon: <SlidersHorizontal size={16} /> };
const CHAT_TAB = { id: 'chat' as LeftTab, label: 'Chat', icon: <MessageSquare size={16} /> };
/** tabs that are only browsing: picking a clip there opens its looks (Styles). The Media bin is not one of them:
 *  picking an entry there selects its clips and the panel stays on the bin. */
const BROWSING: LeftTab[] = ['effects', 'templates', 'styles'];

/** Library tabs; in the compact layout it also hosts the inspector (as a tab, selected when a clip is picked). */
export function LeftPanel({ withInspector = false }: { withInspector?: boolean }) {
  const stored = useUi((s) => s.leftTab);
  const set = useUi((s) => s.set);
  // the inspector and the chat live here only in the compact layout (else in the right panel)
  const tab: LeftTab = !withInspector && (stored === 'inspector' || stored === 'chat') ? 'effects' : stored;
  const selKey = useEditor((s) => s.selection.join(','));
  // the single selected clip has looks to pick from (catalog presets, or a transition that can be swapped)
  const hasStyles = useEditor((s) => {
    if (s.selection.length !== 1) return false;
    const c = selectPlan(s).effects.find((x) => x.id === s.selection[0]);
    const spec = c ? s.catalog.get(c.fx) : undefined;
    return !!spec && (presetsOf(spec).length > 0 || swapTargets(c!, s.effects).some((e) => e.name !== c!.fx));
  });
  const prevSel = useRef(selKey);
  useEffect(() => {
    if (selKey && selKey !== prevSel.current) {
      const c = useChat.getState();
      if (withInspector && (tab !== 'chat' || inspectorOnSelect({ tab: 'chat', focused: c.focused, draft: c.draft }))) set({ leftTab: 'inspector' });
      else if (hasStyles && BROWSING.includes(tab)) set({ leftTab: 'styles' });
    }
    prevSel.current = selKey;
  }, [selKey, withInspector, set, hasStyles, tab]);
  const tabs = withInspector ? [INSPECTOR_TAB, CHAT_TAB, ...TABS] : TABS;
  return (
    <aside className="panel left-panel">
      <nav className={`tabs ${tabs.length > 6 ? 'many' : ''}`} role="tablist" aria-label="Library">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            className={`tab ${tab === t.id ? 'active' : ''} ${t.id === 'media' ? 'tab-media' : ''}`}
            onClick={() => set({ leftTab: t.id })}
            title={TIPS[t.id] ?? t.label}
          >
            {t.icon}
            <span>{t.label}</span>
            {t.id === 'styles' && hasStyles && tab !== 'styles' && <i className="tab-dot" aria-label="looks available for the selected clip" />}
          </button>
        ))}
      </nav>
      <div className="panel-body" role="tabpanel">
        {tab === 'effects' && <EffectsLibrary />}
        {tab === 'styles' && <StylesPanel />}
        {tab === 'templates' && <TemplatesPanel />}
        {tab === 'transcript' && <TranscriptPanel />}
        {tab === 'audio' && <AudioPanel />}
        {tab === 'media' && <MediaPanel />}
        {tab === 'brand' && <BrandPanel />}
        {tab === 'history' && <HistoryPanel />}
        {tab === 'inspector' && <Inspector embedded />}
        {tab === 'chat' && <ChatPanel />}
      </div>
    </aside>
  );
}
