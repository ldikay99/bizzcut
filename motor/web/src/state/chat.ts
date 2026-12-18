// The AI chat of the editor: the conversation of this user on the open project, the turn that is streaming, and
// what the panel needs (is it set up, is the user typing). The AI edits through the server, so its changes reach the
// timeline and the player like any other outside edit (sync.ts); here only the conversation lives.
import { create } from 'zustand';
import { ApiError } from '../api/http';
import { clearChat, getChat, streamChat, type ChatEvent, type ChatTurn, type ChatUpload } from '../api/chat';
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

/** A picture shown in a message: a server url (kept conversation) or a local preview (just sent). */
export interface ChatPicture {
  name: string;
  url: string;
}

/** A picture waiting in the input, ready to send (data is base64). */
export interface PendingPicture extends ChatUpload {
  /** local preview (object url) */
  url: string;
}

/** Pictures one message may carry (the server's limit). */
export const MAX_PICTURES = 4;
/** Longest side a picture is sent at (bigger ones are scaled down in the browser first). */
const MAX_SIDE = 1600;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** pictures the user attached */
  pictures?: ChatPicture[];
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
  /** pictures attached to the draft */
  pending: PendingPicture[];
  /** the chat's input has the focus */
  focused: boolean;
  loadError: string | null;
}

export const useChat = create<ChatState>(() => ({ project: null, available: null, messages: [], busy: false, draft: '', pending: [], focused: false, loadError: null }));

let seq = 0;
const nextId = (p: string) => `${p}${++seq}`;
let controller: AbortController | null = null;

/** Stored turns as panel messages. */
export function turnsToMessages(turns: ChatTurn[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const t of turns) {
    out.push({ id: nextId('u'), role: 'user', text: t.user, ...(t.attachments?.length ? { pictures: t.attachments.map((a) => ({ name: a.name, url: a.url })) } : {}), cards: [], status: 'done' });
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
    dropPending();
    useChat.setState({ project, available: null, messages: [], busy: false, draft: '', pending: [], loadError: null });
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

function dropPending() {
  for (const p of useChat.getState().pending) URL.revokeObjectURL(p.url);
}

/** A picture file as it is sent: scaled down to MAX_SIDE when bigger (JPEG, or PNG when it has transparency). */
export async function preparePicture(file: File): Promise<PendingPicture> {
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type)) throw new Error('only pictures (PNG, JPEG, WebP, GIF) can be attached');
  const name = file.name || 'image';
  const toBase64 = (b: Blob) =>
    new Promise<string>((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''));
      r.onerror = () => reject(r.error ?? new Error('could not read the picture'));
      r.readAsDataURL(b);
    });
  let blob: Blob = file;
  let mime = file.type;
  if (file.type !== 'image/gif') {
    try {
      const bmp = await createImageBitmap(file);
      const k = Math.min(1, MAX_SIDE / Math.max(bmp.width, bmp.height));
      if (k < 1 || file.size > 3 * 1024 * 1024) {
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(bmp.width * k));
        c.height = Math.max(1, Math.round(bmp.height * k));
        c.getContext('2d')?.drawImage(bmp, 0, 0, c.width, c.height);
        mime = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        blob = await new Promise<Blob>((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error('could not scale the picture'))), mime, 0.88));
      }
      bmp.close();
    } catch {
      /* sent as it is */
    }
  }
  if (blob.size > 8 * 1024 * 1024) throw new Error('the picture is too large (at most 8 MB)');
  return { name, mime, data: await toBase64(blob), url: URL.createObjectURL(blob) };
}

/** Attach pictures to the draft (at most MAX_PICTURES). */
export async function attachPictures(files: File[]): Promise<void> {
  const room = MAX_PICTURES - useChat.getState().pending.length;
  const list = files.filter((f) => f.type.startsWith('image/')).slice(0, Math.max(0, room));
  if (files.length && !list.length) {
    toast(room <= 0 ? `At most ${MAX_PICTURES} pictures per message` : 'Only pictures can be attached', 'info');
    return;
  }
  for (const f of list) {
    try {
      const p = await preparePicture(f);
      useChat.setState((s) => ({ pending: [...s.pending, p].slice(0, MAX_PICTURES) }));
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }
}

/** Take one picture off the draft. */
export function removePicture(i: number): void {
  const p = useChat.getState().pending[i];
  if (p) URL.revokeObjectURL(p.url);
  useChat.setState((s) => ({ pending: s.pending.filter((_, k) => k !== i) }));
}

/** Send the draft (or `text`) to the AI, with the pictures attached to the draft. */
export async function sendChat(text?: string): Promise<void> {
  const s = useChat.getState();
  const project = s.project ?? useEditor.getState().projectId;
  const pictures = text === undefined ? s.pending : [];
  const message = (text ?? s.draft).trim();
  if (!project || (!message && !pictures.length) || s.busy) return;
  controller = new AbortController();
  const ctl = controller;
  const sel = useEditor.getState().selection.filter((x) => !x.includes(':'));
  useChat.setState((st) => ({
    busy: true,
    draft: text === undefined ? '' : st.draft,
    pending: text === undefined ? [] : st.pending,
    messages: [
      ...st.messages,
      { id: nextId('u'), role: 'user', text: message, ...(pictures.length ? { pictures: pictures.map((p) => ({ name: p.name, url: p.url })) } : {}), cards: [], status: 'done' },
      { id: nextId('a'), role: 'assistant', text: '', cards: [], status: 'streaming' },
    ],
  }));
  try {
    await streamChat(project, message, {
      signal: ctl.signal,
      context: { selected: sel, playhead: Math.round(playback.time * 100) / 100 },
      ...(pictures.length ? { attachments: pictures.map(({ name, mime, data }) => ({ name, mime, data })) } : {}),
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
