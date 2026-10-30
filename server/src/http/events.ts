// The events socket (/api/events): each connection gets only the events of projects its caller may reach
// (http/auth.ts), and the documents of a change (plan, edl, words) only for the projects it has open.
//
//   client -> {type: "subscribe", projects: ["<id>", ...]}   the projects open in this tab (also ?projects=a,b)
//   client -> {type: "ping"}                                  -> {type: "pong"}
//
// Every other project in scope still announces its changes (the home page refreshes its cards), without the
// documents: `rev` and `revs` say what changed and the tab reloads what it needs.
import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { WebSocket } from 'ws';
import type { ServerEvent } from '../services/events.js';
import { jobVisible } from '../services/jobs.js';
import { runAs } from '../services/principal.js';
import { inScope, type Actor } from '../services/scope.js';
import type { Studio } from '../services/studio.js';
import { VERSION } from '../services/studio.js';
import { isProjectId } from '../util/ids.js';

/** The project an event is about (null: none). */
export function eventProject(e: ServerEvent): string | null {
  if (e.type === 'job') return e.job.project ?? null;
  if (e.type === 'soundtrack') return (e as { project?: string }).project ?? null;
  return (e as { id?: string }).id ?? null;
}

/** May `actor` see this event at all? (null actor: the server itself.) */
export function eventVisible(e: ServerEvent, actor: Actor | null): boolean {
  if (!actor) return true;
  if (e.type === 'job') return jobVisible(e.job, actor);
  const p = eventProject(e);
  return !!p && inScope(actor, p);
}

/** The event as a connection that does not have its project open gets it: no plan, edl or words. */
export function slimEvent(e: ServerEvent): ServerEvent {
  if (e.type !== 'project') return e;
  const { plan: _p, edl: _e, words: _w, ...rest } = e;
  return { ...rest, plan: null } as ServerEvent;
}

function parseIds(v: unknown): Set<string> {
  const list = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  return new Set(list.filter((x): x is string => typeof x === 'string').map((x) => x.trim().normalize('NFC')).filter((x) => isProjectId(x)).slice(0, 64));
}

export function registerEvents(app: FastifyInstance, studio: Studio): void {
  app.get('/api/events', { websocket: true, config: { openapi: { hidden: true } } }, (socket: WebSocket, req: FastifyRequest) => {
    const actor = req.actor;
    let open = parseIds((req.query as Record<string, unknown> | undefined)?.projects);
    const send = (msg: unknown) => {
      if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(studio.paths.clientDeep(msg)));
    };
    send({ type: 'hello', version: VERSION, jobs: runAs(actor, () => studio.jobs.list({ active: true })) });
    const off = studio.bus.on((e) => {
      if (!eventVisible(e, actor)) return;
      const p = eventProject(e);
      send(p && open.has(p) ? e : slimEvent(e));
    });
    const ping = setInterval(() => socket.readyState === socket.OPEN && socket.ping(), 25_000);
    socket.on('message', (raw: Buffer) => {
      try {
        const m = JSON.parse(raw.toString()) as { type?: string; projects?: unknown };
        if (m.type === 'ping') send({ type: 'pong', at: Date.now() });
        // only projects this caller may reach: another tenant's id subscribes to nothing
        if (m.type === 'subscribe') {
          open = new Set([...parseIds(m.projects)].filter((id) => !actor || inScope(actor, id)));
          send({ type: 'subscribed', projects: [...open] });
        }
      } catch {
        /* ignore non-JSON */
      }
    });
    socket.on('close', () => {
      off();
      clearInterval(ping);
    });
  });
}
