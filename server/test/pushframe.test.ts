// Push framing on the server (check_edit): the maths matches the editor's (web/src/model/pushFrame.ts) on random
// layouts, and check_edit flags a push / split layout that leaves the face cut off, from the project's face track.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SERVER_DIR } from '../src/config.js';
import { lintProject } from '../src/services/assist.js';
import * as PF from '../src/services/pushframe.js';
import { Studio } from '../src/services/studio.js';
import { makeFixture, type Fixture } from './helpers.js';

const W = 1080;
const H = 1920;

/** a deterministic random stream */
function rng(seed: number) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}

describe('push framing maths', () => {
  it('the server and the editor compute the same framing and problems', async () => {
    const web = (await import(path.resolve(SERVER_DIR, '..', 'web', 'src', 'model', 'pushFrame.ts'))) as typeof PF;
    const r = rng(7);
    const fxs = ['refs', 'split-headline', 'broll-split', 'split-screen', 'media'];
    for (let k = 0; k < 400; k++) {
      const fx = fxs[k % fxs.length]!;
      const o: Record<string, unknown> = {
        mode: 'push', height: 0.2 + r() * 0.4, ratio: 0.2 + r() * 0.6, layout: fx === 'media' ? ['top', 'bottom', 'left', 'right'][k % 4] : r() < 0.5 ? 'top-bottom' : 'left-right',
        me: r() < 0.5 ? 'first' : 'second', frame_x: (r() - 0.5) * 0.4, frame_y: (r() - 0.5) * 0.4, frame_zoom: 0.6 + r() * 1.4,
      };
      const faces: PF.Face[] = Array.from({ length: 1 + Math.floor(r() * 30) }, () => [W * (0.3 + r() * 0.4), H * (0.2 + r() * 0.5), W * (0.08 + r() * 0.6)]);
      const a = PF.pushArea(fx, o, W, H);
      expect(a).toEqual(web.pushArea(fx, o, W, H));
      if (!a) continue;
      const st = PF.stats(faces);
      expect(st).toEqual(web.stats(faces));
      const [x, y, z] = PF.frameParams(o, fx);
      expect([x, y, z]).toEqual(web.frameParams(o, fx));
      const xf = PF.fit(W, H, a, st, x, y, z);
      expect(xf).toEqual(web.fit(W, H, a, st, x, y, z));
      expect(PF.check(W, H, a, xf, faces[0]!)).toEqual(web.check(W, H, a, xf, faces[0]!));
    }
  });

  it('every constant is the same as the engine', async () => {
    const py = await fs.readFile(path.resolve(SERVER_DIR, '..', 'studio', 'pushframe.py'), 'utf8');
    const num = (name: string) => Number(new RegExp(`\\b${name} = ([0-9.]+)`).exec(py)?.[1]);
    const tuple = /TOP, EYES, CHIN = ([0-9.]+), ([0-9.]+), ([0-9.]+)/.exec(py)!;
    expect([PF.TOP, PF.EYES, PF.CHIN]).toEqual([Number(tuple[1]), Number(tuple[2]), Number(tuple[3])]);
    for (const k of ['EYE_AT', 'MARGIN', 'CHIN_ROOM', 'EDGE', 'FIT', 'MIN_AUTO', 'LOW', 'MAX_FRAMES'] as const) expect(PF[k], k).toBe(num(k));
  });
});

describe('check_edit: faces in push / split layouts', () => {
  let fx: Fixture;
  let studio: Studio;
  let id: string;
  beforeAll(async () => {
    fx = await makeFixture();
    studio = new Studio(fx.cfg);
    id = (await studio.projects.scan())[0]!.id;
    // the face track of a close-up talking head (as the editor's preview meta stores it): 12 s at 30 fps, one cut
    const n = 372;
    const face: number[] = [];
    for (let i = 0; i < n; i++) face.push(0.5, 0.473 + 0.004 * Math.sin(i / 7), 0.366);
    const dir = path.join(fx.dir, 'cut.studio', 'preview');
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(path.join(dir, 'meta_creator.json'), JSON.stringify({ W, H, fps: 30, n, face, has_face: face.map(() => 1), cuts: [204] }));
  });
  afterAll(() => fx.cleanup());

  const lint = async (effects: Record<string, unknown>[]) => {
    const ref = await studio.projects.resolve(id);
    await fs.writeFile(path.join(ref.dir, 'plan.json'), JSON.stringify({ version: 2, effects }, null, 1));
    return lintProject(studio, id);
  };

  it('the automatic framing passes; a layout that pushes the face out is flagged with the fix', async () => {
    const ok = await lint([
      { id: 'a', fx: 'split-headline', track: 'text', start: 1, end: 4, enabled: true },
      { id: 'b', fx: 'refs', track: 'overlay', start: 5, end: 8, enabled: true, mode: 'push', height: 0.3 },
      { id: 'c', fx: 'broll-split', track: 'overlay', start: 8.5, end: 11, enabled: true },
    ]);
    expect(ok.warnings.filter((w) => w.path === 'params.frame_y')).toEqual([]);
    const bad = await lint([
      { id: 'a', fx: 'split-headline', track: 'text', start: 1, end: 4, enabled: true, frame_y: 0.3 },
      { id: 'b', fx: 'split-screen', track: 'overlay', start: 5, end: 8, enabled: true, frame_y: -0.3, ratio: 0.7 },
    ]);
    const w = bad.warnings.filter((x) => x.path === 'params.frame_y');
    expect(w.map((x) => x.clipId).sort()).toEqual(['a', 'b']);
    expect(w.find((x) => x.clipId === 'a')!.msg).toContain('cut off');
    expect(w[0]!.hint).toContain('frame_y');
  });

  it('without a face track it says the framing was not checked', async () => {
    await fs.rm(path.join(fx.dir, 'cut.studio', 'preview'), { recursive: true, force: true });
    const r = await lint([{ id: 'a', fx: 'split-headline', track: 'text', start: 1, end: 4, enabled: true }]);
    expect(r.suggestions.join(' ')).toContain('face framing could not be checked');
  });
});
