import os from 'node:os';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface Config {
  /** Repository root: the engine runs from here (`python -m studio ...`). */
  repoRoot: string;
  /** Python interpreter used for the engine (the project venv by default). */
  python: string;
  /** Folders scanned for `<stem>.studio/` projects. */
  mediaRoots: string[];
  host: string;
  port: number;
  /** When set, REST and MCP-over-HTTP require `Authorization: Bearer <token>`. */
  token: string | undefined;
  /** Built editor (served at /) when present. */
  webDist: string;
  /** Server state: registry of projects opened outside the media roots, catalog cache. */
  stateDir: string;
  /** Watch project files and push external edits to editors. */
  watch: boolean;
}

const here = path.dirname(fileURLToPath(import.meta.url));
/** server/ (works from src/ under tsx and from dist/ after a build). */
export const SERVER_DIR = path.resolve(here, '..');

export const DEFAULT_PORT = 5178;

function defaultPython(repoRoot: string): string {
  const win = path.join(repoRoot, '.venv', 'Scripts', 'python.exe');
  const posix = path.join(repoRoot, '.venv', 'bin', 'python');
  if (process.platform === 'win32') return existsSync(win) ? win : 'python';
  return existsSync(posix) ? posix : 'python3';
}

function defaultStateDir(): string {
  if (process.platform === 'win32' && process.env.LOCALAPPDATA) return path.join(process.env.LOCALAPPDATA, 'reel-studio');
  return path.join(os.homedir(), '.reel-studio');
}

export function splitRoots(value: string | undefined): string[] {
  if (!value) return [];
  // ';' always separates; ':' only on posix (Windows paths contain drive colons)
  const sep = process.platform === 'win32' ? /;/ : /[;:]/;
  return value.split(sep).map((s) => s.trim()).filter(Boolean).map((s) => path.resolve(s));
}

export function loadConfig(overrides: Partial<Config> = {}, env: NodeJS.ProcessEnv = process.env): Config {
  const repoRoot = path.resolve(env.REEL_ROOT || path.resolve(SERVER_DIR, '..'));
  const roots = splitRoots(env.MEDIA_ROOTS);
  const cfg: Config = {
    repoRoot,
    python: env.REEL_PYTHON || defaultPython(repoRoot),
    mediaRoots: roots.length ? roots : [path.join(os.homedir(), 'videos')],
    host: env.HOST || env.REEL_HOST || '127.0.0.1',
    port: Number(env.PORT || env.REEL_PORT || DEFAULT_PORT),
    token: env.REEL_TOKEN || undefined,
    webDist: path.resolve(env.REEL_WEB_DIST || path.join(repoRoot, 'web', 'dist')),
    stateDir: path.resolve(env.REEL_STATE_DIR || defaultStateDir()),
    watch: env.REEL_WATCH !== '0',
  };
  return { ...cfg, ...overrides };
}
