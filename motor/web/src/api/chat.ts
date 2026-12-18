// The editor's AI chat over HTTP: one turn is a POST answered with server-sent events (read with a plain stream
// reader: Safari has no async iteration of streams and EventSource cannot POST). The key and the model live on the
// server; the editor only sends the message and reads what the AI does.
import { ApiError } from './http';
import { MOCK } from './index';
import { sessionReady, signInNeeded } from './session';
import { versionHeader } from './tabVersion';

export interface ChatAction {
  tool: string;
  ok: boolean;
  summary: string;
  rev?: number | null;
  edit?: boolean;
  /** the plan the AI wrote for this edit */
  plan?: string;
  /** what the editing rules moved in it */
  fixed?: string[];
}

/** A picture attached to a message, as the server kept it (a project file). */
export interface ChatAttachmentRef {
  name: string;
  url: string;
}

/** A picture to send with a message: base64 data. */
export interface ChatUpload {
  name: string;
  mime: string;
  data: string;
}

export interface ChatTurn {
  at: string;
  user: string;
  attachments?: ChatAttachmentRef[];
  reply: string;
  actions: ChatAction[];
  usage?: { input: number; output: number; total: number };
  stopped?: string;
  error?: string;
}

export interface ChatInfo {
  available: boolean;
  limits?: { max_steps: number; max_message: number; turns_per_hour: number; history_turns: number };
  turns: ChatTurn[];
}

export interface ChatEvent {
  event: string;
  data: Record<string, unknown>;
}

/** What the editor tells the AI besides the message: the clips selected and the playhead. */
export interface ChatContext {
  selected?: string[];
  playhead?: number;
}

const enc = encodeURIComponent;

function headers(url: string, json: boolean): Record<string, string> {
  const h: Record<string, string> = { ...versionHeader(url) };
  if (json) h['Content-Type'] = 'application/json';
  let token: string | null = null;
  try {
    token = localStorage.getItem('reel.token');
  } catch {
    token = null;
  }
  if (token) h.Authorization = `Bearer ${token}`;
  return h;
}

async function failure(res: Response): Promise<ApiError> {
  const text = await res.text().catch(() => '');
  let body: unknown = text;
  try {
    body = JSON.parse(text);
  } catch {
    /* plain text */
  }
  if (res.status === 401) signInNeeded();
  const msg = body && typeof body === 'object' && 'error' in body ? String((body as { error: unknown }).error) : `the server answered ${res.status}`;
  return new ApiError(res.status, msg, body);
}

/**
 * Split the server-sent events received so far into whole events and the unfinished rest (an event can arrive in
 * pieces, cut anywhere). Comments (`: ping`) are skipped.
 */
export function parseSse(buffer: string): { events: ChatEvent[]; rest: string } {
  const events: ChatEvent[] = [];
  const blocks = buffer.split(/\r?\n\r?\n/);
  const rest = blocks.pop() ?? '';
  for (const block of blocks) {
    let event = 'message';
    const data: string[] = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('event:')) event = line.slice(6).trim();
      else if (line.startsWith('data:')) data.push(line.slice(5).replace(/^ /, ''));
    }
    if (!data.length) continue;
    try {
      events.push({ event, data: JSON.parse(data.join('\n')) as Record<string, unknown> });
    } catch {
      /* not JSON: ignored */
    }
  }
  return { events, rest };
}

export async function getChat(project: string, base = ''): Promise<ChatInfo> {
  if (MOCK) return { available: false, turns: [] };
  await sessionReady();
  const url = `${base}/api/projects/${enc(project)}/chat`;
  const res = await fetch(url, { headers: headers(url, false), credentials: 'same-origin' });
  if (!res.ok) throw await failure(res);
  const j = (await res.json()) as Partial<ChatInfo>;
  return { available: !!j.available, limits: j.limits, turns: Array.isArray(j.turns) ? j.turns : [] };
}

export async function clearChat(project: string, base = ''): Promise<void> {
  if (MOCK) return;
  await sessionReady();
  const url = `${base}/api/projects/${enc(project)}/chat`;
  const res = await fetch(url, { method: 'DELETE', headers: headers(url, false), credentials: 'same-origin' });
  if (!res.ok) throw await failure(res);
}

/** Send one message; `onEvent` gets each event as it arrives. Resolves when the turn ends (or the signal stops it). */
export async function streamChat(
  project: string,
  message: string,
  o: { signal: AbortSignal; context?: ChatContext; attachments?: ChatUpload[]; onEvent: (e: ChatEvent) => void; base?: string },
): Promise<void> {
  if (MOCK) throw new ApiError(503, 'The AI chat needs the server (not available in the mock editor).');
  await sessionReady();
  const url = `${o.base ?? ''}/api/projects/${enc(project)}/chat`;
  const res = await fetch(url, {
    method: 'POST',
    headers: headers(url, true),
    credentials: 'same-origin',
    body: JSON.stringify({ message, ...(o.context ?? {}), ...(o.attachments?.length ? { attachments: o.attachments } : {}) }),
    signal: o.signal,
  });
  if (!res.ok || !res.body) throw await failure(res);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const { events, rest } = parseSse(buf);
    buf = rest;
    for (const e of events) o.onEvent(e);
  }
  buf += dec.decode();
  for (const e of parseSse(`${buf}\n\n`).events) o.onEvent(e);
}
