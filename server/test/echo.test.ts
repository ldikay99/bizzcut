import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import type { ProjectEvent, ServerEvent } from '../src/services/events.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

/** The editor must tell the echo of its own save from a change made by the AI, the CLI or MCP. */
describe('change events say which editor tab made the change', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const events: ProjectEvent[] = [];
  const last = (changed: string) => [...events].reverse().find((e) => e.changed === changed)!;
  const editor = { 'x-reel-source': 'editor', 'x-reel-client': 'ed-0123456789abcdef' };

  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    studio.bus.on((e: ServerEvent) => e.type === 'project' && events.push(e));
    ({ app, close } = await buildApp(studio));
  });
  afterAll(async () => {
    await close();
    await studio.close();
    await fx.cleanup();
  });

  it('an edl save from the editor (a deleted piece) carries its client id, even though the server normalises the edl', async () => {
    // overlapping by a millisecond: the server snaps it, so the echo differs from what the editor sent
    const r = await app.inject({
      method: 'PUT',
      url: `/api/projects/${id}/edl`,
      headers: editor,
      payload: { segments: [{ start: 0, end: 6.8 }, { start: 6.799, end: 9 }] },
    });
    expect(r.statusCode).toBe(202);
    const e = last('edl');
    expect(e).toMatchObject({ client: 'ed-0123456789abcdef', origin: 'editor', source: 'api' });
    expect((e.edl!.segments[1] as { start: number }).start).toBe(6.8);
    await studio.jobs.wait(r.json().job.id);
  });

  it('plan and words saves from the editor carry it too', async () => {
    const plan = (await app.inject({ url: `/api/projects/${id}/plan` })).json();
    await app.inject({ method: 'PUT', url: `/api/projects/${id}/plan`, headers: editor, payload: { ...plan, grade: 'natural' } });
    expect(last('plan')).toMatchObject({ client: 'ed-0123456789abcdef', origin: 'editor' });
    await app.inject({ method: 'PUT', url: `/api/projects/${id}/words`, headers: editor, payload: [{ w: 'Hi', s: 0, e: 0.3 }] });
    expect(last('words')).toMatchObject({ client: 'ed-0123456789abcdef' });
  });

  it('changes from MCP / the CLI / another program carry no client id, so the editor shows them', async () => {
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, payload: { grade: 'creator' } });
    expect(last('plan').client).toBeUndefined();
    await app.inject({ method: 'PUT', url: `/api/projects/${id}/edl`, headers: { 'x-reel-source': 'cli' }, payload: { segments: [{ start: 0, end: 5 }] } });
    expect(last('edl')).toMatchObject({ origin: 'cli' });
    expect(last('edl').client).toBeUndefined();
  });

  it('a malformed client id is ignored', async () => {
    await app.inject({ method: 'PUT', url: `/api/projects/${id}/words`, headers: { 'x-reel-client': 'x y<script>' }, payload: [{ w: 'Hi', s: 0, e: 0.3 }] });
    expect(last('words').client).toBeUndefined();
  });
});
