import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowUp, Check, ChevronRight, ImagePlus, Loader2, MessageSquarePlus, Sparkles, Square, Undo2, X } from 'lucide-react';
import { attachPictures, clearChatHistory, loadChat, MAX_PICTURES, removePicture, sendChat, stopChat, undoCard, useChat, type ChatCard, type ChatMessage, type ChatPicture } from '../../state/chat';
import { useEditor } from '../../state/store';
import { onReconnect } from '../../state/connection';
import { playback } from '../../state/playback';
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
  analyze_video: 'Looked at the video',
  grab_frame: 'Looked at frames',
  research: 'Researched on the web',
  find_images: 'Searched open images',
  add_web_image: 'Added an open image',
  import_link: 'Imported a link',
};

const STOPPED: Record<string, string> = {
  max_steps: 'Stopped: the AI reached its step limit for one message. Ask it to continue.',
  max_tokens: 'Stopped: this message used its token budget. Ask for a smaller change.',
  aborted: 'Stopped.',
  safety: 'The AI did not answer this message.',
};

const URL_RE = /(https?:\/\/[^\s<>"'`]+[^\s<>"'`.,;:!?)\]}])/g;

/** Text with its links clickable (they open in a new tab). */
export function Linked({ text }: { text: string }) {
  const parts = text.split(URL_RE);
  return (
    <>
      {parts.map((p, i) =>
        i % 2 === 1 ? (
          <a key={i} className="chat-link" href={p} target="_blank" rel="noopener noreferrer">
            {p}
          </a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

/** **bold** and *emphasis* in the AI's text, links clickable; everything else as written (line breaks kept). */
function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') && p.endsWith('**') && p.length > 4 ? (
          <strong key={i}>{p.slice(2, -2)}</strong>
        ) : p.length > 2 && p.startsWith('*') && p.endsWith('*') && !p.includes('://') ? (
          <em key={i}>{p.slice(1, -1)}</em>
        ) : (
          <Linked key={i} text={p} />
        ),
      )}
    </>
  );
}

function Pictures({ list, onRemove }: { list: ChatPicture[]; onRemove?: (i: number) => void }) {
  if (!list.length) return null;
  return (
    <div className="chat-pictures">
      {list.map((p, i) => (
        <span key={`${p.url}-${i}`} className="chat-picture" title={p.name}>
          <img src={p.url} alt={p.name} draggable={false} />
          {onRemove && (
            <button type="button" className="chat-picture-x" title="Remove this picture" aria-label={`Remove ${p.name}`} onClick={() => onRemove(i)}>
              <X size={11} />
            </button>
          )}
        </span>
      ))}
    </div>
  );
}

const VERB: Record<string, string> = { added: 'Added', removed: 'Removed', updated: 'Changed', moved: 'Moved', swapped: 'Swapped', preset: 'Styled', applied: 'Applied' };

export interface ChangeLine {
  verb: string;
  fx: string;
  times: number[];
  count: number;
}

/** An edit card's summary ("added zoom-in 2.57-2.97 s; removed lean-in; ...") as grouped lines a person reads:
 *  one line per action and effect, with the start times. Null when the summary is not in that form. */
export function changeLines(summary: string): ChangeLine[] | null {
  const out: ChangeLine[] = [];
  for (const part of summary.split(';').map((x) => x.trim()).filter(Boolean)) {
    const m = /^([a-z]+)\s+([a-z0-9-]+)(?:\s+([\d.]+)-([\d.]+)\s*s)?$/i.exec(part);
    if (!m) return null;
    const verb = m[1]!.toLowerCase();
    const fx = m[2]!;
    let line = out.find((l) => l.verb === verb && l.fx === fx);
    if (!line) out.push((line = { verb, fx, times: [], count: 0 }));
    line.count++;
    if (m[3] !== undefined) line.times.push(Number(m[3]));
  }
  return out.length ? out : null;
}

const fmtT = (t: number) => `${t < 10 ? t.toFixed(1) : Math.round(t * 10) / 10} s`;

function ChangeCard({ card, onUndo }: { card: ChatCard; onUndo?: () => void }) {
  const catalog = useEditor((s) => s.catalog);
  const lines = changeLines(card.summary);
  return (
    <div className={`chat-change ${card.undone ? 'undone' : ''}`}>
      <div className="chat-change-head">
        <Sparkles size={13} />
        <span>{card.undone ? 'Changes undone' : 'Changes in the edit'}</span>
        {card.status === 'ok' && !card.undone && onUndo && (
          <button className="btn btn-ghost chat-undo" title="Undo these changes" onClick={onUndo}>
            <Undo2 size={13} /> Undo
          </button>
        )}
      </div>
      {card.plan && <ChangePlan plan={card.plan} fixed={card.fixed} />}
      {lines ? (
        <ul className="chat-change-list">
          {lines.map((l) => (
            <li key={`${l.verb}-${l.fx}`}>
              <span className="chat-change-what">
                {VERB[l.verb] ?? l.verb} <b>{catalog.get(l.fx)?.label ?? l.fx}</b>
                {l.count > 1 && !l.times.length ? ` x${l.count}` : ''}
              </span>
              {l.times.length > 0 && (
                <span className="chat-change-times">
                  {l.times.map((t, i) => (
                    <button key={i} className="chat-time" title="Go to this moment" onClick={() => playback.seek(t)}>
                      {fmtT(t)}
                    </button>
                  ))}
                </span>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="chat-change-raw">{card.summary}</div>
      )}
    </div>
  );
}

/** The plan the AI wrote for an edit (and what the editing rules moved), folded. */
function ChangePlan({ plan, fixed }: { plan: string; fixed?: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="chat-plan">
      <button className="chat-steps-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <ChevronRight size={12} className={open ? 'open' : ''} />
        <span>Plan</span>
      </button>
      {open && (
        <div className="chat-plan-text">
          {plan}
          {fixed?.length ? <div className="chat-plan-fixed">{fixed.map((f, i) => <div key={i}>Adjusted: {f}</div>)}</div> : null}
        </div>
      )}
    </div>
  );
}

/** The model's reading steps (and failed calls) in one quiet line that opens into the list. */
function Steps({ cards, live }: { cards: ChatCard[]; live: boolean }) {
  const [open, setOpen] = useState(false);
  if (!cards.length) return null;
  const running = cards.find((c) => c.status === 'running');
  const failed = cards.filter((c) => c.status === 'error').length;
  const label = live && running ? `${TOOL_LABEL[running.tool] ?? running.tool}...` : `${cards.length} step${cards.length > 1 ? 's' : ''}`;
  return (
    <div className="chat-steps">
      <button className="chat-steps-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        {live && running ? <Loader2 size={12} className="spin" /> : <ChevronRight size={12} className={open ? 'open' : ''} />}
        <span>{label}</span>
        {failed > 0 && <span className="chat-steps-failed">{failed} retried</span>}
      </button>
      {open && (
        <ul className="chat-steps-list">
          {cards.map((c) => (
            <li key={c.id} className={c.status}>
              {c.status === 'error' ? <AlertTriangle size={11} /> : c.status === 'running' ? <Loader2 size={11} className="spin" /> : <Check size={11} />}
              <span>
                {TOOL_LABEL[c.tool] ?? c.tool}
                {c.summary && c.status === 'error' ? ` - ${c.summary}` : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ChatMessageView({ m, onUndo }: { m: ChatMessage; onUndo?: (card: ChatCard) => void }) {
  if (m.role === 'user')
    return (
      <div className="chat-msg user">
        <Pictures list={m.pictures ?? []} />
        {m.text && <Linked text={m.text} />}
      </div>
    );
  const live = m.status === 'streaming';
  const thinking = live && !m.text && !m.cards.some((c) => c.status === 'running');
  const steps = m.cards.filter((c) => !(c.edit && c.status === 'ok'));
  const edits = m.cards.filter((c) => c.edit && c.status === 'ok');
  return (
    <div className={`chat-msg assistant ${m.status}`}>
      <Steps cards={steps} live={live} />
      {m.text && (
        <div className="chat-text">
          <RichText text={m.text} />
        </div>
      )}
      {thinking && (
        <div className="chat-thinking">
          <Loader2 size={12} className="spin" /> Thinking...
        </div>
      )}
      {edits.map((c) => (
        <ChangeCard key={c.id} card={c} onUndo={onUndo ? () => onUndo(c) : undefined} />
      ))}
      {m.status === 'stopped' && m.stopped && <div className="chat-note">{STOPPED[m.stopped] ?? 'Stopped.'}</div>}
      {m.status === 'error' && <div className="chat-error">{m.error ?? 'The AI chat failed.'}</div>}
    </div>
  );
}

const EXAMPLES = ['agrega un título que diga Hola al inicio', 'add captions to the whole video', 'pon una transición en cada corte'];

/** The AI chat: tell the AI what to change, in any language; its edits appear in the timeline as it makes them. */
/** `title`: the panel's name shown in its head (its own column); without it the head says what the chat does (the
 *  compact layout's tab already names it). */
export function ChatPanel({ title }: { title?: string }) {
  const project = useEditor((s) => s.projectId);
  const { available, messages, busy, draft, pending, loadError } = useChat();
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const stick = useRef(true);
  const [dropping, setDropping] = useState(false);
  const canSend = available === true && (!!draft.trim() || pending.length > 0);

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

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files');
  return (
    <div
      className={`chat-panel ${dropping ? 'dropping' : ''}`}
      onDragOver={(e) => {
        if (!hasFiles(e) || available !== true) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        if (!dropping) setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
        setDropping(false);
      }}
      onDrop={(e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        if (available === true) void attachPictures(Array.from(e.dataTransfer.files));
      }}
    >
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
      {pending.length > 0 && (
        <div className="chat-pending">
          <Pictures list={pending} onRemove={removePicture} />
        </div>
      )}
      <form
        className="chat-input"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) send();
        }}
      >
        <input
          ref={picker}
          type="file"
          accept="image/png,image/jpeg,image/webp,image/gif"
          multiple
          hidden
          onChange={(e) => {
            const files = Array.from(e.currentTarget.files ?? []);
            e.currentTarget.value = '';
            void attachPictures(files);
          }}
        />
        <button
          type="button"
          className="btn btn-ghost chat-attach"
          title={`Attach pictures (or paste / drop them), up to ${MAX_PICTURES}`}
          aria-label="Attach pictures"
          disabled={available !== true || pending.length >= MAX_PICTURES}
          onClick={() => picker.current?.click()}
        >
          <ImagePlus size={15} />
        </button>
        <textarea
          ref={input}
          className="input"
          rows={1}
          spellCheck
          placeholder="Describe the change..."
          value={draft}
          maxLength={4000}
          onChange={(e) => useChat.setState({ draft: e.target.value })}
          onPaste={(e) => {
            const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
            if (!files.length) return;
            e.preventDefault();
            void attachPictures(files);
          }}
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
          <button type="submit" className="btn btn-primary chat-send" title="Send (Enter)" aria-label="Send" disabled={!canSend}>
            <ArrowUp size={15} />
          </button>
        )}
      </form>
    </div>
  );
}
