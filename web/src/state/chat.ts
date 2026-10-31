// The AI chat of the editor: the conversation of this user on the open project, the turn that is streaming, and
// what the panel needs (is it set up, is the user typing). The AI edits through the server, so its changes reach the
// timeline and the player like any other outside edit (sync.ts); here only the conversation lives.
import { create } from 'zustand';
import { ApiError } from '../api/http';
import { clearChat, getChat, streamChat, type ChatEvent, type ChatTurn } from '../api/chat';
import { serverRev, serverStep } from './sync';
import { toast, useEditor } from './store';
import { playback } from './playback';

export interface ChatCard {
  id: string;
  tool: string;
  status: 'running' | 'ok' | 'error';
  summary: string;
  /** an edit (it can be undone) and the plan revision it made */
  edit: boolean;
  rev: number | null;
  undone?: boolean;
  /** the plan the AI wrote for this edit */
  plan?: string;
  /** what the editing rules moved in it */
  fixed?: string[];
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  cards: ChatCard[];
  status: 'streaming' | 'done' | 'error' | 'stopped';
  /** why it ended early: max_steps, max_tokens, aborted, safety */
  stopped?: string;
  error?: string;
  tokens?: number;
}

interface ChatState {
  project: string | null;
  /** null: not known yet */
  available: boolean | null;
  messages: ChatMessage[];
  busy: boolean;
  draft: string;
  /** the chat's input has the focus */
  focused: boolean;
  loadError: string | null;
}

export const useChat = create<ChatState>(() => ({ project: null, available: null, messages: [], busy: false, draft: '', focused: false, loadError: null }));

let seq = 0;
const nextId = (p: string) => `${p}${++seq}`;
let controller: AbortController | null = null;

/** Stored turns as panel messages. */
export function turnsToMessages(turns: ChatTurn[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const t of turns) {
    out.push({ id: nextId('u'), role: 'user', text: t.user, cards: [], status: 'done' });
    out.push({
      id: nextId('a'),
      role: 'assistant',
      text: t.reply,
      cards: t.actions.map((a) => ({
        id: nextId('k'),
        tool: a.tool,
        status: a.ok ? 'ok' : 'error',
        summary: a.summary,
        edit: !!a.edit,
        rev: a.rev ?? null,
        ...(a.plan ? { plan: a.plan } : {}),
        ...(a.fixed?.length ? { fixed: a.fixed } : {}),
      })),
      status: t.error ? 'error' : t.stopped && t.stopped !== 'error' ? 'stopped' : 'done',
      ...(t.stopped && t.stopped !== 'error' ? { stopped: t.stopped } : {}),
      ...(t.error ? { error: t.error } : {}),
      ...(t.usage ? { tokens: t.usage.total } : {}),
    });
  }
  return out;
}

/** One event of the stream applied to the assistant message being written. */
export function applyChatEvent(m: ChatMessage, e: ChatEvent): ChatMessage {
  const d = e.data;
  switch (e.event) {
    case 'text':
      return { ...m, text: m.text + String(d.delta ?? '') };
    case 'tool':
      return { ...m, cards: [...m.cards, { id: String(d.id), tool: String(d.name), status: 'running', summary: '', edit: !!d.edit, rev: null }] };
    case 'tool_result':
      return {
        ...m,
        cards: m.cards.map((c) =>
          c.id === String(d.id)
            ? {
                ...c,
                status: d.ok ? 'ok' : 'error',
                summary: String(d.summary ?? ''),
                edit: !!d.edit,
                rev: typeof d.rev === 'number' ? d.rev : null,
                ...(typeof d.plan === 'string' && d.plan ? { plan: d.plan } : {}),
                ...(Array.isArray(d.fixed) && d.fixed.length ? { fixed: d.fixed.map(String) } : {}),
              }
            : c,
        ),
      };
    case 'done': {
      const stopped = typeof d.stopped === 'string' ? d.stopped : undefined;
      const usage = d.usage as { total?: number } | undefined;
      return {
        ...m,
        // the server's final reply is the one that counts: it holds back a claim of a change that was never saved
        // and writes one itself when the model wrote none
        text: String(d.reply ?? '').trim() || m.text,
        status: stopped ? 'stopped' : 'done',
        ...(stopped ? { stopped } : {}),
        ...(typeof usage?.total === 'number' ? { tokens: usage.total } : {}),
        cards: m.cards.map((c) => (c.status === 'running' ? { ...c, status: 'error', summary: c.summary || 'not finished' } : c)),
      };
    }
    case 'error':
      return {
        ...m,
        status: 'error',
        error: String(d.error ?? 'the AI chat failed'),
        cards: m.cards.map((c) => (c.status === 'running' ? { ...c, status: 'error', summary: c.summary || 'not finished' } : c)),
      };
    default:
      return m;
  }
}

/**
 * Should a new selection on the timeline bring the inspector forward? Yes, unless the user is writing in the chat
 * (its input has the focus, or a message is half written there).
 */
export function inspectorOnSelect(o: { tab: 'inspector' | 'chat'; focused: boolean; draft: string }): boolean {
  return o.tab === 'chat' && !o.focused && !o.draft.trim();
}

/** Load the conversation of a project (once per project; again after a reconnect). */
export async function loadChat(project: string, force = false): Promise<void> {
  const s = useChat.getState();
  if (!force && s.project === project && s.available !== null) return;
  if (s.project !== project) {
    controller?.abort();
    useChat.setState({ project, available: null, messages: [], busy: false, draft: '', loadError: null });
  }
  try {
    const info = await getChat(project);
    if (useChat.getState().project !== project) return;
    useChat.setState({ available: info.available, messages: useChat.getState().busy ? useChat.getState().messages : turnsToMessages(info.turns), loadError: null });
  } catch (err) {
    if (useChat.getState().project === project) useChat.setState({ loadError: (err as Error).message });
  }
}

function patchLast(fn: (m: ChatMessage) => ChatMessage) {
  useChat.setState((s) => {
    const msgs = s.messages.slice();
    const i = msgs.length - 1;
    if (i < 0 || msgs[i]!.role !== 'assistant') return s;
    msgs[i] = fn(msgs[i]!);
    return { messages: msgs };
  });
}

/** Send the draft (or `text`) to the AI. */
export async function sendChat(text?: string): Promise<void> {
  const s = useChat.getState();
  const project = s.project ?? useEditor.getState().projectId;
  const message = (text ?? s.draft).trim();
  if (!project || !message || s.busy) return;
  controller = new AbortController();
  const ctl = controller;
  const sel = useEditor.getState().selection.filter((x) => !x.includes(':'));
  useChat.setState((st) => ({
    busy: true,
    draft: text === undefined ? '' : st.draft,
    messages: [
      ...st.messages,
      { id: nextId('u'), role: 'user', text: message, cards: [], status: 'done' },
      { id: nextId('a'), role: 'assistant', text: '', cards: [], status: 'streaming' },
    ],
  }));
  try {
    await streamChat(project, message, {
      signal: ctl.signal,
      context: { selected: sel, playhead: Math.round(playback.time * 100) / 100 },
      onEvent: (e) => patchLast((m) => applyChatEvent(m, e)),
    });
    patchLast((m) => (m.status === 'streaming' ? { ...m, status: ctl.signal.aborted ? 'stopped' : 'done', ...(ctl.signal.aborted ? { stopped: 'aborted' } : {}) } : m));
  } catch (err) {
    if (ctl.signal.aborted) patchLast((m) => ({ ...applyChatEvent(m, { event: 'done', data: { stopped: 'aborted' } }) }));
    else {
      const e = err as ApiError;
      if (e instanceof ApiError && e.status === 503) useChat.setState({ available: false });
      patchLast((m) => applyChatEvent(m, { event: 'error', data: { error: e?.message ?? String(err) } }));
    }
  } finally {
    if (controller === ctl) controller = null;
    useChat.setState({ busy: false });
  }
}

/** Stop the turn that is running (the server stops after the tool call in progress). */
export function stopChat(): void {
  controller?.abort();
}

/** Forget the conversation (the edits stay). */
export async function clearChatHistory(): Promise<void> {
  const project = useChat.getState().project;
  if (!project || useChat.getState().busy) return;
  try {
    await clearChat(project);
    useChat.setState({ messages: [] });
  } catch (err) {
    toast(`Could not clear the chat: ${(err as Error).message}`, 'error');
  }
}

/**
 * Undo one change the AI made. It is the project's last saved change: the saved history steps back (the same as
 * Undo past the session). A change with other edits after it is restored from the History tab instead.
 */
export async function undoCard(messageId: string, card: ChatCard): Promise<void> {
  if (!card.edit || card.rev === null || card.undone) return;
  const at = serverRev();
  if (at !== card.rev) {
    toast(
      typeof at === 'number' && at < card.rev ? 'This change is already undone' : 'Other changes came after this one: restore an earlier revision from the History tab',
      'info',
      5000,
    );
    return;
  }
  if (await serverStep('undo')) {
    useChat.setState((s) => ({ messages: s.messages.map((m) => (m.id === messageId ? { ...m, cards: m.cards.map((c) => (c.id === card.id ? { ...c, undone: true } : c)) } : m)) }));
  }
}
