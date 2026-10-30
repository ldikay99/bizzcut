import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { loadConfig, type Config } from './config.js';
import { buildApp } from './http/app.js';
import { Studio } from './services/studio.js';
import { ProjectWatcher } from './services/watcher.js';

export interface RunningServer {
  studio: Studio;
  url: string;
  close: () => Promise<void>;
}

/** Start the HTTP server (REST, media, WebSocket, MCP over HTTP, the built editor). */
export async function startServer(overrides: Partial<Config> = {}, opts: { logger?: boolean; quiet?: boolean } = {}): Promise<RunningServer> {
  const cfg = loadConfig(overrides);
  // the engine (every python process) and the server agree on where downloaded catalogue fonts live
  process.env.REEL_FONT_CACHE ??= path.join(cfg.stateDir, 'fonts');
  const studio = new Studio(cfg);
  await studio.projects.scan();
  void studio.catalog.get().catch(() => undefined);
  const watcher = cfg.watch ? new ProjectWatcher(studio) : null;
  watcher?.start();
  studio.uploads.start();
  // effect loops for the editor: generated in the background, only while no user job runs (REEL_FX_THUMBS=0: off)
  if (process.env.REEL_FX_THUMBS !== '0') studio.fxThumbs.start();
  const { app, close } = await buildApp(studio, { logger: opts.logger });
  await app.listen({ host: cfg.host, port: cfg.port });
  const addr = app.server.address();
  const port = typeof addr === 'object' && addr ? addr.port : cfg.port;
  studio.cfg.port = port;
  const url = `http://${cfg.host.includes(':') ? `[${cfg.host}]` : cfg.host}:${port}`;
  if (!opts.quiet) {
    const n = studio.projects.knownRefs().length;
    process.stderr.write(
      `Reel Studio server ${url}\n  projects: ${n} in ${cfg.mediaRoots.join('; ')}\n  engine:   ${cfg.python}\n` +
        `  mcp:      ${url}/mcp   openapi: ${url}/api/openapi.json` + '\n  auth:     ' +
        (cfg.token
          ? 'token required (REEL_TOKEN' + (cfg.tenants?.size ? ` + ${cfg.tenants.size} tenant${cfg.tenants.size === 1 ? '' : 's'})` : ')')
          : `no token for calls from this machine; calls from elsewhere need a token${cfg.tenants?.size ? ' (tenants only: set REEL_TOKEN for the owner)' : ' - none is set (REEL_TOKEN), so they are refused'}`) +
        '\n',
    );
  }
  let closing: Promise<void> | null = null;
  return {
    studio,
    url,
    close: () =>
      (closing ??= (async () => {
        await studio.close();
        await watcher?.close();
        await close();
      })()),
  };
}

const norm = (u: string) => (process.platform === 'win32' ? u.toLowerCase() : u);
const isMain = !!process.argv[1] && norm(import.meta.url) === norm(pathToFileURL(process.argv[1]).href);
if (isMain) {
  startServer({}, { logger: process.env.REEL_LOG === '1' })
    .then((srv) => {
      const stop = () => {
        void srv.close().finally(() => process.exit(0));
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
    })
    .catch((err: Error & { code?: string }) => {
      process.stderr.write(err.code === 'EADDRINUSE' ? `port already in use - is the server running already? (${err.message})\n` : `${err.stack ?? err.message}\n`);
      process.exit(1);
    });
}
