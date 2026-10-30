// The phone part of the scene kit (scenes/kit/parts/phone.js + .css): every template that declares it builds into one
// self-contained html with the part inside, templates that do not declare it never carry it, the part's source never
// leaves the server as written, and the sounds the part marks (taps, typing, messages, notifications) are counted by the
// server's browserless run of the template.
import { spawnSync } from 'node:child_process';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { OWNER_ACTOR } from '../src/services/scope.js';
import { Studio } from '../src/services/studio.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const PHONE = ['phone-approval', 'phone-chat-assistant', 'phone-notifications'];

describe('scene kit part: phone', () => {
  let fx: Fixture;
  let studio: Studio;
  let id: string;

  beforeAll(async () => {
    fx = await makeFixture({ plan: { effects: [] } });
    // a real 16 s vertical cut, so every phone template fits at its typical length
    if (hasFfmpeg) {
      const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'color=c=0x2a2350:s=270x480:d=16:r=30', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(fx.dir, 'cut.mp4')]);
      expect(r.status).toBe(0);
    }
    await fs.writeFile(path.join(fx.dir, 'cut.timeline.json'), JSON.stringify({ fps: 30, duration: 16, segments: [{ src_start: 0, src_end: 16, out_start: 0, out_end: 16 }] }));
    await fs.writeFile(path.join(fx.dir, 'analysis.json'), JSON.stringify({ duration: 16, language: 'en', probe: { w: 270, h: 480, fps: 30 } }));
    fx.cfg.sceneLimits = { build_scene: 50, scene_brief: 50, get_scene_guide: 50, list_scene_templates: 50 };
    studio = new Studio(fx.cfg);
    await studio.projects.scan();
    id = (await studio.listProjects())[0]!.id;
  });
  afterAll(async () => {
    await studio.close();
    await fx.cleanup();
  });

  it('the phone templates declare the part', async () => {
    for (const t of PHONE) {
      const spec = JSON.parse(await fs.readFile(path.join(REPO, 'scenes', 'templates', t, 'template.json'), 'utf8')) as { parts?: string[]; duration: { min: number; typical: number; max: number } };
      expect(spec.parts).toEqual(['phone']);
      expect(spec.duration.min).toBeLessThanOrEqual(spec.duration.typical);
      expect(spec.duration.typical).toBeLessThanOrEqual(16);
    }
  });

  it.skipIf(!hasFfmpeg)('every phone template builds with the part, sounds included; others never carry it', async () => {
    const partSrc = await fs.readFile(path.join(REPO, 'scenes', 'kit', 'parts', 'phone.js'), 'utf8');
    const marker = partSrc.split('\n').find((l) => l.startsWith('// '))!;
    const want: Record<string, string[]> = {
      'phone-chat-assistant': ['tap', 'typing', 'message_out', 'message_in', 'card_land', 'success'],
      'phone-approval': ['notify', 'tap', 'success'],
      'phone-notifications': ['notify', 'success'],
    };
    for (const t of PHONE) {
      const spec = JSON.parse(await fs.readFile(path.join(REPO, 'scenes', 'templates', t, 'template.json'), 'utf8')) as { duration: { typical: number } };
      const r = await studio.scenes.build(OWNER_ACTOR, { id, template: t, start: 0, end: spec.duration.typical });
      const html = await fs.readFile(path.join(fx.dir, r.file), 'utf8');
      // the part's styles and markup classes are in, its source as written is not (minified, no comments, no names)
      expect(html).toContain('.iph-dev');
      expect(html).toContain('iph-island');
      expect(html).not.toContain(marker);
      expect(html).not.toContain('SceneKit');
      // the sounds the part marks are computed without a browser
      expect(r.warnings.filter((w: string) => w.startsWith('sounds:'))).toEqual([]);
      const events = new Set(r.sounds.map((s: { event: string }) => s.event));
      for (const e of want[t]!) expect(events, `${t}: ${e}`).toContain(e);
      expect(r.sounds.every((s: { t: number }) => s.t >= 0 && s.t <= r.duration)).toBe(true);
    }
    // a template without "parts" never carries the phone
    const other = await studio.scenes.build(OWNER_ACTOR, { id, template: 'voice-agent', start: 0, end: 5.4 });
    const html = await fs.readFile(path.join(fx.dir, other.file), 'utf8');
    expect(html).not.toContain('iph-');
  }, 120_000);

  it.skipIf(!hasFfmpeg)('limits keep long texts inside the layout; the chat timing holds at its shortest length', async () => {
    const long = await studio.scenes.build(OWNER_ACTOR, { id, template: 'phone-chat-assistant', start: 0, end: 12, params: { question: 'x'.repeat(111) } }).catch((e: Error) => e);
    expect(String(long)).toMatch(/question is 111 characters: at most 110/);
    const short = await studio.scenes.build(OWNER_ACTOR, { id, template: 'phone-chat-assistant', start: 0, end: 10.5, params: { start: 'chat', theme: 'dark', card2: 'progress', items: ['Sales|18 of 25|72%', 'Calls|40 %|0.4'] } });
    const t = short.sounds.map((s: { t: number; event: string }) => [s.event, s.t] as const);
    // sent after the typing run ends, the answer after it was sent, the payoff last
    const at = (e: string) => t.filter(([x]) => x === e).map(([, v]) => v);
    const typing = short.sounds.find((s: { event: string }) => s.event === 'typing')!;
    expect(at('message_out')[0]!).toBeGreaterThan(typing.t + (typing.dur ?? 0));
    expect(at('message_in')[0]!).toBeGreaterThan(at('message_out')[0]!);
    expect(at('success')[0]!).toBeLessThanOrEqual(10.5);
  }, 60_000);
});
