import { X } from 'lucide-react';
import { Inspector } from './inspector/Inspector';
import { ChatPanel } from './chat/ChatPanel';
import { useEditor } from '../state/store';

/** The inspector's own column, between the player and the chat: open while a clip is selected (Editor.tsx). */
export function InspectorColumn() {
  return (
    <aside className="panel inspector inspector-column" aria-label="Inspector">
      <div className="panel-title">
        <span>Inspector</span>
        <button className="icon-btn inspector-close" title="Close (deselect)" aria-label="Close the inspector" onClick={() => useEditor.setState({ selection: [] })}>
          <X size={14} />
        </button>
      </div>
      <div className="panel-body">
        <Inspector embedded />
      </div>
    </aside>
  );
}

/** The AI chat: always in view, the right-most column at full height of the work area. */
export function ChatColumn() {
  return (
    <aside className="panel chat-column" aria-label="AI chat">
      <ChatPanel title="AI Chat" />
    </aside>
  );
}
