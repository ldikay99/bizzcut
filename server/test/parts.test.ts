// Scene kit parts (scenes/kit/parts/<name>.js + .css): every template that declares a part builds with it, the part is
// bundled only into the templates that declare it, its sound events are computed without a browser, and a template
// with a wide canvas (design_wide) is laid out on it for landscape frames.
import { spawnSync } from 'node:child_process';
import { promises as fs, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OWNER_ACTOR } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const TPL = path.join(REPO, 'scenes', 'templates');
const specs = readdirSync(TPL).map((n) => JSON.parse(readFileSync(path.join(TPL, n, 'template.json'), 'utf8')) as { name: string; parts?: string[]; duration: { typical: number; min: number; max: number }; design_wide?: number[] });
const withMac = specs.filter((s) => s.parts?.includes('mac'));

/** a project whose cut is width x height (the brief reads the size from analysis.json) */
async function project(fx: Fixture, name: string, w: number, h: number) {
  const dir = path.join(fx.root, `${name}.studio`);
  await fs.mkdir(dir, { recursive: true });
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=c=0x1d2433:s=${w}x${h}:d=16:r=30`, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(dir, 'cut.mp4')]);
  expect(r.status).toBe(0);
  await fs.copyFile(path.join(dir, 'cut.mp4'), path.join(fx.root, `${name}.mp4`));
  await fs.writeFile(path.join(dir, 'cut.timeline.json'), JSON.stringify({ fps: 30, duration: 16, segments: [{ src_start: 0, src_end: 16, out_start: 0, out_end: 16 }] }));
  await fs.writeFile(path.join(dir, 'analysis.json'), JSON.stringify({ duration: 16, probe: { w, h, fps: 30 } }));
  await fs.writeFile(path.join(dir, 'words_out.json'), '[]');
  await fs.writeFile(path.join(dir, 'plan.json'), JSON.stringify({ effects: [] }));
  return dir;
}

describe.skipIf(!hasFfmpeg)('scene kit parts', () => {
  let fx: Fixture;
  let studio: Studio;
  const ids: Record<string, string> = {};
  const dirs: Record<string, string> = {};

  beforeAll(async () => {
    fx = await makeFixture();
    dirs.tall = await project(fx, 'tall', 270, 480);
    dirs.wide = await project(fx, 'wide', 480, 270);
    fx.cfg.sceneLimits = { build_scene: 100, scene_brief: 100, get_scene_guide: 100, list_scene_templates: 100 };
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    for (const p of await studio.listProjects()) {
      const s = JSON.stringify(p);
      if (s.includes('tall.studio') || s.includes('"tall"')) ids.tall = p.id;
      if (s.includes('wide.studio') || s.includes('"wide"')) ids.wide = p.id;
    }
    expect(ids.tall && ids.wide).toBeTruthy();
  });
  afterAll(async () => {
    await studio.close();
    await fx.cleanup();
  });

  const build = async (size: 'tall' | 'wide', template: string, end: number, params: Record<string, unknown> = {}) => {
    const r = await studio.scenes.build(OWNER_ACTOR, { id: ids[size]!, template, start: 0, end, params });
    return { r, html: await fs.readFile(path.join(dirs[size]!, r.file), 'utf8') };
  };

  it('three macOS templates declare the mac part', () => {
    expect(withMac.map((s) => s.name).sort()).toEqual(['mac-app-window', 'mac-browser-task', 'mac-terminal-run']);
  });

  it.each(withMac.map((s) => s.name))('%s builds with the mac part, marks its sounds without a browser, and hides the source', async (name) => {
    const spec = withMac.find((s) => s.name === name)!;
    for (const end of [spec.duration.min, spec.duration.typical]) {
      const { r, html } = await build('tall', name, end);
      expect(r.warnings.filter((w: string) => w.startsWith('sounds'))).toEqual([]);
      // the part's styles and drawings are in the bundle (class names survive minifying)
      expect(html).toContain('mk-desk');
      expect(html).toContain('mk-cur');
      // its source is not: comments and readable names are gone
      expect(html).not.toContain('macOS part:');
      expect(html).not.toContain('SceneKit');
      const ev = r.sounds.map((s: { event: string }) => s.event);
      expect(ev).toContain('click');
      expect(ev).toContain('success');
      expect(r.sounds.every((s: { t: number }) => s.t >= 0 && s.t <= end)).toBe(true);
      // nothing but the payoff and its banner in the last second
      expect(r.sounds.filter((s: { t: number; event: string }) => s.t > end - 1 && !['success', 'notify'].includes(s.event))).toEqual([]);
    }
  });

  it('a template without the part does not carry it', async () => {
    const { html } = await build('tall', 'voice-agent', 5.4);
    expect(html).not.toContain('mk-desk');
    expect(html).not.toContain('mk-cur');
  });

  it('landscape frames use the wide canvas of the templates that have one', async () => {
    const wide = await build('wide', 'mac-terminal-run', 7.5, { app: 'code' });
    expect(wide.html).toMatch(/design"?:\[1920,1080\]/);
    expect(wide.html).toContain('data-width="480" data-height="270"');
    const tall = await build('tall', 'mac-terminal-run', 7.5);
    expect(tall.html).toMatch(/design"?:\[1080,1920\]/);
    // a template without one keeps its own canvas, letterboxed
    const va = await build('wide', 'voice-agent', 5.4);
    expect(va.html).toMatch(/design"?:\[1080,1920\]/);
  });

  it('params keep their limits and long values build', async () => {
    await expect(build('tall', 'mac-browser-task', 10, { value: 'x'.repeat(60) })).rejects.toThrow(/value is 60 characters: at most 48/);
    const { r } = await build('tall', 'mac-browser-task', 8, { url: 'reservas.clinicadelnorte.com.co/agenda', value: 'Maria Fernanda Gomez Restrepo de los Rios', theme: 'dark', cursor_name: 'Assistant' });
    expect(r.sounds.some((s: { event: string }) => s.event === 'typing')).toBe(true);
    // a long command is pasted (one shortcut sound, no typing run)
    const t = await build('tall', 'mac-terminal-run', 5.5, { command: 'curl -fsSL https://example.com/install.sh | bash -s -- --yes --channel stable' });
    const ev = t.r.sounds.map((s: { event: string }) => s.event);
    expect(ev).toContain('shortcut');
    expect(ev).not.toContain('typing');
  });
});
