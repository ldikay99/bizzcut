import { describe, expect, it, vi } from 'vitest';
import { localMediaUrl, onLocalMedia } from '../src/lib/mediaCache';

describe('media cache (the light playback copy plays from memory)', () => {
  it('leaves other URLs alone and swaps a light copy once it is downloaded', async () => {
    vi.useFakeTimers();
    expect(localMediaUrl('/media/p/cut.mp4?v=1')).toBe('/media/p/cut.mp4?v=1');
    expect(localMediaUrl(null)).toBeNull();
    const fetchMock = vi.fn(async () => new Response(new Uint8Array(1000), { status: 200, headers: { 'content-length': '1000' } }));
    vi.stubGlobal('fetch', fetchMock);
    const created = vi.fn(() => 'blob:local-1');
    (URL as unknown as { createObjectURL: unknown }).createObjectURL = created;
    const done = new Promise<void>((res) => onLocalMedia(res));
    const url = '/media/p/cut.light.mp4?v=2';
    expect(localMediaUrl(url)).toBe(url);
    expect(localMediaUrl(url)).toBe(url);
    expect(fetchMock).toHaveBeenCalledTimes(0);
    await vi.advanceTimersByTimeAsync(3000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
    await done;
    expect(localMediaUrl(url)).toBe('blob:local-1');
    vi.unstubAllGlobals();
  });
});
