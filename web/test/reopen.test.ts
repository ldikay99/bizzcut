// What the editor keeps when a project is left and opened again (scripts/reopen-check.mjs measures it in Chrome):
// the parsed preview meta (same object while the server's validator is the same, a new one when it changed), matte
// atlas URLs that carry the matte version, filmstrip frames kept in the Cache API only for versioned videos, the
// player's main video element, and the library thumbnails waiting for the player's frame (never for ever).
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cachedMeta, clearMetaCache, loadMeta } from '../src/preview/media';
import { COOLDOWN_MS, MAX_HOLD_MS, holdThumbs, releaseThumbs, thumbsHeld } from '../src/preview/priority';
import type { ThumbStore } from '../src/lib/thumbnails';
import { frameBlob, setThumbStore, thumbKey } from '../src/lib/thumbnails';
import { KEEP_MS, keepVideo, takeKeptVideo } from '../src/components/player/KeptVideo';

const META = { W: 540, H: 960, fps: 30, n: 2, src: [540, 960], face: [0.5, 0.4, 0.2, 0.5, 0.4, 0.2], has_face: [1, 1], cuts: [1], matte: { chunk: 90, chunks: [0], shape: [512, 288], cols: 10 }, grade: null };

function serve(answers: { etag: string; matte: string; body?: unknown }[]) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (u: string) => {
    calls.push(String(u));
    const a = answers.length > 1 ? answers.shift()! : answers[0]!;
    return new Response(JSON.stringify(a.body ?? META), { status: 200, headers: { etag: a.etag, 'x-reel-matte': a.matte } });
  });
  return calls;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  clearMetaCache();
});

describe('the preview meta across players', () => {
  it('kept parsed: the same object while the validator is the same, a new one when the cut / tracking changed', async () => {
    serve([{ etag: '"a-1"', matte: 'v1' }]);
    expect(cachedMeta('', 'p', 'creator')).toBeNull();
    const m1 = await loadMeta('', 'p', 'creator');
    expect(m1.matte.v).toBe('v1');
    expect(cachedMeta('', 'p', 'creator')).toBe(m1);
    // a few seconds later (another player): the server says the same -> the very same object, nothing re-parsed
    clearMetaFetchWindow();
    const m2 = await loadMeta('', 'p', 'creator');
    expect(m2).toBe(m1);
    // re-cut: another validator and matte version -> parsed again, the new one is kept
    serve([{ etag: '"b-2"', matte: 'v2', body: { ...META, n: 1, face: [0.1, 0.2, 0.3], has_face: [0], cuts: [] } }]);
    clearMetaFetchWindow();
    const m3 = await loadMeta('', 'p', 'creator');
    expect(m3).not.toBe(m1);
    expect(m3.n).toBe(1);
    expect(m3.matte.v).toBe('v2');
    expect(cachedMeta('', 'p', 'creator')).toBe(m3);
    // other projects / looks are their own entries
    expect(cachedMeta('', 'q', 'creator')).toBeNull();
    expect(cachedMeta('', 'p', 'cinematic')).toBeNull();
  });

  it('a server without validators: nothing kept (no risk of an old meta)', async () => {
    serve([{ etag: '', matte: '' }]);
    await loadMeta('', 'p', 'creator');
    expect(cachedMeta('', 'p', 'creator')).toBeNull();
  });
});

/** loadMeta shares one request for 4 s (the player, the compositor and the library ask at once): step past it */
function clearMetaFetchWindow() {
  const now = performance.now();
  vi.spyOn(performance, 'now').mockReturnValue(now + 5000);
}

describe('filmstrip frames kept in the browser', () => {
  it('only for a video URL that names its version (the token is not part of the key)', () => {
    const k = thumbKey('http://h/media/p/cut.mp4?v=123&token=secret', 1.234, 64)!;
    expect(k).toContain('/__reel/thumb?');
    expect(decodeURIComponent(k)).toContain('/media/p/cut.mp4?v=123');
    expect(k).not.toContain('secret');
    expect(k).toContain('t=1.23');
    // another cut (new ?v=) is another key: an old frame never shows for a new cut
    expect(thumbKey('http://h/media/p/cut.mp4?v=124', 1.234, 64)).not.toBe(k);
    expect(thumbKey('http://h/media/p/cut.mp4', 1, 64)).toBeNull();
    expect(thumbKey('blob:http://h/1?v=1', 1, 64)).toBeNull();
    // other image types are other entries
    expect(thumbKey('http://h/media/p/cut.mp4?v=123', 1.234, 64, 'image/webp')).not.toBe(k);
  });

  it('a kept frame comes from the store without opening the video', async () => {
    const m = new Map<string, Response>();
    const store: ThumbStore = {
      match: async (u) => m.get(u)?.clone(),
      put: async (u, r) => void m.set(u, r),
      delete: async (u) => m.delete(u),
      keys: async () => [...m.keys()].map((url) => ({ url })),
    };
    setThumbStore(async () => store);
    const src = 'http://h/media/p/cut.mp4?v=9';
    m.set(thumbKey(src, 2, 64)!, new Response(new Blob(['jpeg'], { type: 'image/jpeg' })));
    const b = await frameBlob(src, 2, 64);
    expect(b).not.toBeNull();
    expect(await b!.text()).toBe('jpeg');
    setThumbStore(null);
  });
});

describe('library thumbnails wait for the player frame', () => {
  it('held while the frame is incomplete, released by a complete one, never longer than MAX_HOLD_MS', () => {
    releaseThumbs();
    expect(thumbsHeld(0)).toBe(0);
    holdThumbs(1500, 1000);
    expect(thumbsHeld(1000)).toBe(1500);
    releaseThumbs();
    expect(thumbsHeld(1000)).toBe(0);
    // a frame that keeps waiting extends the hold, up to the cap from its start; then the thumbnails draw for a while
    for (let t = 2000; t < 2000 + MAX_HOLD_MS; t += 100) holdThumbs(400, t);
    expect(thumbsHeld(2000 + MAX_HOLD_MS - 100)).toBe(100);
    expect(thumbsHeld(2000 + MAX_HOLD_MS)).toBe(0);
    const end = 2000 + MAX_HOLD_MS;
    for (let t = end; t < end + COOLDOWN_MS; t += 100) {
      holdThumbs(400, t);
      expect(thumbsHeld(t)).toBe(0);
    }
    // after the pause a waiting frame may hold them again
    holdThumbs(400, end + COOLDOWN_MS + 1);
    expect(thumbsHeld(end + COOLDOWN_MS + 1)).toBe(400);
    releaseThumbs();
  });
});

/** a <video> stand-in */
class Vid {
  error: unknown = null;
  paused = false;
  src = 'x';
  loads = 0;
  pause() {
    this.paused = true;
  }
  removeAttribute(k: string) {
    if (k === 'src') this.src = '';
  }
  load() {
    this.loads++;
  }
}

describe("the player's main video across players", () => {
  it('kept for the same URL, released for another URL or after KEEP_MS', () => {
    vi.useFakeTimers();
    const a = new Vid();
    keepVideo('/media/p/cut.mp4?v=1', a as unknown as HTMLVideoElement);
    expect(a.paused).toBe(true);
    expect(takeKeptVideo('/media/p/cut.mp4?v=1')).toBe(a);
    // taken: nothing kept anymore
    expect(takeKeptVideo('/media/p/cut.mp4?v=1')).toBeNull();
    // a new cut (new URL) never gets the old element; the old one is let go
    keepVideo('/media/p/cut.mp4?v=1', a as unknown as HTMLVideoElement);
    expect(takeKeptVideo('/media/p/cut.mp4?v=2')).toBeNull();
    expect(a.src).toBe('');
    // not taken in time: let go
    const b = new Vid();
    keepVideo('/media/p/cut.mp4?v=2', b as unknown as HTMLVideoElement);
    vi.advanceTimersByTime(KEEP_MS + 1);
    expect(b.src).toBe('');
    expect(takeKeptVideo('/media/p/cut.mp4?v=2')).toBeNull();
    // one that failed is not handed out
    const c = new Vid();
    keepVideo('/media/p/cut.mp4?v=3', c as unknown as HTMLVideoElement);
    c.error = { code: 4 };
    expect(takeKeptVideo('/media/p/cut.mp4?v=3')).toBeNull();
  });
});
