import { spawnSync } from 'node:child_process';
import { promises as fs, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SERVER_DIR } from '../src/config.js';
import { CLIP_COUNT_KEYS, CLIP_SOUND_KEYS, MEDIA_SOUND_KEYS, soundtrackKey, soundView } from '../src/services/soundtrack.js';
import type { SoundtrackEvent } from '../src/services/soundtrack.js';
import { Studio } from '../src/services/studio.js';
import type { Plan, ProjectRef } from '../src/types.js';
import { hasFfmpeg, makeFixture, type Fixture } from './helpers.js';

const REPO = path.resolve(SERVER_DIR, '..');
const base: Plan = {
  version: 2,
  sfx: true,
  music: { file: 'C:/music/a.mp3', under_voice: 9 },
  effects: [
    { id: 't1', fx: 'text', start: 1, end: 3, text: 'Hello', x: 0.5, y: 0.3, color: '#fff', track: 'text' } as never,
    { id: 'w1', fx: 'whip', start: 4, end: 4.3, at: 4.15, dir: 'left', track: 'transitions' } as never,
    { id: 'm1', fx: 'messages', start: 6, end: 8, text: 'a|b|c', track: 'overlay' } as never,
  ],
};
const edit = (f: (p: Plan) => void): Plan => {
  const p = structuredClone(base);
  f(p);
  return p;
};
const clip = (p: Plan, id: string) => p.effects.find((c) => c.id === id) as unknown as Record<string, unknown>;

describe('soundtrack key', () => {
  let fx: Fixture;
  let ref: ProjectRef;
  beforeAll(async () => {
    fx = await makeFixture();
    ref = { id: 'x', dir: fx.dir, source: fx.video, stem: 'clip' };
  });
  afterAll(async () => fx.cleanup());
  const key = (p: Plan) => soundtrackKey({ repoRoot: REPO }, ref, p);

  it('ignores visual edits, follows everything that is heard', async () => {
    const k0 = await key(base);
    // the picture only: same stem
    expect(await key(edit((p) => Object.assign(clip(p, 't1'), { x: 0.2, color: '#f00', text: 'Other words' })))).toBe(k0);
    expect(await key(edit((p) => (p.grade = 'cinematic')))).toBe(k0);
    expect(await key(edit((p) => (clip(p, 'm1').text = 'x|y|z')))).toBe(k0);
    expect(await key(edit((p) => (p.tracks = { text: { name: 'Titles', lock: true } } as never)))).toBe(k0);
    // the sound: a new stem
    const changed = [
      edit((p) => Object.assign(clip(p, 'w1'), { start: 5, end: 5.3, at: 5.15 })),
      edit((p) => (clip(p, 'w1').sfx = 'off')),
      edit((p) => (clip(p, 'w1').sfx_gain = -6)),
      edit((p) => (clip(p, 'm1').text = 'a|b')),
      edit((p) => (clip(p, 'w1').enabled = false)),
      edit((p) => (p.tracks = { transitions: { mute: true } } as never)),
      edit((p) => (p.tracks = { music: { gain_db: -3 } } as never)),
      edit((p) => (p.tracks = { voice: { mute: true } } as never)),
      edit((p) => (p.tracks = { overlay: { solo: true } } as never)),
      edit((p) => (p.music = { file: 'C:/music/b.mp3' })),
      edit((p) => (p.loudness = 'social')),
      edit((p) => (p.sfx = false)),
      edit((p) => p.effects.push({ id: 'v1', fx: 'media', start: 0, end: 2, src: 'assets/a.mp4', volume: -3 } as never)),
    ];
    const keys = await Promise.all(changed.map(key));
    for (const k of keys) expect(k).not.toBe(k0);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('changes when the cut is rebuilt', async () => {
    const k0 = await key(base);
    const later = new Date(Date.now() + 5000);
    await fs.utimes(path.join(fx.dir, 'cut.mp4'), later, later);
    expect(await key(base)).not.toBe(k0);
  });

  it('knows every clip key the engine reads for sound (studio/sfx.py events, studio/media_clip.py)', () => {
    const sfx = readFileSync(path.join(REPO, 'studio', 'sfx.py'), 'utf8');
    const body = sfx.slice(sfx.indexOf('def events(plan)'), sfx.indexOf('def _param'));
    const used = new Set([...body.matchAll(/e(?:\.get\(|\[)'([a-z_0-9]+)'/g)].map((m) => m[1]!));
    const known = new Set<string>([...CLIP_SOUND_KEYS, ...CLIP_COUNT_KEYS]);
    expect([...used].filter((k) => !known.has(k))).toEqual([]);
    const mc = readFileSync(path.join(REPO, 'studio', 'media_clip.py'), 'utf8');
    const audio = ['def file_time', 'def audible', 'def pieces', 'def audio_bed'].map((h) => mc.slice(mc.indexOf(h), mc.indexOf('\ndef ', mc.indexOf(h) + 5))).join('\n');
    const mused = new Set([...audio.matchAll(/[do](?:\.get\(|\[)'([a-z_0-9]+)'/g)].map((m) => m[1]!).filter((k) => !k.startsWith('_')));
    expect([...mused].filter((k) => !(MEDIA_SOUND_KEYS as readonly string[]).includes(k))).toEqual([]);
  });

  it('keeps plan order and row switches in the view', () => {
    const v = soundView(edit((p) => (p.tracks = { overlay: { solo: true, name: 'x' } } as never))) as { rows: unknown[] };
    expect(v.rows).toEqual([['overlay', { solo: true }]]);
  });
});

// the real worker: needs the engine's Python (REEL_PYTHON or the repo venv) and ffmpeg
const PY = process.env.REEL_PYTHON || path.join(REPO, '.venv', process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');
const hasEngine = hasFfmpeg && spawnSync(PY, ['-c', 'import numpy, cv2'], { windowsHide: true }).status === 0;

describe.runIf(hasEngine)('soundtrack worker', () => {
  let fx: Fixture;
  let studio: Studio;
  let id: string;
  const events: SoundtrackEvent[] = [];
  beforeAll(async () => {
    fx = await makeFixture({ plan: { version: 2, sfx: true, effects: [] } });
    // 6 s of a voice-like tone, a picture
    const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'aevalsrc=0.2*sin(2*PI*180*t)*(0.5+0.5*sin(2*PI*3*t)):s=48000:d=6', '-f', 'lavfi', '-i', 'color=c=black:s=64x64:d=6:r=30',
      '-shortest', '-c:v', 'libx264', '-c:a', 'aac', path.join(fx.dir, 'cut.mp4')], { windowsHide: true });
    expect(r.status).toBe(0);
    await fs.rm(path.join(fx.dir, 'cut.timeline.json'), { force: true });
    studio = new Studio({ ...fx.cfg, python: PY, repoRoot: REPO });
    id = (await studio.projects.scan())[0]!.id;
    studio.bus.on((e) => e.type === 'soundtrack' && events.push(e));
  }, 60_000);
  afterAll(async () => {
    await studio.close();
    await fx.cleanup();
  });
  const until = async (f: () => boolean, ms = 120_000) => {
    const t = Date.now();
    while (!f()) {
      if (Date.now() - t > ms) throw new Error('timed out');
      await new Promise((r) => setTimeout(r, 50));
    }
  };

  it('builds in the background, the newest plan wins, a built stem is ready at once', async () => {
    const ref = await studio.projects.resolve(id);
    const p1: Plan = { version: 2, sfx: true, effects: [{ id: 'a', fx: 'whip', start: 1, end: 1.3, at: 1.15, track: 'transitions' } as never] };
    const p2: Plan = { version: 2, sfx: true, effects: [{ id: 'a', fx: 'whip', start: 3, end: 3.3, at: 3.15, track: 'transitions' } as never] };
    const s1 = await studio.soundtracks.request(ref, p1);
    expect(['building', 'queued']).toContain(s1.state);
    const s2 = await studio.soundtracks.request(ref, p2);
    expect(s2.key).not.toBe(s1.key);
    await until(() => events.some((e) => e.key === s2.key && (e.state === 'ready' || e.state === 'error')));
    expect(events.find((e) => e.key === s2.key)?.error).toBeUndefined();
    expect(events.filter((e) => e.key === s1.key && e.state === 'ready')).toEqual([]);
    const again = await studio.soundtracks.request(ref, p2);
    expect(again.state).toBe('ready');
    const man = JSON.parse(await fs.readFile(await studio.soundtracks.file(ref, s2.key, 'manifest.json'), 'utf8')) as { chunks: { file: string }[]; events: [number, string][]; duration: number };
    expect(man.duration).toBeCloseTo(6, 1);
    expect(man.events.map((e) => e[1])).toEqual(['whoosh']);
    expect(man.events[0]![0]).toBeCloseTo(3.15 - 0.42 * 0.6, 3);
    await expect(studio.soundtracks.file(ref, s2.key, man.chunks[0]!.file)).resolves.toMatch(/c_000\.flac$/);
    await expect(studio.soundtracks.file(ref, s2.key, '../plan.json')).rejects.toThrow();
    const bank = await studio.soundtracks.bank([['pop', { f0: 990 }]]);
    expect(Object.keys(bank)).toContain('pop|f0=990');
  }, 180_000);
});
