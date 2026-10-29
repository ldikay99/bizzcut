import { describe, expect, it } from 'vitest';
import type { Plan } from '../src/api/types';
import type { LiteStore } from '../src/preview/liteClips';
import { BlobUrls, LiteClips, mediaFileUrl, planVideoPaths } from '../src/preview/liteClips';

const BIDFLOW = 'C:/Users/Jonathan Paredes/Documents/OpusVideos/engine-film/out/BidFlow engine - en (vertical).mp4';
const VPS = '/host/extra/OpusVideos/engine-film/out/BidFlow engine - en (vertical).mp4';

describe('media file URLs of the live preview', () => {
  it('a posix absolute path (a Linux server) is a file of the server, not a URL of the page', () => {
    const u = mediaFileUrl('', 'laura-02', VPS)!;
    expect(u.startsWith('/api/projects/laura-02/preview/file?path=')).toBe(true);
    expect(decodeURIComponent(u.split('path=')[1]!)).toBe(VPS);
  });
  it('Windows paths with spaces and parentheses, UNC paths', () => {
    expect(decodeURIComponent(mediaFileUrl('', 'p', BIDFLOW)!.split('path=')[1]!)).toBe(BIDFLOW);
    expect(mediaFileUrl('', 'p', '//nas/share/a.mp4')).toContain('/preview/file?path=');
  });
  it('the server own routes and real URLs are used as they are', () => {
    expect(mediaFileUrl('', 'p', '/api/soundtrack/bank/x.mp3')).toBe('/api/soundtrack/bank/x.mp3');
    expect(mediaFileUrl('http://h:1', 'p', '/media/p/cut.mp4')).toBe('http://h:1/media/p/cut.mp4');
    expect(mediaFileUrl('', 'p', 'https://cdn.example.com/a.mp4')).toBe('https://cdn.example.com/a.mp4');
    expect(mediaFileUrl('', 'p', 'blob:http://x/1')).toBe('blob:http://x/1');
    expect(mediaFileUrl('', null, BIDFLOW)).toBeNull();
  });
});

const plan = (effects: Record<string, unknown>[]) => ({ version: 2, effects }) as unknown as Plan;

describe('the videos a plan plays', () => {
  it('each video once, frames stripped, images / own frames / JSON / disabled clips skipped', () => {
    const p = plan([
      { id: 'b1', fx: 'cutaway', start: 10.7, end: 13.1, images: `${BIDFLOW}@9.0` },
      { id: 'b2', fx: 'cutaway', start: 14.5, end: 17.8, images: `${BIDFLOW}@24.0` },
      { id: 'r', fx: 'refs', start: 0, end: 1, images: '@3.2|C:/pics/a.png|D:/clips/b.mov@2' },
      { id: 'm', fx: 'media', start: 0, end: 1, src: VPS },
      { id: 'c', fx: 'comment-box', start: 0, end: 1, comments: JSON.stringify([{ image: 'D:/x.mp4' }]) },
      { id: 'off', fx: 'cutaway', start: 0, end: 1, enabled: false, images: 'D:/off.mp4@1' },
    ]);
    expect(planVideoPaths(p)).toEqual([VPS, BIDFLOW, 'D:/clips/b.mov'].sort());
  });
});

function fakeStore() {
  const m = new Map<string, Response>();
  const store: LiteStore = {
    match: async (u) => m.get(u)?.clone(),
    put: async (u, r) => void m.set(u, new Response(await r.blob(), { status: 200 })),
    delete: async (u) => m.delete(u),
    keys: async () => [...m.keys()].map((url) => ({ url })),
  };
  return { m, store };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('light copies (LiteClips)', () => {
  it('plays the file until the copy is ready, then the copy kept in the browser; no second download', async () => {
    const answers = [
      { clips: [{ path: BIDFLOW, state: 'building', url: null }] },
      { clips: [{ path: BIDFLOW, state: 'ready', url: '/api/projects/p/preview/clip/0123456789abcdef0123.mp4' }] },
    ];
    const calls: string[] = [];
    const fetcher = (async (u: string) => {
      calls.push(String(u));
      if (String(u).includes('/preview/clips?')) return new Response(JSON.stringify(answers.shift() ?? answers.at(-1)), { status: 200 });
      return new Response(new Uint8Array(1024), { status: 200 });
    }) as unknown as typeof fetch;
    const { m, store } = fakeStore();
    let changes = 0;
    let busy = true;
    const page = new BlobUrls();
    const lc = new LiteClips('', () => changes++, fetcher, async () => store, () => 'blob:copy-1', () => busy, page);
    // short polls in tests (update() starts every round of polls at pollFirst: setting the running interval itself
    // was undone by it, and on a timer as precise as Linux's the copy was asked for again only after the loop gave up)
    lc.pollFirst = 0.01;
    const p = plan([{ id: 'b1', fx: 'cutaway', start: 10.7, end: 13.1, images: `${BIDFLOW}@9.0` }]);
    lc.update('p', p);
    await tick();
    expect(lc.url(BIDFLOW)).toBeNull();
    // ready on the server: played from there while the preview is busy (no background download meanwhile)
    for (let i = 0; i < 100 && !lc.url(BIDFLOW); i++) await new Promise((r) => setTimeout(r, 10));
    expect(lc.url(BIDFLOW)).toBe('/api/projects/p/preview/clip/0123456789abcdef0123.mp4');
    await new Promise((r) => setTimeout(r, 2000));
    expect(calls.filter((u) => u.includes('/preview/clip/'))).toEqual([]);
    busy = false;
    for (let i = 0; i < 400 && lc.url(BIDFLOW) !== 'blob:copy-1'; i++) await new Promise((r) => setTimeout(r, 10));
    expect(lc.url(BIDFLOW)).toBe('blob:copy-1');
    expect(m.has('/api/projects/p/preview/clip/0123456789abcdef0123.mp4')).toBe(true);
    expect(changes).toBeGreaterThanOrEqual(2);
    // the same plan again: nothing asked
    const n = calls.length;
    lc.update('p', p);
    expect(calls.length).toBe(n);
    // same path written with backslashes (Windows) matches
    expect(lc.url(BIDFLOW.replace(/\//g, '\\'))).toBe('blob:copy-1');
    lc.dispose();

    // the editor left and the project opened again in the same tab: the same blob: URL at once, nothing read again
    let reads = 0;
    const counted: LiteStore = { ...store, match: async (u) => (reads++, store.match(u)) };
    const again = new LiteClips('', () => {}, (async () => new Response(JSON.stringify({ clips: [{ path: BIDFLOW, state: 'ready', url: '/api/projects/p/preview/clip/0123456789abcdef0123.mp4' }] }), { status: 200 })) as unknown as typeof fetch, async () => counted, () => 'blob:copy-x', () => false, page);
    again.update('p', p);
    // (in the browser the copies a project played are remembered in localStorage: known before the server answers)
    for (let i = 0; i < 50 && !again.url(BIDFLOW); i++) await new Promise((r) => setTimeout(r, 5));
    expect(again.url(BIDFLOW)).toBe('blob:copy-1');
    await new Promise((r) => setTimeout(r, 50));
    expect(again.url(BIDFLOW)).toBe('blob:copy-1');
    expect(reads).toBe(0);
    again.dispose();

    // a new page (a reload): the copy comes from the browser cache, never downloaded again
    const calls2: string[] = [];
    const lc2 = new LiteClips(
      '',
      () => {},
      (async (u: string) => {
        calls2.push(String(u));
        return new Response(JSON.stringify({ clips: [{ path: BIDFLOW, state: 'ready', url: '/api/projects/p/preview/clip/0123456789abcdef0123.mp4' }] }), { status: 200 });
      }) as unknown as typeof fetch,
      async () => store,
      () => 'blob:copy-2',
      () => false,
      new BlobUrls(),
    );
    lc2.update('p', p);
    for (let i = 0; i < 100 && lc2.url(BIDFLOW) !== 'blob:copy-2'; i++) await new Promise((r) => setTimeout(r, 10));
    expect(lc2.url(BIDFLOW)).toBe('blob:copy-2');
    expect(calls2.filter((u) => u.includes('/preview/clip/'))).toEqual([]);
    lc2.dispose();
  }, 20000);

  it('without the Cache API (plain http on a LAN address) it plays the copy from the server', async () => {
    const lc = new LiteClips(
      'http://srv',
      () => {},
      (async () => new Response(JSON.stringify({ clips: [{ path: VPS, state: 'ready', url: '/api/projects/p/preview/clip/aaaaaaaaaaaaaaaaaaaa.mp4' }] }), { status: 200 })) as unknown as typeof fetch,
      async () => null,
    );
    lc.update('p', plan([{ id: 'm', fx: 'media', start: 0, end: 1, src: VPS }]));
    for (let i = 0; i < 50 && !lc.url(VPS); i++) await new Promise((r) => setTimeout(r, 5));
    expect(lc.url(VPS)).toBe('http://srv/api/projects/p/preview/clip/aaaaaaaaaaaaaaaaaaaa.mp4');
    lc.dispose();
  });

  it('the page keeps a bounded number of copies; the oldest URL is let go', () => {
    const b = new BlobUrls(2);
    b.set('a', 'blob:a');
    b.set('b', 'blob:b');
    expect(b.get('a')).toBe('blob:a');
    b.set('c', 'blob:c');
    // 'b' was the least recently used
    expect(b.get('b')).toBeUndefined();
    expect(b.get('a')).toBe('blob:a');
    expect(b.get('c')).toBe('blob:c');
    expect(b.size).toBe(2);
  });
});
