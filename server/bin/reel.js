#!/usr/bin/env node
// `reel` entry: the built CLI (dist/), or the TypeScript sources through tsx in a dev checkout.
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = join(root, 'dist', 'cli', 'index.js');

if (existsSync(built)) {
  const { run } = await import(pathToFileURL(built).href);
  await run();
} else {
  try {
    const { register } = await import('tsx/esm/api');
    register();
  } catch {
    process.stderr.write('reel: not built yet - run "pnpm build" in server/\n');
    process.exit(1);
  }
  const { run } = await import(pathToFileURL(join(root, 'src', 'cli', 'index.ts')).href);
  await run();
}
