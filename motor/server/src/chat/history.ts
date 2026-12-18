// The chat's conversation per project and user, kept small: the last N turns (REEL_AI_HISTORY_TURNS, default 6),
// each the user's message, the answer and one line per tool call. Stored in the server's state folder, owner-only
// (folders 0700, files 0600), one file per user and project, named by hashes (no tenant, user or project id in a path):
// <state>/chat/<hash of tenant + user>/<hash of project>.json. Never inside the project folder: the conversation is
// not part of the edit, versions or exports.
import { createHash, randomBytes } from 'node:crypto';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Actor } from '../services/scope.js';
import type { ChatMessage, Usage } from './provider.js';

/** One tool call of a turn as the panel shows it (and as the model reads it back on later turns). */
export interface ChatAction {
  tool: string;
  ok: boolean;
  /** one line: what changed, or the error */
  summary: string;
  /** the plan revision an edit made (undo in the panel) */
  rev?: number | null;
  edit?: boolean;
  /** ids of the clips the call added, changed or removed (for the model's later turns: "remove that zoom") */
  clips?: string[];
  /** the plan the model wrote for this edit (the panel shows it folded; later turns read it) */
  plan?: string;
  /** what the editing rules moved in this edit */
  fixed?: string[];
}

/** A picture the user attached to a message (a project file now). */
export interface ChatAttachment {
  name: string;
  path: string;
  url: string;
}

export interface ChatTurn {
  at: string;
  user: string;
  /** pictures attached to the message */
  attachments?: ChatAttachment[];
  reply: string;
  actions: ChatAction[];
  usage?: Usage;
  /** the turn ended early: max_steps, max_tokens, aborted, error */
  stopped?: string;
  error?: string;
}

const MAX_REPLY = 4000;

const hash = (s: string) => createHash('sha256').update(s).digest('hex').slice(0, 32);

export class ChatHistory {
  constructor(private readonly dir: string) {}

  private userDir(actor: Actor): string {
    return path.join(this.dir, hash(`${actor.owner}\u0000${actor.key ?? actor.kind}`));
  }

  file(actor: Actor, project: string): string {
    return path.join(this.userDir(actor), `${hash(project)}.json`);
  }

  async read(actor: Actor, project: string): Promise<ChatTurn[]> {
    try {
      const j = JSON.parse(await fs.readFile(this.file(actor, project), 'utf8')) as { project?: string; turns?: ChatTurn[] };
      // a hash collision never shows another project's conversation
      return j.project === project && Array.isArray(j.turns) ? j.turns : [];
    } catch {
      return [];
    }
  }

  async append(actor: Actor, project: string, turn: ChatTurn, keep: number): Promise<ChatTurn[]> {
    const turns = [...(await this.read(actor, project)), { ...turn, reply: turn.reply.slice(0, MAX_REPLY) }].slice(-Math.max(1, keep));
    await this.write(actor, project, turns);
    return turns;
  }

  async clear(actor: Actor, project: string): Promise<void> {
    await fs.rm(this.file(actor, project), { force: true });
  }

  private async write(actor: Actor, project: string, turns: ChatTurn[]): Promise<void> {
    await fs.mkdir(this.dir, { recursive: true, mode: 0o700 });
    await fs.chmod(this.dir, 0o700).catch(() => undefined);
    const dir = this.userDir(actor);
    await fs.mkdir(dir, { recursive: true, mode: 0o700 });
    await fs.chmod(dir, 0o700).catch(() => undefined);
    const file = this.file(actor, project);
    const tmp = `${file}.${randomBytes(4).toString('hex')}.tmp`;
    await fs.writeFile(tmp, JSON.stringify({ project, turns }), { mode: 0o600 });
    try {
      await fs.rename(tmp, file);
    } catch (err) {
      await fs.rm(tmp, { force: true });
      throw err;
    }
  }
}

/** Earlier turns as the model reads them: the message, then the answer with one line per tool call it made. */
export function historyMessages(turns: ChatTurn[], last: number): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const t of last > 0 ? turns.slice(-last) : []) {
    const files = t.attachments?.length ? `\n[Attached: ${t.attachments.map((a) => a.path).join(', ')}]` : '';
    out.push({ role: 'user', text: `${t.user}${files}` });
    const done = t.actions
      .map((a) => `- ${a.tool}: ${a.ok ? '' : 'failed: '}${a.summary}${a.clips?.length ? ` [clips ${a.clips.join(', ')}]` : ''}${a.plan ? `\n  plan: ${a.plan.replace(/\s*\n\s*/g, ' / ').slice(0, 600)}` : ''}`)
      .join('\n');
    const text = [t.reply, done ? `[tool calls of this turn]\n${done}` : '', t.stopped ? `[stopped: ${t.stopped}]` : ''].filter(Boolean).join('\n');
    out.push({ role: 'assistant', text: text || '(no answer)' });
  }
  return out;
}
