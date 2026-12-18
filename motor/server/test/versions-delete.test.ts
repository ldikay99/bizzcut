import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from '../src/http/app.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, SAMPLE_PLAN, type Fixture } from './helpers.js';

const readJ = async (f: string) => JSON.parse(await fs.readFile(f, 'utf8'));

describe('deleting versions: any version, broken ones included', () => {
  let fx: Fixture;
  let studio: Studio;
  let app: FastifyInstance;
  let close: () => Promise<void>;
  let id: string;
  const f = (rel: string) => path.join(fx.dir, rel);
  const del = (vid: string) => app.inject({ method: 'DELETE', url: `/api/projects/${id}/versions/${vid}` });
  const newVersion = async () => (await app.inject({ method: 'POST', url: `/api/projects/${id}/versions`, payload: {} })).json() as { id: string };

  beforeEach(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    ({ app, close } = await buildApp(studio));
  });
  afterEach(async () => {
    await close();
    await fx.cleanup();
  });

  it('the only version (never saved, no versions.json): the project starts over with an empty edit under a new id', async () => {
    const r = await del('a');
    expect(r.statusCode).toBe(200);
    const v = r.json();
    expect(v).toMatchObject({ deleted: 'a', reset: true, active: 'b' });
    expect(v.versions.map((x: { id: string }) => x.id)).toEqual(['b']);
    expect((await readJ(f('plan.json'))).effects).toEqual([]);
    expect((await readJ(f('versions/b.json'))).effects).toEqual([]);
    await expect(fs.stat(f('versions/a.json'))).rejects.toThrow();
    // the cut and transcript stay; the history can bring the old edit back
    expect((await fs.stat(f('cut.mp4'))).size).toBeGreaterThan(0);
    const h = (await app.inject({ url: `/api/projects/${id}/history` })).json();
    expect(h.at(-1).summary).toMatch(/deleted Version A: started over/);
    const back = await app.inject({ method: 'POST', url: `/api/projects/${id}/undo` });
    expect(back.json().plan.effects.length).toBe(SAMPLE_PLAN.effects.length);
  });

  it('the active version whose plan file is missing', async () => {
    const b = await newVersion();
    await app.inject({ method: 'POST', url: `/api/projects/${id}/versions/${b.id}/activate` });
    await fs.rm(f(`versions/${b.id}.json`));
    const r = (await del(b.id)).json();
    expect(r.active).toBe('a');
    expect(r.versions.map((x: { id: string }) => x.id)).toEqual(['a']);
  });

  it('a version with an invalid plan, and an active one when the others are broken too', async () => {
    const b = await newVersion();
    const c = await newVersion();
    await fs.writeFile(f(`versions/${b.id}.json`), '{ not json');
    expect((await del(b.id)).statusCode).toBe(200);

    // active "a" is deleted while "c" is broken: "c" is repaired with an empty plan and becomes active
    await fs.writeFile(f(`versions/${c.id}.json`), JSON.stringify({ effects: 'nope' }));
    const r = await del('a');
    expect(r.statusCode).toBe(200);
    expect(r.json()).toMatchObject({ active: c.id, reset: false });
    expect((await readJ(f('plan.json'))).effects).toEqual([]);
  });

  it('an active one switches to the first readable version, skipping broken ones', async () => {
    const b = await newVersion();
    const c = await newVersion();
    await fs.writeFile(f(`versions/${b.id}.json`), 'garbage');
    await app.inject({ method: 'PATCH', url: `/api/projects/${id}/settings`, payload: { grade: 'natural' } });
    await fs.writeFile(f(`versions/${c.id}.json`), JSON.stringify({ ...SAMPLE_PLAN, grade: 'cinematic' }));
    const r = (await del('a')).json();
    expect(r.active).toBe(c.id);
    expect((await readJ(f('plan.json'))).grade).toBe('cinematic');
  });

  it('a broken plan.json (the editor cannot open the project) is still deletable', async () => {
    const b = await newVersion();
    await fs.writeFile(f('plan.json'), '{"effects": [');
    const r = await del('a');
    expect(r.statusCode).toBe(200);
    expect(r.json().active).toBe(b.id);
    expect((await app.inject({ url: `/api/projects/${id}/plan` })).statusCode).toBe(200);
  });

  it('a corrupt versions.json does not block deleting', async () => {
    await newVersion();
    await fs.writeFile(f('versions.json'), '<<<');
    const r = await del('a');
    expect(r.statusCode).toBe(200);
    expect(r.json().reset).toBe(true);
  });

  it('an unknown version is a 404', async () => {
    expect((await del('zz')).statusCode).toBe(404);
  });
});
