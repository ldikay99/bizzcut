import { useEffect, useRef, useState } from 'react';
import { Inspector } from './inspector/Inspector';
import { ChatPanel } from './chat/ChatPanel';
import { Resizer } from './Resizer';
import { useUi } from '../state/ui';

/** room the inspector always keeps above the chat, and the chat's own minimum */
const INSPECTOR_MIN = 140;
const CHAT_MIN = 150;

/** The right side of the editor: the inspector of the selected clip on top and the AI chat under it, both in view
 *  at once; the line between them sets how tall the chat is. */
export function RightPanel() {
  const chatH = useUi((s) => s.chatH);
  const set = useUi((s) => s.set);
  const box = useRef<HTMLElement>(null);
  const [room, setRoom] = useState(600);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setRoom(el.clientHeight));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const max = Math.max(CHAT_MIN, room - INSPECTOR_MIN);
  const h = Math.max(CHAT_MIN, Math.min(max, chatH));
  return (
    <aside className="panel inspector right-panel" ref={box} style={{ '--chat-h': `${h}px` } as React.CSSProperties}>
      <section className="right-inspector" aria-label="Inspector">
        <div className="panel-title">Inspector</div>
        <div className="panel-body">
          <Inspector embedded />
        </div>
      </section>
      <Resizer
        axis="y"
        value={h}
        min={CHAT_MIN}
        max={max}
        invert
        onPreview={(v) => box.current?.style.setProperty('--chat-h', `${v}px`)}
        onChange={(v) => set({ chatH: v })}
      />
      <section className="right-chat" aria-label="AI chat">
        <ChatPanel title="Chat" />
      </section>
    </aside>
  );
}
