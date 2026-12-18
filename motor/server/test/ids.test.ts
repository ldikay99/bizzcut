import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Studio } from '../src/services/studio.js';
import { isProjectId, projectId } from '../src/util/ids.js';
import { makeFixture, type Fixture } from './helpers.js';

describe('project ids', () => {
  it('are url-safe, readable and stable', () => {
    // a folder in this OS's own form (the server always passes local paths)
    const home = process.platform === 'win32' ? 'C:\\Users\\me' : '/home/me';
    const dir = (...p: string[]) => path.join(home, ...p);
    const a = projectId(dir('videos', 'bruto.proxy.studio'));
    expect(a).toMatch(/^bruto-proxy-[0-9a-f]{8}$/);
    expect(isProjectId(a)).toBe(true);
    expect(projectId(dir('videos', 'bruto.proxy.studio'))).toBe(a);
    expect(projectId(dir('other', 'bruto.proxy.studio'))).not.toBe(a);
    expect(projectId('/tmp/Ñandú Día 1.studio')).toMatch(/^nandu-dia-1-[0-9a-f]{8}$/);
    expect(encodeURIComponent(a)).toBe(a);
  });

  it.runIf(process.platform === 'win32')('ignore path case on Windows', () => {
    expect(projectId('C:\\Users\\Me\\Videos\\x.studio')).toBe(projectId('c:\\users\\me\\videos\\x.studio'));
  });
});

describe('id mapping', () => {
  let fx: Fixture;
  beforeEach(async () => {
    fx = await makeFixture();
  });
  afterEach(async () => {
    await fx.cleanup();
  });

  it('scans media roots and maps ids back to folders (rescans unknown ids)', async () => {
    const studio = new Studio(fx.cfg);
    const list = await studio.listProjects();
    expect(list).toHaveLength(1);
    expect(list[0]!.source).toBe(fx.video);
    expect(list[0]!.duration).toBe(12);
    expect((await studio.projects.resolve(list[0]!.id)).dir).toBe(fx.dir);

    // a project created after the first scan is found by id on demand
    const nested = path.join(fx.root, 'sub', 'b.studio');
    await fs.mkdir(nested, { recursive: true });
    await fs.writeFile(path.join(fx.root, 'sub', 'b.mov'), 'x');
    const fresh = new Studio(fx.cfg);
    const ref = await fresh.projects.resolve(projectId(nested));
    expect(ref.dir).toBe(nested);
    expect(ref.source).toBe(path.join(fx.root, 'sub', 'b.mov'));

    // locate() accepts the video, the folder, or a file inside it
    const byVideo = await studio.projects.locate(fx.video);
    const byDir = await studio.projects.locate(fx.dir);
    const byFile = await studio.projects.locate(path.join(fx.dir, 'cut.mp4'));
    expect(new Set([byVideo.ref.id, byDir.ref.id, byFile.ref.id]).size).toBe(1);

    await expect(studio.projects.resolve('bad id!')).rejects.toMatchObject({ statusCode: 400 });
    await expect(studio.projects.resolve('missing-12345678')).rejects.toMatchObject({ statusCode: 404 });
  });

  it('does not descend into project folders (cut.studio caches are not projects)', async () => {
    await fs.mkdir(path.join(fx.dir, 'cut.studio'), { recursive: true });
    const studio = new Studio(fx.cfg);
    expect(await studio.projects.scan()).toHaveLength(1);
  });

  it('reads a plan without ids without writing it', async () => {
    const studio = new Studio(fx.cfg);
    const id = (await studio.projects.scan())[0]!.id;
    const file = path.join(fx.dir, 'plan.json');
    const before = await fs.readFile(file, 'utf8');
    const p1 = await studio.getPlan(id);
    const p2 = await studio.getPlan(id);
    expect(p1.effects.map((c) => c.id)).toEqual(p2.effects.map((c) => c.id));
    expect(await fs.readFile(file, 'utf8')).toBe(before);
    await expect(fs.stat(path.join(fx.dir, 'history'))).rejects.toThrow();
  });
});
