// A scratch project served over MCP (in-memory transport) with the engine's catalog, for the editing-tool tests.
// test/fixtures/catalog.json is a slice of `python -m studio catalog --json`; regenerate it when the specs change.
import { readFileSync, promises as fs } from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createMcpServer } from '../src/mcp/server.js';
import { Studio } from '../src/services/studio.js';
import type { Catalog } from '../src/types.js';
import { makeFixture } from './helpers.js';

export const CATALOG = JSON.parse(readFileSync(path.join(import.meta.dirname, 'fixtures', 'catalog.json'), 'utf8')) as Catalog;
/** a 1x1 PNG */
export const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

/** one word every 0.4 s */
export const WORDS = 'So here is the real problem with most reels . Nobody watches the first second . Here are three tricks : hook , cuts and captions . Follow for more .'
  .split(' ')
  .map((w, i) => ({ w, s: Math.round(i * 0.4 * 1000) / 1000, e: Math.round((i * 0.4 + 0.35) * 1000) / 1000 }));

export const TIMELINE = {
  fps: 30,
  duration: 12,
  segments: [
    { src_start: 0, src_end: 3.2, out_start: 0, out_end: 3.2 },
    { src_start: 3.6, src_end: 7.2, out_start: 3.2, out_end: 6.8 },
    { src_start: 7.5, src_end: 10.2, out_start: 6.8, out_end: 9.5 },
    { src_start: 10.4, src_end: 12.9, out_start: 9.5, out_end: 12 },
  ],
  cuts: [3.2, 6.8, 9.5],
};

export interface CallResult {
  isError?: boolean;
  text: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  data: any;
  images: number;
}
export type Call = (name: string, args?: Record<string, unknown>) => Promise<CallResult>;

/** A 12 s project with cuts at 3.2 / 6.8 / 9.5 s, a transcript and two shots, served over MCP. */
export async function session(plan: unknown = { effects: [] }) {
  const fx = await makeFixture({ plan });
  await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify(TIMELINE));
  await fs.writeFile(path.join(fx.dir, 'words_out.json'), JSON.stringify(WORDS));
  await fs.writeFile(
    path.join(fx.dir, 'analysis.json'),
    JSON.stringify({
      duration: 12.9,
      language: 'en',
      probe: { w: 540, h: 960, fps: 30 },
      words: [],
      shots: [
        { s: 0, e: 7.2, text: 'So here is the real problem' },
        { s: 7.5, e: 12.9, text: 'Here are three tricks' },
      ],
    }),
  );
  const studio = new Studio(fx.cfg);
  studio.catalog.use(CATALOG);
  await studio.projects.scan();
  const [a, b] = InMemoryTransport.createLinkedPair();
  await createMcpServer(studio).connect(a);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(b);
  const call: Call = async (name, args = {}) => {
    const r = (await client.callTool({ name, arguments: args })) as { isError?: boolean; content: { type: string; text?: string }[] };
    const text = r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    let data: unknown = null;
    try {
      data = JSON.parse(r.content.find((c) => c.type === 'text')?.text ?? 'null');
    } catch {
      /* plain text (errors, the guide) */
    }
    return { isError: r.isError, text, data, images: r.content.filter((c) => c.type === 'image').length };
  };
  const id = ((await call('list_projects')).data as { id: string }[])[0]!.id;
  return {
    fx,
    studio,
    client,
    call,
    id,
    close: async () => {
      await client.close();
      await studio.close();
      await fx.cleanup();
    },
  };
}
