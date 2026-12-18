import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Api } from '../src/api/api';
import type { UploadStatus } from '../src/api/types';

// browser globals the upload manager touches (node test environment)
const store = new Map<string, string>();
const win = Object.assign(new EventTarget(), {
  setTimeout: (f: () => void, ms: number) => setTimeout(f, ms) as unknown as number,
  clearTimeout: (t: number) => clearTimeout(t),
  setInterval: (f: () => void, ms: number) => setInterval(f, ms) as unknown as number,
  clearInterval: (t: number) => clearInterval(t),
});
vi.stubGlobal('window', win);
vi.stubGlobal('localStorage', {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
});
vi.stubGlobal('navigator', { onLine: true });

const MB = 1024 * 1024;

interface Server {
  offsets: Map<string, number>;
  chunks: [number, number][];
  failNext: number;
}

function fakeApi(srv: Server): Partial<Api> {
  return {
    async uploadCreate() {
      const id = `s${srv.offsets.size + 1}`;
      srv.offsets.set(id, 0);
      return { id, offset: 0 };
    },
    async uploadChunk(id, chunk, start, total, onProgress, signal): Promise<UploadStatus> {
      await new Promise((r) => setTimeout(r, 5));
      if (signal.aborted) throw new DOMException('aborted', 'AbortError');
      if (srv.failNext > 0) {
        srv.failNext--;
        throw new TypeError('network error');
      }
      onProgress({ loaded: chunk.size });
      srv.chunks.push([start, start + chunk.size]);
      const off = start + chunk.size;
      srv.offsets.set(id, off);
      return off >= total ? { id, offset: off, complete: true, asset: { name: 'b.png', path: 'assets/b.png' } } : { id, offset: off };
    },
    async uploadOffset(id) {
      return srv.offsets.get(id) ?? null;
    },
    async uploadAbort() {},
    events: { subscribe: () => () => {}, onState: () => () => {}, state: () => 'open' },
  };
}

let U: typeof import('../src/lib/uploads');
let setApi: (a: Api) => void;

beforeAll(async () => {
  U = await import('../src/lib/uploads');
  setApi = (await import('../src/api')).setApi;
});

const until = async (fn: () => boolean, ms = 3000) => {
  const t0 = Date.now();
  while (!fn()) {
    if (Date.now() - t0 > ms) throw new Error('timeout');
    await new Promise((r) => setTimeout(r, 5));
  }
};

const file = (size: number, name = 'b.png') => new File([new Uint8Array(size)], name, { type: 'image/png' });
const item = (key: string) => U.useUploads.getState().items.find((u) => u.key === key)!;

describe('resumable uploads', () => {
  it('sends 8 MB chunks with the right ranges and finishes with the asset', async () => {
    const srv: Server = { offsets: new Map(), chunks: [], failNext: 0 };
    setApi(fakeApi(srv) as Api);
    const [key] = U.addFiles([file(20 * MB)], { purpose: 'asset', project: 'p1' });
    await until(() => item(key).state === 'done');
    expect(srv.chunks).toEqual([
      [0, 8 * MB],
      [8 * MB, 16 * MB],
      [16 * MB, 20 * MB],
    ]);
    expect(item(key).asset?.path).toBe('assets/b.png');
  });

  it('a network drop goes offline, then resumes from the server offset when back online', async () => {
    const srv: Server = { offsets: new Map(), chunks: [], failNext: 0 };
    setApi(fakeApi(srv) as Api);
    const [key] = U.addFiles([file(17 * MB)], { purpose: 'asset', project: 'p1' });
    await until(() => srv.chunks.length === 1);
    srv.failNext = 1;
    await until(() => item(key).state === 'offline');
    expect(item(key).offset).toBe(8 * MB);
    win.dispatchEvent(new Event('online'));
    await until(() => item(key).state === 'done');
    // the first chunk was not sent again
    expect(srv.chunks.map((c) => c[0])).toEqual([0, 8 * MB, 16 * MB]);
  });

  it('pause and resume continue where it stopped; cancel marks it cancelled', async () => {
    const srv: Server = { offsets: new Map(), chunks: [], failNext: 0 };
    setApi(fakeApi(srv) as Api);
    const [key] = U.addFiles([file(30 * MB)], { purpose: 'asset', project: 'p1' });
    await until(() => srv.chunks.length >= 1);
    U.pause(key);
    expect(item(key).state).toBe('paused');
    const sentAtPause = srv.chunks.length;
    await new Promise((r) => setTimeout(r, 30));
    expect(srv.chunks.length).toBeLessThanOrEqual(sentAtPause + 1);
    await U.resume(key);
    await until(() => item(key).state === 'done');
    const starts = srv.chunks.map((c) => c[0]);
    expect(new Set(starts).size).toBe(starts.length); // no chunk sent twice
    expect(starts[starts.length - 1]).toBe(24 * MB);

    const [k2] = U.addFiles([file(30 * MB)], { purpose: 'asset', project: 'p1' });
    await U.cancel(k2);
    expect(item(k2).state).toBe('cancelled');
  });

  it('after a reload unfinished uploads wait for their file, and only the same file is accepted', async () => {
    const srv: Server = { offsets: new Map(), chunks: [], failNext: 0 };
    setApi(fakeApi(srv) as Api);
    const [key] = U.addFiles([file(9 * MB, 'clip.mp4')], { purpose: 'asset', project: 'p1' });
    U.pause(key);
    // simulate the reload: the persisted state comes back as "needs the file"
    const saved = JSON.parse(store.get('reel.uploads.v1')!) as { key: string; state: string }[];
    expect(saved.find((u) => u.key === key)?.state).toBe('paused');
    U.useUploads.setState((s) => ({ items: s.items.map((u) => (u.key === key ? { ...u, state: 'needs-file' } : u)) }));
    expect(U.provideFile(key, file(5 * MB, 'clip.mp4'))).toBe(false);
    expect(U.provideFile(key, file(9 * MB, 'clip.mp4'))).toBe(true);
    await until(() => item(key).state === 'done');
  });

  it('formats sizes, speed and time left', () => {
    expect(U.formatBytes(8 * MB)).toBe('8.0 MB');
    expect(U.formatEta(75)).toBe('1 min 15 s left');
    expect(U.baseName('C:\\Users\\me\\Videos\\take 1.mp4')).toBe('take 1.mp4');
    expect(U.baseName('/media/p/cut.mp4?v=12')).toBe('cut.mp4');
  });
});
