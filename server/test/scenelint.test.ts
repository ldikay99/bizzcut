// Scene lint (services/sceneLint.ts): the pure parts (PNG decoding, WCAG contrast, params and beats behind a text,
// the checks over geometry samples) everywhere; a built scene and a deliberately broken one in a real headless Chrome
// when the machine has one (and ffmpeg for the project).
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { deflateSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { findChrome } from '../src/services/chromePipe.js';
import {
  analyze, beatAt, contrastRatio, decodePng, fixColour, LINT_LIMITS, lintSceneFile, LintUnavailable, loadZones, paramFor, stillTimes,
  type LintContext, type Sample, type TextSample,
} from '../src/services/sceneLint.js';
import { sceneGuide } from '../src/services/sceneGuide.js';
import { OWNER_ACTOR } from '../src/services/scope.js';
import { SCENE_TOOL_NAMES } from '../src/mcp/sceneTools.js';
import { Studio } from '../src/services/studio.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';

const REPO = path.resolve(import.meta.dirname, '..', '..');

/** a PNG with every row filter (0-4) in turn, to check the decoder against known pixels */
function png(w: number, h: number, ch: 3 | 4, px: (x: number, y: number) => number[]): { buf: Buffer; raw: Uint8Array } {
  const stride = w * ch;
  const raw = new Uint8Array(w * h * ch);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) px(x, y).forEach((v, k) => (raw[y * stride + x * ch + k] = v));
  const rows: number[] = [];
  for (let y = 0; y < h; y++) {
    const f = y % 5;
    rows.push(f);
    for (let i = 0; i < stride; i++) {
      const v = raw[y * stride + i]!;
      const a = i >= ch ? raw[y * stride + i - ch]! : 0, b = y ? raw[(y - 1) * stride + i]! : 0, c = i >= ch && y ? raw[(y - 1) * stride + i - ch]! : 0;
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
      const pred = f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      rows.push((v - pred) & 255);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    return Buffer.concat([len, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]); // the decoder does not check CRCs
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = ch === 4 ? 6 : 2;
  const buf = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(Buffer.from(rows))), chunk('IEND', Buffer.alloc(0))]);
  return { buf, raw };
}

const text = (o: Partial<TextSample> & { id: number; text: string; r: [number, number, number, number] }): TextSample => ({
  chars: o.text.length, box: o.r, clip: null, clipId: 0, lines: 1, px: 40, weight: 400, color: [255, 255, 255, 1], stroke: null, shadow: false, clipText: false, ellipsis: false,
  op: 1, shown: true, blurred: false, zoomed: false, caption: false, inStage: true, ...o,
});
const samples = (dur: number, at: (t: number) => Partial<Sample>): Sample[] => {
  const out: Sample[] = [];
  for (let t = 0.05; t < dur; t += 0.25) out.push({ t: Math.round(t * 1000) / 1000, texts: [], cut: [], sig: ['x'], ...at(t) });
  return out;
};

describe('scene lint: pure parts', () => {
  it('decodes 8-bit RGB and RGBA PNGs with every row filter', () => {
    for (const ch of [3, 4] as const) {
      const { buf, raw } = png(13, 11, ch, (x, y) => [x * 19, y * 23, (x * y * 7) & 255, 255 - x].slice(0, ch));
      const d = decodePng(buf);
      expect([d.w, d.h, d.ch]).toEqual([13, 11, ch]);
      expect(Buffer.from(d.px).equals(Buffer.from(raw))).toBe(true);
    }
  });

  it('WCAG contrast and the colour that reaches a ratio', () => {
    expect(contrastRatio([255, 255, 255], [0, 0, 0])).toBeCloseTo(21, 5);
    expect(contrastRatio([0x77, 0x77, 0x77], [255, 255, 255])).toBeCloseTo(4.48, 1);
    const fixed = fixColour([0xee, 0xcd, 0x2a], [255, 255, 255], 4.5)!; // a yellow accent under white text
    expect(contrastRatio(fixed, [255, 255, 255])).toBeGreaterThanOrEqual(4.5);
    expect(fixColour([128, 128, 128], [118, 118, 118], 30)).toBeNull(); // nothing reaches 30:1
  });

  it('finds the param a text comes from, and the beat of a moment', () => {
    const params = { title: 'Book a table for two', items: ['wa:WhatsApp', 'ig:Instagram'], n: 3 };
    expect(paramFor('Book a table for two', params)).toEqual({ key: 'title', len: 20 });
    expect(paramFor('Instagram', params)).toEqual({ key: 'items[1]', len: 12 });
    expect(paramFor('Book a', params)?.key).toBe('title'); // typed so far
    expect(paramFor('zz', params)).toBeNull();
    const ctx = { W: 1080, H: 1920, duration: 6, beats: [0.2, 2, 4], beatNames: ['in', 'middle', 'payoff'] } as LintContext;
    expect(beatAt(0.1, ctx)).toBeNull();
    expect(beatAt(2.5, ctx)).toEqual({ i: 1, name: 'middle' });
    expect(stillTimes(6, [0.2, 2, 4])).toEqual([0.9, 2.7, 4.7]);
    expect(stillTimes(10).length).toBe(5);
  });

  it('a text out of the frame that stays is an error with the param to shorten; one passing through is not', async () => {
    const zones = await loadZones(REPO);
    const ctx: LintContext = { W: 1080, H: 1920, duration: 4, params: { title: 'A very long title that does not fit' }, zones };
    const long = text({ id: 1, text: 'A very long title that does not fit', r: [200, 900, 1300, 980] });
    const out = analyze(samples(4, () => ({ texts: [long] })), [], ctx);
    const i = out.find((x) => x.check === 'text_outside_frame')!;
    expect(i.severity).toBe('error');
    expect(i.param).toBe('title');
    expect(i.value).toBe(220);
    expect(i.hint).toMatch(/shorten title \(35 characters\) to about 31/);
    // the same text sliding in for one sample only
    const pass = analyze(samples(4, (t) => ({ texts: t < 0.3 ? [long] : [] })), [], ctx);
    expect(pass.some((x) => x.check === 'text_outside_frame')).toBe(false);
  });

  it('cut by its box, under the captions, under the apps, nothing moving, too much text', async () => {
    const zones = await loadZones(REPO);
    const ctx: LintContext = {
      W: 1080, H: 1920, duration: 9, beats: [0.2, 6], beatNames: ['in', 'payoff'], params: { label: 'Overflowing label' }, zones,
      band: { top: 1375, bottom: 1543 }, chunks: [{ s: 1, e: 3, text: 'hello world' }],
    };
    const cut = text({ id: 2, text: 'Overflowing label', r: [100, 400, 500, 440], clip: [100, 380, 300, 460], clipId: 9 });
    const low = text({ id: 3, text: 'under the captions here', r: [200, 1400, 880, 1460] });
    const many = Array.from({ length: 9 }, (_, k) => text({ id: 10 + k, text: 'five words in this block', r: [100, 300 + k * 80, 700, 360 + k * 80] }));
    const s = samples(9, (t) => ({ texts: [cut, low, ...(t > 4 && t < 5 ? many : [])], sig: [t < 1 ? `m${Math.round(t * 4)}` : t > 4 && t < 5 ? 'b' : 'still'] }));
    const out = analyze(s, [], ctx);
    const by = (c: string) => out.filter((x) => x.check === c);
    expect(by('text_overflow')[0]).toMatchObject({ severity: 'error', param: 'label' });
    expect(by('text_overflow')[0]!.hint).toMatch(/shorten label \(17 characters\) to about 8/);
    expect(by('caption_clash')[0]).toMatchObject({ severity: 'error', t: 1.05, until: 3.05 });
    expect(by('caption_clash')[0]!.hint).toMatch(/move beat "in" \(beats\[0\]\) to (0\.\d+|3\.\d+) s \(no caption then\)/);
    expect(by('safe_zone')[0]!.measured).toMatch(/TikTok bottom/);
    const st = by('static');
    expect(st[0]).toMatchObject({ severity: 'warn', t: 1.05, until: 3.8 });
    expect(st[0]!.hint).toMatch(/move beat "payoff" \(beats\[1\], now 6 s\) earlier, to about 2\.25 s/);
    expect(st[1]).toMatchObject({ severity: 'info' }); // the calm end
    expect(by('text_density')[0]).toMatchObject({ severity: 'warn', value: 11 });
    expect(LINT_LIMITS.maxBlocks).toBeLessThan(11);
  });

  it('the lint is a tool, a guide topic, and the guide tells the AI to fix it before rendering', () => {
    expect(SCENE_TOOL_NAMES).toContain('lint_scene');
    const g = sceneGuide(['lint'])!;
    expect(g).toMatch(/lint_scene \{id, scene\}/);
    expect(sceneGuide(['workflow'])).toMatch(/Fix every lint error/);
  });

  it('without a browser on the machine the lint says so (build_scene then returns lint: {skipped})', async () => {
    const f = path.join(REPO, 'server', 'test', 'fixtures', 'no-browser-scene.html');
    await fs.writeFile(f, '<div data-composition-id="x" data-width="100" data-height="100" data-duration="1"></div>');
    try {
      await expect(lintSceneFile({ file: f, fontsDir: '.', ctx: {}, mode: 'geometry', chrome: null })).rejects.toBeInstanceOf(LintUnavailable);
    } finally {
      await fs.rm(f, { force: true });
    }
  });

  it('contrast below the WCAG ratio names the palette key and a colour that reaches it', () => {
    const ctx: LintContext = { W: 1080, H: 1920, duration: 4, colors: { bg0: '#101010', accent: '#eecd2a', ink: '#ffffff' }, palette: { bg: '#101010', accent: '#eecd2a', accent2: '#3bb7e8' } };
    const t = text({ id: 4, text: 'Create project', r: [400, 1000, 650, 1050] });
    const out = analyze([], [{ t: 2, text: t, ratio: 1.54, median: 1.57, fg: [255, 255, 255], bg: [0xee, 0xcd, 0x2a], need: 4.5 }], ctx);
    expect(out[0]).toMatchObject({ check: 'low_contrast', severity: 'error', value: 1.54 });
    expect(out[0]!.hint).toMatch(/^set palette\.accent to about #[0-9a-f]{6}/);
    const fixed = /#([0-9a-f]{6})/.exec(out[0]!.hint.slice(0, 40))![1]!;
    const n = parseInt(fixed, 16);
    expect(contrastRatio([255, 255, 255], [(n >> 16) & 255, (n >> 8) & 255, n & 255])).toBeGreaterThanOrEqual(4.5);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// in a real headless Chrome
// ---------------------------------------------------------------------------------------------------------------
const chrome = findChrome();

/** A scene without GSAP: a timeline object the renderer contract accepts (pause / seek / duration). */
const BROKEN = `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#555}#root{position:relative;overflow:hidden;background:#555;font:20px sans-serif;color:#fff}
.t{position:absolute;white-space:nowrap}
</style></head><body>
<div id="root" data-composition-id="broken" data-start="0" data-width="270" data-height="480" data-duration="6" data-fps="30" style="width:270px;height:480px">
  <div class="t" id="long" style="left:150px;top:40px;font-size:28px">A very long title that runs out</div>
  <div class="t" id="quiet" style="left:20px;top:120px;color:#777">quiet grey words</div>
  <div style="position:absolute;left:20px;top:180px;width:60px;height:30px;overflow:hidden"><div class="t" style="position:static">Overflowing label</div></div>
  <div class="t" id="cap" style="left:30px;top:350px">under the captions</div>
  <div id="dot" style="position:absolute;left:0;top:250px;width:20px;height:20px;background:#fc0"></div>
</div>
<script>
  const dot = document.getElementById('dot');
  window.__timelines = window.__timelines || {};
  window.__timelines.broken = {
    pause() {},
    duration() { return 6; },
    seek(t) { dot.style.left = (t < 1 ? t * 100 : t > 4.5 && t < 5 ? 100 + (t - 4.5) * 100 : t >= 5 ? 150 : 100) + 'px'; return this; },
  };
</script></body></html>`;

describe.skipIf(!chrome || !hasFfmpeg)('scene lint in headless Chrome', () => {
  let fx: Fixture;
  let studio: Studio;
  let id = '';
  let dir = '';

  beforeAll(async () => {
    fx = await makeFixture();
    dir = path.join(fx.root, 'tall.studio');
    await fs.mkdir(path.join(dir, 'scenes'), { recursive: true });
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x1d2433:s=270x480:d=10:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'cut.mp4')]);
    expect(r.status).toBe(0);
    await fs.copyFile(path.join(dir, 'cut.mp4'), path.join(fx.root, 'tall.mp4'));
    await fs.writeFile(path.join(dir, 'cut.timeline.json'), JSON.stringify({ fps: 30, duration: 10, segments: [{ src_start: 0, src_end: 10, out_start: 0, out_end: 10 }] }));
    await fs.writeFile(path.join(dir, 'analysis.json'), JSON.stringify({ duration: 10, probe: { w: 270, h: 480, fps: 30 } }));
    const words = ['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight'].map((w, i) => ({ w, s: 0.3 + i * 0.6, e: 0.75 + i * 0.6 }));
    await fs.writeFile(path.join(dir, 'words_out.json'), JSON.stringify(words));
    await fs.writeFile(path.join(dir, 'plan.json'), JSON.stringify({ effects: [{ id: 'c1', fx: 'captions', start: 0, end: 10, words: 'words_out.json' }] }));
    fx.cfg.sceneLimits = { build_scene: 100, scene_brief: 100, lint_scene: 100 };
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    id = (await studio.listProjects()).find((p) => JSON.stringify(p).includes('tall'))!.id;
  });
  afterAll(async () => {
    await studio?.close();
    await fx?.cleanup();
  });

  it('build_scene returns the geometry lint; lint_scene adds contrast at the beats', async () => {
    const r = (await studio.scenes.build(OWNER_ACTOR, { id, template: 'voice-agent', start: 0, end: 5.4 })) as unknown as { scene: string; lint: { mode: string; counts: Record<string, number>; issues: unknown[]; ms: number } };
    expect(r.lint.mode).toBe('geometry');
    expect(r.lint.ms).toBeGreaterThan(0);
    expect(await fs.readFile(path.join(dir, 'scenes', `${r.scene}.scene.json`), 'utf8')).toMatch(/"beat_names"/);
    const full = await studio.scenes.lint(OWNER_ACTOR, id, r.scene);
    expect(full.mode).toBe('full');
    expect(full.template).toBe('voice-agent');
    expect(full.checked.stills.length).toBe(3);
    expect(full.checked.checks).toContain('low_contrast');
    expect(full.checked.checks).toContain('caption_clash');
    // results only: nothing of the page source comes back
    expect(JSON.stringify(full)).not.toMatch(/SceneKit|gsap|__timelines|<script/);
  }, 60000);

  it('finds what is broken in a scene, with the param to change', async () => {
    await fs.writeFile(path.join(dir, 'scenes', 'broken.html'), BROKEN);
    await fs.writeFile(
      path.join(dir, 'scenes', 'broken.scene.json'),
      JSON.stringify({ scene: 'broken', template: 'none', start: 0, end: 6, duration: 6, beats: [0.2, 5], beat_names: ['in', 'out'], params: { title: 'A very long title that runs out', label: 'Overflowing label' } }),
    );
    const r = await studio.scenes.lint(OWNER_ACTOR, id, 'broken');
    const by = (c: string) => r.issues.filter((i) => i.check === c);
    expect(by('text_outside_frame')[0]).toMatchObject({ severity: 'error', param: 'title' });
    expect(by('text_overflow')[0]).toMatchObject({ severity: 'error', param: 'label' });
    expect(by('caption_clash')[0]?.element).toMatch(/under the captions/);
    const quiet = by('low_contrast').find((i) => i.element.includes('quiet grey words'))!;
    expect(quiet.value).toBeLessThan(2);
    expect(by('static')[0]).toMatchObject({ severity: 'warn', t: 1.05 });
    expect(r.ok).toBe(false);
    expect(r.ms.total).toBeLessThan(20000);
    // only the project's own scenes, by name
    await expect(studio.scenes.lint(OWNER_ACTOR, id, '../plan')).rejects.toThrow(/scene/);
    await expect(studio.scenes.lint(OWNER_ACTOR, id, 'nope')).rejects.toThrow(/no scene "nope"/);
  }, 60000);
});
