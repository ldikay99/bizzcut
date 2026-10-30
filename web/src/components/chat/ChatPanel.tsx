import { useEffect, useLayoutEffect, useRef } from 'react';
import { AlertTriangle, ArrowUp, Check, Loader2, MessageSquarePlus, Sparkles, Square, Undo2 } from 'lucide-react';
import { clearChatHistory, loadChat, sendChat, stopChat, undoCard, useChat, type ChatCard, type ChatMessage } from '../../state/chat';
import { useEditor } from '../../state/store';
import { onReconnect } from '../../state/connection';
import './chat.css';

/** What each tool call is, in a few words (the server's summary says what it did). */
const TOOL_LABEL: Record<string, string> = {
  get_project: 'Read the project',
  get_timeline: 'Read the timeline',
  get_transcript: 'Read the transcript',
  find_phrase: 'Found a phrase',
  get_clip: 'Read a clip',
  list_effects: 'Searched effects',
  describe_effect: 'Read an effect',
  list_presets: 'Read the styles',
  edit_clips: 'Edited clips',
  add_clip: 'Added a clip',
  update_clip: 'Changed a clip',
  move_clip: 'Moved a clip',
  remove_clip: 'Removed a clip',
  swap_effect: 'Swapped an effect',
  apply_preset: 'Applied a style',
  edit_words: 'Corrected captions',
  check_edit: 'Checked the edit',
  still: 'Looked at a frame',
  undo: 'Undid a change',
  redo: 'Redid a change',
  report_limitation: 'Noted a limit',
};

const STOPPED: Record<string, string> = {
  max_steps: 'Stopped: the AI reached its step limit for one message. Ask it to continue.',
  max_tokens: 'Stopped: this message used its token budget. Ask for a smaller change.',
  aborted: 'Stopped.',
  safety: 'The AI did not answer this message.',
};

/** **bold** in the AI's text; everything else as written (line breaks kept). */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) => (p.startsWith('**') && p.endsWith('**') && p.length > 4 ? <strong key={i}>{p.slice(2, -2)}</strong> : <span key={i}>{p}</span>))}
    </>
  );
}

export function ChatCardView({ card, onUndo }: { card: ChatCard; onUndo?: () => void }) {
  return (
    <div className={`chat-card ${card.status} ${card.edit ? 'edit' : ''} ${card.undone ? 'undone' : ''}`}>
      <span className="chat-card-icon" aria-hidden>
        {card.status === 'running' ? <Loader2 size={12} className="spin" /> : card.status === 'error' ? <AlertTriangle size={12} /> : card.edit ? <Sparkles size={12} /> : <Check size={12} />}
      </span>
      <div className="chat-card-body">
        <div className="chat-card-title">{TOOL_LABEL[card.tool] ?? card.tool}</div>
        {card.summary && <div className="chat-card-sum">{card.undone ? `Undone - ${card.summary}` : card.summary}</div>}
      </div>
      {card.edit && card.status === 'ok' && !card.undone && onUndo && (
        <button className="icon-btn chat-undo" title="Undo this change" aria-label="Undo this change" onClick={onUndo}>
          <Undo2 size={13} />
        </button>
      )}
    </div>
  );
}

export function ChatMessageView({ m, onUndo }: { m: ChatMessage; onUndo?: (card: ChatCard) => void }) {
  if (m.role === 'user') return <div className="chat-msg user">{m.text}</div>;
  const thinking = m.status === 'streaming' && !m.text && !m.cards.some((c) => c.status === 'running');
  return (
    <div className={`chat-msg assistant ${m.status}`}>
      {m.cards.length > 0 && (
        <div className="chat-cards">
          {m.cards.map((c) => (
            <ChatCardView key={c.id} card={c} onUndo={onUndo ? () => onUndo(c) : undefined} />
          ))}
        </div>
      )}
      {m.text && (
        <div className="chat-text">
          <RichText text={m.text} />
        </div>
      )}
      {thinking && (
        <div className="chat-thinking muted small">
          <Loader2 size={12} className="spin" /> Thinking...
        </div>
      )}
      {m.status === 'stopped' && m.stopped && <div className="chat-note muted small">{STOPPED[m.stopped] ?? 'Stopped.'}</div>}
      {m.status === 'error' && <div className="chat-error small">{m.error ?? 'The AI chat failed.'}</div>}
    </div>
  );
}

const EXAMPLES = ['agrega un título que diga Hola al inicio', 'add captions to the whole video', 'pon una transición en cada corte'];

/** The AI chat: tell the AI what to change, in any language; its edits appear in the timeline as it makes them. */
/** `title`: the panel's name shown in its head (the right panel, where it sits under the inspector); without it the
 *  head says what the chat does (the compact layout's tab already names it). */
export function ChatPanel({ title }: { title?: string }) {
  const project = useEditor((s) => s.projectId);
  const { available, messages, busy, draft, loadError } = useChat();
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    if (project) void loadChat(project);
  }, [project]);
  useEffect(() => onReconnect(() => project && void loadChat(project, true)), [project]);

  // follow the conversation while it is written, unless the user scrolled up to read
  useLayoutEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [messages]);

  // the input grows with the text (up to a limit)
  useLayoutEffect(() => {
    const el = input.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(160, el.scrollHeight)}px`;
  }, [draft]);

  const send = () => {
    stick.current = true;
    void sendChat();
  };

  if (available === false)
    return (
      <div className="chat-panel">
        <div className="empty-state chat-off">
          <Sparkles size={22} />
          <div>The AI chat is not set up on this server.</div>
          <div className="muted small">The owner adds an AI key to the server (REEL_AI_API_KEY) and restarts it. Any AI can still edit this project through MCP.</div>
        </div>
      </div>
    );

  return (
    <div className="chat-panel">
      <div className="chat-head">
        {title ? (
          <span className="chat-title" title="Ask in any language: the AI edits this project.">
            <Sparkles size={13} />
            {title}
            {busy && <Loader2 size={12} className="spin" aria-label="the AI is working" />}
          </span>
        ) : (
          <span className="muted small">Ask in any language: the AI edits this project.</span>
        )}
        <button className="icon-btn" title="New conversation (the edits stay)" aria-label="New conversation" disabled={busy || !messages.length} onClick={() => void clearChatHistory()}>
          <MessageSquarePlus size={14} />
        </button>
      </div>
      <div
        className="chat-list"
        ref={list}
        onScroll={(e) => {
          const el = e.currentTarget;
          stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
        }}
        aria-live="polite"
      >
        {loadError && <div className="chat-error small">Could not load the conversation: {loadError}</div>}
        {!messages.length && !loadError && (
          <div className="chat-empty">
            <Sparkles size={20} />
            <div>Tell the AI what to change.</div>
            <div className="chat-examples">
              {EXAMPLES.map((x) => (
                <button key={x} className="chat-example" disabled={available === null} onClick={() => useChat.setState({ draft: x })}>
                  {x}
                </button>
              ))}
            </div>
          </div>
        )}
        {messages.map((m) => (
          <ChatMessageView key={m.id} m={m} onUndo={(c) => void undoCard(m.id, c)} />
        ))}
      </div>
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) send();
        }}
      >
        <textarea
          ref={input}
          className="input"
          rows={1}
          spellCheck
          placeholder="Describe the change..."
          value={draft}
          maxLength={4000}
          onChange={(e) => useChat.setState({ draft: e.target.value })}
          onFocus={() => useChat.setState({ focused: true })}
          onBlur={() => useChat.setState({ focused: false })}
          onKeyDown={(e) => {
            e.stopPropagation();
            // Enter sends, Shift+Enter is a new line; never while an accent or an IME word is being composed
            // (Safari reports the end of a composition as keyCode 229)
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) {
              e.preventDefault();
              if (!busy) send();
            }
          }}
        />
        {busy ? (
          <button type="button" className="btn chat-send" title="Stop" aria-label="Stop" onClick={stopChat}>
            <Square size={13} />
          </button>
        ) : (
          <button type="submit" className="btn btn-primary chat-send" title="Send (Enter)" aria-label="Send" disabled={!draft.trim() || available !== true}>
            <ArrowUp size={15} />
          </button>
        )}
      </form>
    </div>
  );
}
