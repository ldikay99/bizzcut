// The owner-only scene -> After Effects export (src/tools/sceneAe): a small scene with every kind of layer (a moving,
// rotating rounded box with a border and a shadow, a gradient painted as a picture, a counter, a typed line, a bar
// clipped by its well, a timed part) is sampled in headless Chrome, written as build.jsx, run against the stand-in of
// the After Effects DOM and drawn back: compositions, layer kinds, keys, no Source Text keys, and frames that match
// the scene (SSIM). Needs Chrome and ffmpeg.
import { existsSync, mkdtempSync, promises as fs } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChrome } from '../src/services/chromePipe.js';
import { checkExport } from '../src/tools/sceneAe/check.js';
import { decompose, exportScene, reduce, type AeExport } from '../src/tools/sceneAe/export.js';
import { writeJsx } from '../src/tools/sceneAe/jsx.js';
import { planText } from '../src/tools/sceneAe/text.js';
import { hasFfmpeg } from './helpers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');

describe('scene export helpers', () => {
  it('keeps only the keys that shape the curve', () => {
    const lin = Array.from({ length: 30 }, (_, i) => [i * 2]);
    expect(reduce(lin, [0.25])).toEqual([0, 29]);
    const bend = Array.from({ length: 30 }, (_, i) => [i < 15 ? i * 2 : 28]);
    const k = reduce(bend, [0.25]);
    expect(k[0]).toBe(0);
    expect(k.at(-1)).toBe(29);
    expect(k.some((i) => i === 14 || i === 15)).toBe(true);
    expect(k.length).toBeLessThanOrEqual(4);
  });
  it('decomposes a matrix into position, scale and rotation', () => {
    const r = (30 * Math.PI) / 180;
    const d = decompose([2 * Math.cos(r), 2 * Math.sin(r), -2 * Math.sin(r), 2 * Math.cos(r), 10, 20]);
    expect(d.x).toBe(10);
    expect(d.sx).toBeCloseTo(200, 6);
    expect(d.sy).toBeCloseTo(200, 6);
    expect(d.rot).toBeCloseTo(30, 6);
  });
  it('plans changing text without Source Text keys', () => {
    expect(planText([[0, 'Hi']], 30)).toEqual({ mode: 'static', text: 'Hi' });
    const c = planText([[0, '0%'], [3, '12%'], [9, '1,250%']], 30);
    expect(c).toMatchObject({ mode: 'counter', prefix: '', suffix: '%', sep: ',' });
    expect((c as { keys: [number, number][] }).keys.at(-1)).toEqual([9, 1250]);
    expect(planText([[0, 'H'], [2, 'He'], [4, 'Hel']], 30)).toMatchObject({ mode: 'typing', text: 'Hel', keys: [[0, 1], [2, 2], [4, 3]] });
    expect(planText([[0, 'Yes'], [20, 'No']], 30)).toMatchObject({ mode: 'split' });
  });
});

describe.skipIf(!findChrome() || !hasFfmpeg)('scene -> After Effects, end to end', () => {
  let dir: string;
  let ex: AeExport;
  let jsx: string;
  beforeAll(async () => {
    dir = mkdtempSync(path.join(os.tmpdir(), 'reel-ae-'));
    await fs.copyFile(path.join(HERE, 'fixtures', 'ae-scene.html'), path.join(dir, 'scene.html'));
    await fs.copyFile(path.join(REPO, 'scenes', 'kit', 'gsap.min.js'), path.join(dir, 'gsap.min.js'));
    ex = await exportScene({ file: path.join(dir, 'scene.html'), out: path.join(dir, 'out'), fontsDir: path.join(REPO, 'vendor', 'fonts') });
    jsx = writeJsx(ex);
    await fs.writeFile(path.join(dir, 'out', 'build.jsx'), jsx);
  }, 120000);
  afterAll(async () => {
    await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  });

  it('samples every kind of layer into compositions with reduced keys', () => {
    expect(ex.frames).toBe(60);
    expect(ex.comps.map((c) => c.id)[0]).toBe('root');
    expect(ex.comps.length).toBe(2);
    const all = ex.comps.flatMap((c) => c.layers);
    const kinds = new Set(all.map((l) => l.type));
    for (const k of ['shape', 'paint', 'text', 'precomp']) expect(kinds).toContain(k);
    const card = all.find((l) => l.type === 'shape' && l.shadow)!;
    expect(card).toBeTruthy();
    expect('k' in card.rot && card.rot.k.length).toBeLessThan(40);
    const num = all.find((l) => l.text?.plan.mode === 'counter')!;
    expect(num.text!.plan).toMatchObject({ suffix: '%' });
    expect(all.some((l) => l.text?.plan.mode === 'typing')).toBe(true);
    expect(all.some((l) => l.matte)).toBe(true);
    expect(existsSync(path.join(dir, 'out', ex.comps[0]!.layers.find((l) => l.type === 'paint')!.src!))).toBe(true);
    // nothing of a template or runtime travels: the data is geometry, colours and texts
    expect(jsx).not.toMatch(/gsap|__timelines|data-composition/);
  });

  it('build.jsx rebuilds it (stand-in After Effects DOM) and the drawn layers match the scene', async () => {
    const r = await checkExport({ file: path.join(dir, 'scene.html'), out: path.join(dir, 'out'), fontsDir: path.join(REPO, 'vendor', 'fonts'), times: [0.25, 0.9, 1.5] });
    expect(r.comps).toBe(2);
    expect(r.source_text_keys).toBe(0);
    expect(r.layers).toBeGreaterThan(6);
    expect(r.log.join(' ')).toMatch(/scene rebuilt: 2 compositions/);
    expect(r.min_ssim, JSON.stringify(r.rows)).toBeGreaterThan(0.9);
  }, 120000);
});
