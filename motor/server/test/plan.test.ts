import { describe, expect, it } from 'vitest';
import { checkPlan, diffSummary, renderPlan } from '../src/services/plan.js';
import type { Catalog } from '../src/types.js';
import { SAMPLE_PLAN } from './helpers.js';

const catalog: Catalog = {
  source: 'engine',
  templates: [],
  effects: [
    { name: 'lean-in', label: 'Lean In', category: 'camera', track: 'camera', desc: '', default_duration: 1, params: [{ key: 'zoom', type: 'float' }] },
    { name: 'orbit', label: 'Orbit', category: 'motion', track: 'overlay', desc: '', default_duration: 3, params: [{ key: 'count', type: 'int' }] },
    { name: 'captions', label: 'Captions', category: 'captions', track: 'captions', desc: '', default_duration: 3, params: [] },
    { name: 'whip', label: 'Whip', category: 'transition', track: 'transitions', desc: '', default_duration: 0.25, params: [] },
    { name: 'profile-wall', label: 'Profile Wall', category: 'social', track: 'overlay', desc: '', default_duration: 3, params: [{ key: 'label', type: 'text' }] },
  ],
};

describe('checkPlan', () => {
  it('checks the framing of the base video', () => {
    expect(checkPlan({ framing: { zoom: 1.2, x: 0.05, y: -0.02 }, effects: [] }).plan?.framing).toEqual({ zoom: 1.2, x: 0.05, y: -0.02 });
    expect(checkPlan({ framing: null, effects: [] }).plan).not.toHaveProperty('framing');
    expect(checkPlan({ framing: { zoom: 20 }, effects: [] }).ok).toBe(false);
    expect(checkPlan({ framing: 'big', effects: [] }).ok).toBe(false);
  });
  it('assigns unique ids, a version and default lanes; keeps unknown params and keys', () => {
    const r = checkPlan(SAMPLE_PLAN, { catalog });
    expect(r.ok).toBe(true);
    const plan = r.plan!;
    expect(plan.version).toBe(2);
    expect(plan.custom_key).toEqual({ keep: true });
    const ids = plan.effects.map((c) => c.id);
    expect(new Set(ids).size).toBe(4);
    ids.forEach((id) => expect(id).toMatch(/^c_[0-9a-f]{4,}$/));
    expect(plan.effects.map((c) => c.track)).toEqual(['camera', 'overlay', 'captions', 'transitions']);
    expect(plan.effects[1]).toMatchObject({ images: '@7.6|@12.4', count: '6' });
    expect(Object.keys(plan.effects[0]!)[0]).toBe('id');
    expect(r.assigned).toHaveLength(4);
  });

  it('keeps existing ids and replaces duplicates', () => {
    const r = checkPlan({ effects: [{ id: 'c_aaaa', fx: 'orbit', start: 0, end: 1 }, { id: 'c_aaaa', fx: 'orbit', start: 1, end: 2 }] });
    expect(r.ok).toBe(true);
    expect(r.plan!.effects[0]!.id).toBe('c_aaaa');
    expect(r.plan!.effects[1]!.id).not.toBe('c_aaaa');
    expect(r.warnings.some((w) => w.msg.includes('duplicate'))).toBe(true);
  });

  it('derived ids are deterministic (read-only views agree between reads)', () => {
    const a = checkPlan(SAMPLE_PLAN, { ids: 'derived' }).plan!;
    const b = checkPlan(SAMPLE_PLAN, { ids: 'derived' }).plan!;
    expect(a.effects.map((c) => c.id)).toEqual(b.effects.map((c) => c.id));
  });

  it('coerces numeric strings for times and rounds to ms', () => {
    const r = checkPlan({ effects: [{ fx: 'orbit', start: '1.23456', end: '2' }] });
    expect(r.ok).toBe(true);
    expect(r.plan!.effects[0]).toMatchObject({ start: 1.235, end: 2 });
  });

  it('accepts a bare effect list', () => {
    const r = checkPlan([{ fx: 'orbit', start: 0, end: 1 }]);
    expect(r.ok).toBe(true);
    expect(r.plan!.effects).toHaveLength(1);
  });

  it('rejects broken clips with readable paths', () => {
    const r = checkPlan({ effects: [{ start: 0, end: 1 }, { fx: 'orbit', start: 2, end: 1 }, { fx: 'orbit', start: 'x', end: 1 }, 'nope'] });
    expect(r.ok).toBe(false);
    const paths = r.errors.map((e) => e.path);
    expect(paths).toContain('effects[0].fx');
    expect(paths).toContain('effects[1].end');
    expect(paths).toContain('effects[2].start');
    expect(paths).toContain('effects[3]');
  });

  it('validates settings', () => {
    expect(checkPlan({ effects: [], loudness: 'quiet' }).ok).toBe(false);
    expect(checkPlan({ effects: [], loudness: -14 }).ok).toBe(true);
    expect(checkPlan({ effects: [], ceiling: 2 }).ok).toBe(false);
    expect(checkPlan({ effects: [], sfx: 'yes' }).ok).toBe(false);
    expect(checkPlan({ effects: [], music: { under_voice: 9 } }).ok).toBe(false);
    const m = checkPlan({ effects: [], music: null });
    expect(m.ok).toBe(true);
    expect('music' in m.plan!).toBe(false);
    expect(checkPlan({ effects: [], grade: 'teal' }).warnings).toHaveLength(1);
    expect(checkPlan('plan').ok).toBe(false);
    expect(checkPlan({ effects: {} }).ok).toBe(false);
  });

  it('warns about effects missing from the catalog', () => {
    const r = checkPlan({ effects: [{ fx: 'mystery', start: 0, end: 1 }] }, { catalog });
    expect(r.ok).toBe(true);
    expect(r.warnings[0]!.msg).toContain('not in the catalog');
  });
});

describe('clip keys', () => {
  it('keeps id, track, enabled, _ UI keys and params as written; label is an ordinary param', () => {
    const r = checkPlan(
      { effects: [{ id: 'c_1', track: 'overlay', fx: 'profile-wall', start: 0, end: 1, enabled: '0', _label: 'Wall', _color: '#f00', label: 'views', count: '6' }] },
      { catalog },
    );
    expect(r.ok).toBe(true);
    expect(r.plan!.effects[0]).toEqual({ id: 'c_1', track: 'overlay', fx: 'profile-wall', start: 0, end: 1, enabled: '0', _label: 'Wall', _color: '#f00', label: 'views', count: '6' });
  });

  it('writes boolean params as "1"/"0" and validates enabled and _label', () => {
    const r = checkPlan({ effects: [{ fx: 'orbit', start: 0, end: 1, live: true, loop: false, enabled: true }] });
    expect(r.plan!.effects[0]).toMatchObject({ live: '1', loop: '0', enabled: true });
    expect(checkPlan({ effects: [{ fx: 'orbit', start: 0, end: 1, enabled: 'maybe' }] }).ok).toBe(false);
    expect(checkPlan({ effects: [{ fx: 'orbit', start: 0, end: 1, _label: 5 }] }).ok).toBe(false);
  });
});

describe('renderPlan', () => {
  it('drops disabled clips (false or "0") and passes everything else through in plan order', () => {
    const plan = checkPlan(
      {
        effects: [
          { fx: 'whip', start: 6.69, end: 6.91 },
          { fx: 'orbit', start: 4, end: 5, _label: 'Hook' },
          { fx: 'captions', start: 1, end: 3, enabled: true },
          { fx: 'orbit', start: 0, end: 3, enabled: false },
          { fx: 'lean-in', start: 5.9, end: 6.8, enabled: '0' },
          { fx: 'profile-wall', start: 8, end: 9, label: 'views', enabled: '1' },
        ],
      },
      { catalog },
    ).plan!;
    const r = renderPlan(plan);
    expect(r.effects.map((c) => `${c.fx}@${c.start}`)).toEqual(['whip@6.69', 'orbit@4', 'captions@1', 'profile-wall@8']);
    expect(r.effects[1]!._label).toBe('Hook');
    expect(r.effects[3]!.label).toBe('views');
    expect(r.grade).toBe(plan.grade);
  });
});

describe('diffSummary', () => {
  it('describes changes', () => {
    const a = checkPlan(SAMPLE_PLAN).plan!;
    const b = structuredClone(a);
    b.effects[0]!.start = 1;
    b.effects.pop();
    b.grade = 'cinematic';
    const s = diffSummary(a, b);
    expect(s).toContain('-1 whip');
    expect(s).toContain('moved 1');
    expect(s).toContain('settings: grade');
  });
});
