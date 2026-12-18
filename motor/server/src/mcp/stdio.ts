import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import type { JSONRPCMessage } from '@modelcontextprotocol/sdk/types.js';
import { loadConfig } from '../config.js';
import { Studio } from '../services/studio.js';
import { createMcpServer } from './server.js';
import { mcpActorFor } from '../services/scope.js';

const log = (msg: string) => process.stderr.write(`[reel mcp] ${msg}\n`);

/**
 * `reel mcp`: MCP over stdio. When the server is running, stdio is bridged to its /mcp endpoint, so tools share
 * its job queue and edits reach open editors instantly. Without a server the service layer runs in this process
 * (file edits still reach editors that start later, and the server's file watcher when it starts).
 */
export async function runStdio(opts: { url: string; token?: string; standalone?: boolean; project?: string }): Promise<void> {
  if (!opts.standalone && (await reachable(opts.url, opts.token))) {
    log(`bridging to ${opts.url}/mcp`);
    return bridge(opts.url, opts.token, opts.project);
  }
  log(opts.standalone ? 'serving tools in this process' : 'no server running; serving tools in this process');
  const studio = new Studio(loadConfig());
  await studio.projects.scan();
  // the same scope as over HTTP: REEL_MCP_PROJECTS, narrowed by --project
  const server = createMcpServer(studio, mcpActorFor(studio.cfg, { header: opts.project ?? null }));
  const transport = new StdioServerTransport();
  transport.onclose = () => {
    void studio.close();
  };
  await server.connect(transport);
}

async function reachable(url: string, token?: string): Promise<boolean> {
  try {
    const r = await fetch(`${url}/api/health`, { headers: token ? { authorization: `Bearer ${token}` } : {}, signal: AbortSignal.timeout(1500) });
    return r.ok;
  } catch {
    return false;
  }
}

async function bridge(url: string, token?: string, project?: string): Promise<void> {
  const stdio = new StdioServerTransport();
  const headers: Record<string, string> = { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(project ? { 'x-reel-project': project } : {}) };
  const http = new StreamableHTTPClientTransport(new URL(`${url}/mcp`), {
    requestInit: Object.keys(headers).length ? { headers } : undefined,
  });
  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    await http.close().catch(() => undefined);
    await stdio.close().catch(() => undefined);
    process.exit(0);
  };
  stdio.onmessage = (m: JSONRPCMessage) => {
    http.send(m).catch((err: Error) => {
      log(`server error: ${err.message}`);
      const id = (m as { id?: string | number }).id;
      if (id !== undefined) void stdio.send({ jsonrpc: '2.0', id, error: { code: -32603, message: `reel server: ${err.message}` } });
    });
  };
  http.onmessage = (m: JSONRPCMessage) => {
    // after initialize, later requests must carry the negotiated protocol version header
    const v = (m as { result?: { protocolVersion?: unknown } }).result?.protocolVersion;
    if (typeof v === 'string') http.setProtocolVersion(v);
    void stdio.send(m);
  };
  http.onerror = (err) => log(`server stream: ${err.message}`);
  stdio.onclose = () => void shutdown();
  http.onclose = () => void shutdown();
  await http.start();
  await stdio.start();
}
