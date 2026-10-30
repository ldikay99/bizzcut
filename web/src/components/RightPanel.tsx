import { useEffect, useRef } from 'react';
import { MessageSquare, SlidersHorizontal } from 'lucide-react';
import { Inspector } from './inspector/Inspector';
import { ChatPanel } from './chat/ChatPanel';
import { useEditor } from '../state/store';
import { useUi, type RightTab } from '../state/ui';
import { inspectorOnSelect, useChat } from '../state/chat';

const TABS: { id: RightTab; label: string; icon: React.ReactNode; tip: string }[] = [
  { id: 'inspector', label: 'Inspector', icon: <SlidersHorizontal size={14} />, tip: 'Inspector - every setting of the selected clip' },
  { id: 'chat', label: 'Chat', icon: <MessageSquare size={14} />, tip: 'Chat - tell the AI what to change, in any language' },
];

/** The right side of the editor: the inspector, or the AI chat. Picking a clip brings the inspector forward, unless
 *  the user is writing in the chat. */
export function RightPanel() {
  const tab = useUi((s) => s.rightTab);
  const set = useUi((s) => s.set);
  const busy = useChat((s) => s.busy);
  const selKey = useEditor((s) => s.selection.join(','));
  const prev = useRef(selKey);
  useEffect(() => {
    if (selKey && selKey !== prev.current) {
      const c = useChat.getState();
      if (inspectorOnSelect({ tab: useUi.getState().rightTab, focused: c.focused, draft: c.draft })) set({ rightTab: 'inspector' });
    }
    prev.current = selKey;
  }, [selKey, set]);
  return (
    <aside className="panel inspector right-panel">
      <nav className="tabs right-tabs" role="tablist" aria-label="Right panel">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={`tab ${tab === t.id ? 'active' : ''}`} title={t.tip} onClick={() => set({ rightTab: t.id })}>
            {t.icon}
            <span>{t.label}</span>
            {t.id === 'chat' && busy && tab !== 'chat' && <i className="tab-dot" aria-label="the AI is working" />}
          </button>
        ))}
      </nav>
      <div className={`panel-body ${tab === 'chat' ? 'chat-body' : ''}`} role="tabpanel">
        {tab === 'chat' ? <ChatPanel /> : <Inspector embedded />}
      </div>
    </aside>
  );
}
