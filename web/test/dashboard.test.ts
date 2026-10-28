import { describe, expect, it } from 'vitest';
import { asVersionList } from '../src/api/http';
import type { Job, ProjectSummary } from '../src/api/types';
import {
  aspectOf,
  clock,
  filterCounts,
  filterProjects,
  frameAt,
  gridMove,
  jobForProject,
  projectState,
  projectStatus,
  relTime,
  sortProjects,
  uploadsToShow,
  versionChip,
} from '../src/lib/dashboard';
import type { UploadItem } from '../src/lib/uploads';
import { daysLeft, trashContents } from '../src/components/home/TrashDrawer';

const P = (o: Partial<ProjectSummary> & { id: string }): ProjectSummary => ({ name: o.id, ...o });
const job = (o: Partial<Job>): Job => ({ id: 'j1', kind: 'analyze', state: 'running', ...o });
const up = (o: Partial<UploadItem> & { key: string; state: UploadItem['state'] }): UploadItem => ({
  name: `${o.key}.mp4`,
  size: 100,
  type: 'video/mp4',
  lastModified: 0,
  purpose: 'project',
  offset: 0,
  speed: 0,
  eta: null,
  created: 0,
  ...o,
});

describe('card status', () => {
  it('state from the server, else from the cut', () => {
    expect(projectState({ state: 'failed' })).toBe('failed');
    expect(projectState({ hasCut: false })).toBe('incomplete');
    expect(projectState({})).toBe('ready');
  });

  it('processing: live progress and what the engine does', () => {
    const s = projectStatus(P({ id: 'a', state: 'processing' }), job({ progress: { fraction: 0.42, stage: 'analyze', msg: 'transcribing 0:32 of 1:00' } }));
    expect(s).toMatchObject({ state: 'processing', fraction: 0.42, activity: 'Transcribing 0:32 of 1:00', label: 'Transcribing 42%' });
    // no job event yet: the list's job, else a plain "Analyzing"
    expect(projectStatus(P({ id: 'a', state: 'processing', job: { id: 'j', kind: 'cut', state: 'running', progress: 0.5 } }), null)).toMatchObject({ fraction: 0.5, activity: 'Cutting', label: 'Cutting 50%' });
    expect(projectStatus(P({ id: 'a', state: 'processing' }), null)).toMatchObject({ fraction: 0, activity: 'Analyzing', label: 'Analyzing 0%' });
  });

  it('failed and unfinished say why', () => {
    expect(projectStatus(P({ id: 'a', state: 'failed', failedStage: 'cut', error: 'Disk full' }), null)).toMatchObject({ label: 'Failed', title: 'Cut failed', reason: 'Disk full' });
    expect(projectStatus(P({ id: 'a', state: 'failed' }), null)).toMatchObject({ title: 'Analysis failed', reason: 'The analysis did not finish.' });
    expect(projectStatus(P({ id: 'a', state: 'incomplete' }), null)).toMatchObject({ label: 'Not finished', title: 'Analysis not finished' });
  });

  it('the live job of a project: events first, then an upload, then the list', () => {
    const p = P({ id: 'p1', state: 'processing', job: { id: 'j1', kind: 'analyze', state: 'running', progress: 0.1 } });
    const ev = job({ id: 'j1', project: 'p1', progress: 0.6 });
    expect(jobForProject(p, { j1: ev }, [])).toBe(ev);
    const other = job({ id: 'j2', project: 'p1', progress: 0.3 });
    expect(jobForProject(P({ id: 'p1' }), { j2: other }, [])).toBe(other);
    const uj = job({ id: 'j3', project: 'p1', progress: 0.2 });
    expect(jobForProject(P({ id: 'p1' }), {}, [up({ key: 'u', state: 'processing', projectId: 'p1', job: uj })])).toBe(uj);
    expect(jobForProject(p, {}, [])).toMatchObject({ id: 'j1', progress: 0.1 });
    expect(jobForProject(P({ id: 'p2' }), { j2: other }, [])).toBeNull();
  });
});

describe('labels', () => {
  it('aspect of common sizes, near ones included, and orientation', () => {
    expect(aspectOf(1080, 1920)).toMatchObject({ label: '9:16', orientation: 'vertical' });
    expect(aspectOf(464, 832)).toMatchObject({ label: '9:16' });
    expect(aspectOf(1920, 1080)).toMatchObject({ label: '16:9', orientation: 'horizontal' });
    expect(aspectOf(720, 720)).toMatchObject({ label: '1:1', orientation: 'square' });
    expect(aspectOf(1080, 1350)).toMatchObject({ label: '4:5' });
    expect(aspectOf(2560, 1080)?.label).toBe('21:9');
    // uncommon sizes: the ratio against 9 or 16
    expect(aspectOf(2000, 1000)?.label).toBe('18:9');
    expect(aspectOf(500, 1000)?.label).toBe('8:16');
    expect(aspectOf(null, 100)).toBeNull();
    expect(aspectOf(0, 0)).toBeNull();
  });

  it('durations as a clock', () => {
    expect(clock(34.41)).toBe('0:34');
    expect(clock(0.3)).toBe('0:01');
    expect(clock(725)).toBe('12:05');
    expect(clock(3730)).toBe('1:02:10');
    expect(clock(0)).toBe('');
    expect(clock(undefined)).toBe('');
  });

  it('relative times', () => {
    const now = Date.parse('2026-10-28T12:00:00Z');
    expect(relTime('2026-10-28T11:59:30Z', now)).toBe('just now');
    expect(relTime('2026-10-28T11:15:00Z', now)).toBe('45 min ago');
    expect(relTime('2026-10-28T07:00:00Z', now)).toBe('5 h ago');
    expect(relTime('2026-10-25T12:00:00Z', now)).toBe('3 d ago');
    expect(relTime('2026-10-01T12:00:00Z', now)).toBe('Oct 1');
    expect(relTime('2025-03-01T12:00:00Z', now)).toBe('Mar 1, 2025');
    expect(relTime('nope', now)).toBe('');
    expect(relTime(undefined, now)).toBe('');
  });

  it('version chips', () => {
    expect(versionChip({ id: 'b' })).toBe('B');
    expect(versionChip({ id: 'v27' })).toBe('V27');
  });

  it('trash entries', () => {
    const now = Date.parse('2026-10-28T12:00:00Z');
    expect(daysLeft('2026-11-10T12:00:00Z', now)).toBe('removed in 13 days');
    expect(daysLeft('2026-10-29T06:00:00Z', now)).toBe('removed in 1 day');
    expect(daysLeft('2026-10-28T06:00:00Z', now)).toBe('removed soon');
    const items = (k: string[]) => k.map((kind) => ({ kind, from: '', size: 1 }) as never);
    expect(trashContents({ items: items(['project']) })).toBe('project');
    expect(trashContents({ items: items(['project', 'source', 'final', 'export']) })).toBe('project, video, 2 renders');
  });
});

describe('search, filters and sort', () => {
  const list = [
    P({ id: 'a', name: 'kitchen walk', source: 'C:/v/kitchen.mp4', updated: '2026-10-20T00:00:00Z', duration: 40, versions: { active: 'a', items: [{ id: 'a', name: 'Short promo' }] } }),
    P({ id: 'b', name: 'Bathroom 2', updated: '2026-10-27T00:00:00Z', duration: 12, state: 'processing' }),
    P({ id: 'c', name: 'bathroom 10', updated: '2026-10-25T00:00:00Z', state: 'failed' }),
    P({ id: 'd', name: 'roof', updated: '2026-10-26T00:00:00Z', duration: 90, state: 'incomplete' }),
  ];

  it('searches names, source files and version names, every word', () => {
    expect(filterProjects(list, 'kitchen.mp4', 'all').map((p) => p.id)).toEqual(['a']);
    expect(filterProjects(list, 'promo', 'all').map((p) => p.id)).toEqual(['a']);
    expect(filterProjects(list, 'BATH 10', 'all').map((p) => p.id)).toEqual(['c']);
    expect(filterProjects(list, '  ', 'all')).toHaveLength(4);
  });

  it('filters by state with counts that follow the search', () => {
    expect(filterProjects(list, '', 'attention').map((p) => p.id)).toEqual(['c', 'd']);
    expect(filterProjects(list, '', 'progress').map((p) => p.id)).toEqual(['b']);
    expect(filterCounts(list)).toEqual({ all: 4, progress: 1, ready: 1, attention: 2 });
    expect(filterCounts(list, 'bathroom')).toEqual({ all: 2, progress: 1, ready: 0, attention: 1 });
  });

  it('sorts by last edit, natural name order, or length', () => {
    expect(sortProjects(list, 'updated').map((p) => p.id)).toEqual(['b', 'd', 'c', 'a']);
    expect(sortProjects(list, 'name').map((p) => p.id)).toEqual(['b', 'c', 'a', 'd']);
    expect(sortProjects(list, 'duration').map((p) => p.id)).toEqual(['d', 'a', 'b', 'c']);
    // never in place
    expect(list[0].id).toBe('a');
  });
});

describe('uploads in the grid', () => {
  it('an upload keeps its own card until the server lists its project', () => {
    const items = [
      up({ key: 'sending', state: 'uploading' }),
      up({ key: 'paused', state: 'needs-file' }),
      up({ key: 'analysing', state: 'processing', projectId: 'p1' }),
      up({ key: 'analysing-unlisted', state: 'processing', projectId: 'p9' }),
      up({ key: 'done', state: 'done', projectId: 'p2' }),
      up({ key: 'failed-analysis', state: 'error', projectId: 'p3', offset: 100 }),
      up({ key: 'failed-upload', state: 'error' }),
      up({ key: 'cancelled', state: 'cancelled' }),
      up({ key: 'asset', state: 'uploading', purpose: 'asset' }),
    ];
    expect(uploadsToShow(items, new Set(['p1', 'p2', 'p3'])).map((u) => u.key)).toEqual(['sending', 'paused', 'analysing-unlisted', 'failed-upload']);
  });
});

describe('hover strip and keyboard', () => {
  it('maps the pointer to a frame', () => {
    expect(frameAt(0, 200)).toBe(0);
    expect(frameAt(199.9, 200)).toBe(9);
    expect(frameAt(100, 200)).toBe(5);
    expect(frameAt(-5, 200)).toBe(0);
    expect(frameAt(500, 200)).toBe(9);
    expect(frameAt(10, 0)).toBe(0);
  });

  it('arrow keys move in a wrapped grid', () => {
    // 3 columns, 7 cards: rows of 3, 3, 1
    const rects = Array.from({ length: 7 }, (_, i) => ({ left: (i % 3) * 100, top: Math.floor(i / 3) * 200, width: 90 }));
    expect(gridMove(rects, 0, 'ArrowRight')).toBe(1);
    expect(gridMove(rects, 2, 'ArrowRight')).toBe(3);
    expect(gridMove(rects, 0, 'ArrowLeft')).toBe(0);
    expect(gridMove(rects, 1, 'ArrowDown')).toBe(4);
    expect(gridMove(rects, 4, 'ArrowUp')).toBe(1);
    // the short last row: the nearest card below
    expect(gridMove(rects, 5, 'ArrowDown')).toBe(6);
    expect(gridMove(rects, 6, 'ArrowDown')).toBe(6);
    expect(gridMove(rects, 1, 'ArrowUp')).toBe(1);
    expect(gridMove(rects, 4, 'Home')).toBe(0);
    expect(gridMove(rects, 0, 'End')).toBe(6);
    expect(gridMove(rects, 3, 'x')).toBe(3);
    expect(gridMove([], 0, 'ArrowDown')).toBe(-1);
  });
});

describe('versions from the server', () => {
  it('reads the hover strip url', () => {
    const vl = asVersionList({ active: 'a', versions: [{ id: 'a', name: 'A', thumb_url: '/media/p/@thumb/a', sheet_url: '/media/p/@sheet/a?v=1' }, { id: 'b', name: 'B' }] }, true);
    expect(vl?.items[0]).toMatchObject({ thumb: '/media/p/@thumb/a', sheet: '/media/p/@sheet/a?v=1' });
    expect(vl?.items[1].sheet).toBeNull();
  });
});
