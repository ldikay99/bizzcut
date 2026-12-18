// Font params (Phase 9): refs and their labels, the catalogue search rules, the picker's debounced search, and the
// mock API's font routes.
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  categoryOf, checkFontFile, filterFonts, fontLabel, fontNameOf, fontQueryString, formatFontRef, nearestStyle, parseFontRef, sampleFor, scriptSubset,
} from '../src/api/fontRef';
import { asFontList } from '../src/api/http';
import type { Api } from '../src/api/api';
import type { FontFamily, FontList, FontQuery } from '../src/api/types';
import { FontSearcher, isFontsEvent, type SearchState } from '../src/state/fonts';
import { fontCatalog } from '../src/mock/fixtures/fonts';

const BASE = ['bold', 'anton', 'serif', 'ui', 'uib', 'mont', 'montb', 'didone', 'didoneb', 'hand', 'mono'];

describe('font refs', () => {
  it('parses the three kinds of value', () => {
    expect(parseFontRef('montb', BASE)).toEqual({ kind: 'bundled', key: 'montb' });
    expect(parseFontRef('archivo')).toEqual({ kind: 'bundled', key: 'archivo' });
    // a quick pick this editor does not know is still bundled when the effect lists it
    expect(parseFontRef('newkind', ['newkind'])).toEqual({ kind: 'bundled', key: 'newkind' });
    expect(parseFontRef('user:Mi Fuente')).toEqual({ kind: 'user', name: 'Mi Fuente' });
    expect(parseFontRef('Roboto')).toEqual({ kind: 'family', family: 'Roboto', weight: 400, italic: false });
    expect(parseFontRef('Roboto:700')).toEqual({ kind: 'family', family: 'Roboto', weight: 700, italic: false });
    expect(parseFontRef('Playfair Display:700i')).toEqual({ kind: 'family', family: 'Playfair Display', weight: 700, italic: true });
    expect(parseFontRef('Lora:i')).toEqual({ kind: 'family', family: 'Lora', weight: 400, italic: true });
    expect(parseFontRef('Noto Sans JP')).toMatchObject({ kind: 'family', family: 'Noto Sans JP' });
    expect(parseFontRef('')).toEqual({ kind: 'none' });
    expect(parseFontRef(undefined)).toEqual({ kind: 'none' });
  });

  it('formats a family and style back into a ref', () => {
    expect(formatFontRef('Roboto')).toBe('Roboto');
    expect(formatFontRef('Roboto', 700)).toBe('Roboto:700');
    expect(formatFontRef('Playfair Display', 700, true)).toBe('Playfair Display:700i');
    expect(formatFontRef('Lora', 400, true)).toBe('Lora:400i');
    for (const r of ['Roboto', 'Roboto:700', 'Playfair Display:700i', 'Lora:400i']) {
      const p = parseFontRef(r);
      expect(p.kind === 'family' && formatFontRef(p.family, p.weight, p.italic)).toBe(r);
    }
  });

  it('labels values the way the picker shows them', () => {
    expect(fontLabel('Playfair Display:700i')).toBe('Playfair Display 700 italic');
    expect(fontLabel('Roboto')).toBe('Roboto');
    expect(fontLabel('Lora:400i')).toBe('Lora italic');
    expect(fontLabel('user:Mi Fuente')).toBe('Mi Fuente (yours)');
    expect(fontLabel('montb')).toBe('Geometric');
    expect(fontLabel('anton')).toBe('Condensed');
    expect(fontLabel('inter')).toBe('UI Sans');
    expect(fontLabel('ui')).toBe('UI Sans');
    expect(fontLabel('archivo')).toBe('Grotesque');
    expect(fontLabel('bold')).toBe('Grotesque');
    expect(fontLabel('serif')).toBe('Serif');
    expect(fontLabel('didone')).toBe('Didone');
    expect(fontLabel('hand')).toBe('Handwriting');
    expect(fontLabel('mono')).toBe('Mono');
    expect(fontLabel('mont')).toBe('Montserrat');
    expect(fontLabel('')).toBe('');
  });

  it('finds the nearest style a family has', () => {
    const lato = { weights: [100, 300, 400, 700, 900], italics: [100, 300, 400, 700, 900] };
    expect(nearestStyle(lato, 700, true)).toEqual({ weight: 700, italic: true });
    expect(nearestStyle(lato, 800)).toEqual({ weight: 700, italic: false });
    expect(nearestStyle({ weights: [400], italics: [] }, 800, true)).toEqual({ weight: 400, italic: false });
    expect(nearestStyle({ weights: [400, 700], italics: [400] }, 700, true)).toEqual({ weight: 400, italic: true });
  });
});

describe('catalogue search rules', () => {
  it('accepts script aliases and category names', () => {
    expect(scriptSubset('russian')).toBe('cyrillic');
    expect(scriptSubset('Hindi')).toBe('devanagari');
    expect(scriptSubset('chinese')).toBe('chinese-simplified');
    expect(scriptSubset('arabic')).toBe('arabic');
    expect(scriptSubset('klingon')).toBe('klingon');
    expect(categoryOf('mono')).toBe('Monospace');
    expect(categoryOf('sans')).toBe('Sans Serif');
    expect(categoryOf('Serif')).toBe('Serif');
  });

  it('filters by name, category, script, weight and italic; exact names first', () => {
    const r = filterFonts(fontCatalog, { q: 'noto sans' });
    expect(r.families.every((f) => f.family.toLowerCase().includes('noto sans'))).toBe(true);
    expect(r.families[0].family).toBe('Noto Sans');
    expect(filterFonts(fontCatalog, { script: 'arabic' }).families.map((f) => f.family)).toContain('Noto Sans Arabic');
    expect(filterFonts(fontCatalog, { script: 'hindi' }).families.every((f) => f.scripts.includes('devanagari'))).toBe(true);
    expect(filterFonts(fontCatalog, { category: 'mono' }).families.every((f) => f.category === 'Monospace')).toBe(true);
    expect(filterFonts(fontCatalog, { category: 'handwriting', q: 'lob' }).total).toBe(0);
    expect(filterFonts(fontCatalog, { q: 'lob' }).families[0].family).toBe('Lobster');
    expect(filterFonts(fontCatalog, { weight: 900 }).families.every((f) => f.weights.includes(900))).toBe(true);
    expect(filterFonts(fontCatalog, { italic: true }).families.every((f) => f.italics.length > 0)).toBe(true);
    const all = filterFonts(fontCatalog, { limit: 1000 });
    expect(all.total).toBe(fontCatalog.length);
    // paging
    const p2 = filterFonts(fontCatalog, { limit: 10, offset: 10 });
    expect(p2.families).toEqual(all.families.slice(10, 20));
    expect(p2.total).toBe(all.total);
  });

  it('builds the query string and reads the answer', () => {
    expect(fontQueryString({})).toBe('');
    expect(fontQueryString({ q: ' Playfair ', category: 'serif', script: 'cyrillic', limit: 60, offset: 120 })).toBe('?q=Playfair&category=serif&script=cyrillic&limit=60&offset=120');
    expect(fontQueryString({ weight: 700, italic: true })).toBe('?weight=700&italic=1');
    expect(asFontList({ total: 1950, families: [{ family: 'Roboto', category: 'Sans Serif' }] })).toEqual({
      total: 1950,
      families: [{ family: 'Roboto', category: 'Sans Serif', scripts: [], styles: [], weights: [400], italics: [] }],
    });
    expect(asFontList([{ family: 'A', scripts: ['latin'], weights: [700], italics: [], styles: ['700'] }]).total).toBe(1);
  });

  it('shows a sample in the script of families that cannot show their name', () => {
    expect(sampleFor({ scripts: ['latin'] })).toBeNull();
    expect(sampleFor({ scripts: ['arabic'] })).toBe('العربية');
    expect(sampleFor({ scripts: ['latin', 'cyrillic'] }, 'russian')).toBe('Кириллица');
  });

  it('checks font files before uploading them', () => {
    expect(checkFontFile('Mi Fuente.ttf', 1000)).toBeNull();
    expect(checkFontFile('a.WOFF2', 1000)).toBeNull();
    expect(checkFontFile('a.zip', 1000)).toMatch(/not a font/);
    expect(checkFontFile('a.otf', 21 * 1024 * 1024)).toMatch(/20 MB/);
    expect(checkFontFile('a.otf', 0)).toMatch(/empty/);
    expect(fontNameOf('C:/fonts/Mi Fuente-Bold.otf')).toBe('Mi Fuente-Bold');
  });
});

describe('the picker search', () => {
  afterEach(() => vi.useRealTimers());

  const fam = (family: string): FontFamily => ({ family, category: 'Sans Serif', scripts: ['latin'], styles: ['400'], weights: [400], italics: [] });
  function harness(pageTotal = 3) {
    const calls: FontQuery[] = [];
    const aborted: FontQuery[] = [];
    const states: SearchState[] = [];
    const fetcher = (q: FontQuery, signal: AbortSignal): Promise<FontList> => {
      calls.push(q);
      signal.addEventListener('abort', () => aborted.push(q));
      const off = q.offset ?? 0;
      const n = Math.min(q.limit ?? 2, pageTotal - off);
      return Promise.resolve({ total: pageTotal, families: Array.from({ length: Math.max(0, n) }, (_, i) => fam(`${q.q ?? 'F'}${off + i}`)) });
    };
    const s = new FontSearcher(fetcher, (st) => states.push(st), { delay: 250, page: 2, cache: new Map() });
    return { s, calls, aborted, states };
  }

  it('waits for typing to pause before asking, once', async () => {
    vi.useFakeTimers();
    const { s, calls } = harness();
    s.set({ q: 'r' });
    s.set({ q: 'ro' });
    vi.advanceTimersByTime(200);
    s.set({ q: 'rob' });
    vi.advanceTimersByTime(200);
    expect(calls).toHaveLength(0);
    expect(s.state.loading).toBe(true);
    expect(s.state.filters.q).toBe('rob');
    vi.advanceTimersByTime(60);
    expect(calls).toEqual([{ q: 'rob', category: undefined, script: undefined, limit: 2, offset: 0 }]);
    await vi.runAllTimersAsync();
    expect(s.state.families.map((f) => f.family)).toEqual(['rob0', 'rob1']);
    expect(s.state.loading).toBe(false);
  });

  it('asks at once when a filter changes, and pages', async () => {
    vi.useFakeTimers();
    const { s, calls } = harness();
    s.set({ script: 'arabic' });
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ script: 'arabic', offset: 0 });
    await vi.runAllTimersAsync();
    s.more();
    expect(calls[1]).toMatchObject({ script: 'arabic', offset: 2 });
    await vi.runAllTimersAsync();
    expect(s.state.families).toHaveLength(3);
    s.more(); // all there: no request
    expect(calls).toHaveLength(2);
  });

  it('a newer search aborts the older one, and a search done before comes from the cache', async () => {
    vi.useFakeTimers();
    const { s, calls, aborted } = harness();
    s.set({ category: 'serif' });
    s.set({ category: 'mono' });
    expect(aborted).toEqual([calls[0]]);
    await vi.runAllTimersAsync();
    expect(s.state.filters.category).toBe('mono');
    s.set({ category: 'serif' });
    await vi.runAllTimersAsync();
    s.set({ category: 'mono' });
    expect(calls).toHaveLength(3);
    expect(s.state.loading).toBe(false);
    s.dispose();
  });

  it('knows the events that change the project fonts', () => {
    expect(isFontsEvent({ type: 'fonts', id: 'p1' }, 'p1')).toBe(true);
    expect(isFontsEvent({ type: 'assets', id: 'p1' }, 'p1')).toBe(true);
    expect(isFontsEvent({ type: 'project', id: 'p1', changed: 'fonts' }, 'p1')).toBe(true);
    expect(isFontsEvent({ type: 'fonts', id: 'p2' }, 'p1')).toBe(false);
    expect(isFontsEvent({ type: 'project', id: 'p1' }, 'p1')).toBe(false);
  });
});

describe('mock API font routes', () => {
  let mock: Api;
  beforeAll(async () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, String(v)),
      removeItem: (k: string) => void store.delete(k),
    });
    vi.stubGlobal('window', globalThis);
    const { createMockApi } = await import('../src/mock/mockApi');
    mock = createMockApi();
  });

  it('searches the sample catalogue', async () => {
    const r = await mock.fonts({ q: 'noto sans', script: 'japanese' });
    expect(r.families.map((f) => f.family)).toEqual(['Noto Sans JP']);
    const page = await mock.fonts({ limit: 5, offset: 0 });
    expect(page.families).toHaveLength(5);
    expect(page.total).toBeGreaterThanOrEqual(40);
    expect(await mock.fontFile('Roboto:700')).toBeNull();
  });

  it('uploads, lists, serves and deletes project fonts', async () => {
    const events: unknown[] = [];
    const off = mock.events.subscribe((e) => events.push(e));
    const file = new Blob([new Uint8Array(2048)]);
    const progress: number[] = [];
    const f = await mock.uploadFont('bruto-proxy', file, 'Mi Fuente-BoldItalic.ttf', (l) => progress.push(l));
    expect(f).toMatchObject({ name: 'Mi Fuente-BoldItalic', family: 'Mi Fuente', weight: 700, italic: true, bytes: 2048 });
    expect(progress[progress.length - 1]).toBe(2048);
    expect((await mock.projectFonts('bruto-proxy')).map((x) => x.name)).toEqual(['Mi Fuente-BoldItalic']);
    const served = await mock.fontFile('user:Mi Fuente-BoldItalic', 'bruto-proxy');
    expect(served?.data.byteLength).toBe(2048);
    await expect(mock.uploadFont('bruto-proxy', file, 'notes.txt', () => {})).rejects.toThrow(/not a font/);
    await mock.deleteFont('bruto-proxy', 'Mi Fuente-BoldItalic');
    expect(await mock.projectFonts('bruto-proxy')).toEqual([]);
    await expect(mock.deleteFont('bruto-proxy', 'nope')).rejects.toThrow();
    await new Promise((r) => setTimeout(r, 50));
    expect(events.filter((e) => (e as { type: string }).type === 'fonts')).toHaveLength(2);
    off();
  });
});
