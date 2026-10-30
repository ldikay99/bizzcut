// Every MCP tool and resource of a session runs as the session's actor (services/principal.ts): the service layer
// checks that actor itself, so a tool that forgets its own scope check still cannot reach another tenant's project,
// job, upload or trash entry. Arguments come in with the client's path names turned back into server paths, results
// go out with every server path named by its root (util/vpath.ts): a model never sees where the server keeps a file.
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { runAs } from '../services/principal.js';
import type { Actor } from '../services/scope.js';
import type { Studio } from '../services/studio.js';

type Cb = (...a: unknown[]) => unknown;

/** Call before registering tools and resources (it wraps `registerTool` / `registerResource`). */
export function runToolsAs(server: McpServer, studio: Studio, actor: Actor): void {
  const paths = studio.paths;
  const wrap =
    (cb: Cb, mapArgs: boolean): Cb =>
    (...a: unknown[]) =>
      runAs(actor, async () => {
        const args = mapArgs && a.length > 1 ? [paths.serverDeep(a[0]), ...a.slice(1)] : a;
        return paths.clientDeep(await cb(...args));
      });
  const tool = server.registerTool.bind(server) as (name: string, config: unknown, cb: Cb) => unknown;
  (server as unknown as { registerTool: typeof tool }).registerTool = (name, config, cb) => tool(name, config, wrap(cb, true));
  const resource = server.registerResource.bind(server) as (name: string, tpl: unknown, meta: unknown, cb: Cb) => unknown;
  (server as unknown as { registerResource: typeof resource }).registerResource = (name, tpl, meta, cb) => resource(name, tpl, meta, wrap(cb, false));
}
