// The Brand panel's model (web/src/model/brand.ts) and its API calls: hex normalising, the contrast check next to the
// swatches, one PATCH per change, the logo choices from the media bin, the "brand" event, and the HTTP routes it calls.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createHttpApi } from '../src/api/http';
import type { Asset } from '../src/api/types';
import { brandHex, brandInitials, contrastRatio, fieldPatch, isBrandEvent, logoChoices, paletteIssues, splitList } from '../src/model/brand';

describe('brand panel model', () => {
  it('normalises colours to #RRGGBB and refuses the rest', () => {
    expect(brandHex('#fb0')).toBe('#FFBB00');
    expect(brandHex('1f6feb')).toBe('#1F6FEB');
    expect(brandHex('#1F6FEB80')).toBeNull();
    expect(brandHex('blue')).toBeNull();
    expect(brandHex(undefined)).toBeNull();
  });

  it('flags a palette that is hard to read, like the server does', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBe(21);
    expect(paletteIssues({ text: '#FFFFFF', background: '#0B1220', primary: '#1F6FEB' })).toEqual([]);
    const bad = paletteIssues({ text: '#1A2333', background: '#0B1220', accent: '#101A2C' });
    expect(bad.map((i) => i.key)).toEqual(['text', 'accent']);
    expect(bad[0]!.min).toBe(4.5);
    expect(paletteIssues({ text: '#000000' })).toEqual([]);
  });

  it('sends one key per change; empty removes it', () => {
    expect(fieldPatch('palette', 'primary', '#1F6FEB')).toEqual({ palette: { primary: '#1F6FEB' } });
    expect(fieldPatch('palette', 'primary', null)).toEqual({ palette: { primary: null } });
    expect(fieldPatch('fonts', 'display', 'Montserrat:800')).toEqual({ fonts: { display: 'Montserrat:800' } });
    expect(fieldPatch(null, 'name', '')).toEqual({ name: null });
    expect(fieldPatch(null, 'tone', splitList('warm, direct, warm'))).toEqual({ tone: ['warm', 'direct'] });
    expect(fieldPatch(null, 'banned', splitList(' '))).toEqual({ banned: null });
  });

  it('offers the images of the media bin as logos, and knows its event', () => {
    const assets: Asset[] = [
      { name: 'logo.png', path: '/p/assets/logo.png', kind: 'image' },
      { name: 'broll.mp4', path: '/p/assets/broll.mp4', kind: 'video' },
      { name: 'mark.svg', path: '/p/assets/mark.svg' },
      { name: 'song.mp3', path: '/p/assets/song.mp3' },
    ];
    expect(logoChoices(assets).map((a) => a.name)).toEqual(['logo.png', 'mark.svg']);
    expect(isBrandEvent({ type: 'brand', id: 'p1', brand: null }, 'p1')).toBe(true);
    expect(isBrandEvent({ type: 'brand', id: 'p2', brand: null }, 'p1')).toBe(false);
    expect(isBrandEvent({ type: 'fonts', id: 'p1' }, 'p1')).toBe(false);
    expect(brandInitials('Casa Lume')).toBe('CL');
    expect(brandInitials('northwind')).toBe('N');
    expect(brandInitials('')).toBe('');
  });
});

describe('brand API calls', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('reads with GET and changes with PATCH on the project route', async () => {
    const calls: { url: string; method: string; body: unknown }[] = [];
    vi.stubGlobal('location', { protocol: 'http:', host: 'localhost' });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined, removeItem: () => undefined });
    vi.stubGlobal('WebSocket', class {
      addEventListener() {}
      close() {}
    });
    vi.stubGlobal('fetch', async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : undefined });
      return new Response(JSON.stringify({ scope: 'project', source: 'project', kit: { name: 'Casa Lume' }, warnings: [], scene_palette: null }), { status: 200, headers: { 'content-type': 'application/json' } });
    });
    const a = createHttpApi('');
    const v = await a.brand!('mi-proyecto-1');
    expect(v.kit?.name).toBe('Casa Lume');
    await a.setBrand!('mi-proyecto-1', { palette: { primary: '#1F6FEB' } });
    expect(calls.map((c) => [c.method, c.url])).toEqual([
      ['GET', '/api/projects/mi-proyecto-1/brand'],
      ['PATCH', '/api/projects/mi-proyecto-1/brand'],
    ]);
    expect(calls[1]!.body).toEqual({ palette: { primary: '#1F6FEB' } });
  });
});
