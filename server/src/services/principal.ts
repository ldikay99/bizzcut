// The caller of the current request, tool call or job, carried through the whole service layer.
//
// Every entry point runs its work as an Actor (services/scope.ts): the HTTP layer wraps each route handler
// (http/auth.ts), MCP wraps each tool (mcp/actorScope.ts), a job runs as whoever queued it (services/jobs.ts). The
// service layer then checks the actor itself - `ProjectStore.resolve` refuses a project out of scope, job, trash and
// upload lookups filter by it - so a route or a tool that forgets a check still cannot reach another tenant.
// No actor at all means the server's own background work (watcher, sweeps, start-up): it is never a request.
import { AsyncLocalStorage } from 'node:async_hooks';
import type { Actor } from './scope.js';

const store = new AsyncLocalStorage<Actor | null>();

/** Run `fn` as `actor` (null: the server's own work, no caller). */
export function runAs<T>(actor: Actor | null, fn: () => T): T {
  return store.run(actor, fn);
}

/** The actor of the current request / tool call / job, or null for the server's own background work. */
export function currentActor(): Actor | null {
  return store.getStore() ?? null;
}
