// Signing the editor in (api/session.ts): a stored token becomes the session cookie and is removed; no URL the editor
// builds carries a token; a file named by its root ("media:/clip.mp4") is read through the project's preview route.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const store = new Map<string, string>();
const localStorageStub = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

describe('editor session', () => {
  let calls: { url: string; init: RequestInit | undefined }[];
  beforeEach(() => {
    store.clear();
    calls = [];
    vi.resetModules();
    vi.stubGlobal('localStorage', localStorageStub);
    vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
      calls.push({ url, init });
      const ok = url.endsWith('/api/session') && JSON.parse(String(init?.body ?? '{}')).token === 'good-token-0123456789';
      return new Response(JSON.stringify(ok ? { signedIn: true } : { error: 'wrong token' }), { status: ok ? 200 : 401 });
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('a stored token is exchanged for the cookie once, then removed from localStorage', async () => {
    store.set('reel.token', 'good-token-0123456789');
    const { sessionReady } = await import('../src/api/session');
    await Promise.all([sessionReady(), sessionReady()]);
    expect(calls.map((c) => c.url)).toEqual(['/api/session']);
    expect(calls[0]!.init?.method).toBe('POST');
    expect(calls[0]!.init?.credentials).toBe('same-origin');
    expect(store.has('reel.token')).toBe(false);
  });

  it('no stored token: nothing is sent; a wrong typed token says why and keeps the sign-in screen', async () => {
    const { sessionReady, signIn, signInNeeded, useSignIn } = await import('../src/api/session');
    await sessionReady();
    expect(calls).toEqual([]);
    signInNeeded();
    expect(useSignIn.getState().needed).toBe(true);
    expect(await signIn('bad')).toBe('wrong token');
    expect(useSignIn.getState().needed).toBe(true);
    expect(await signIn('good-token-0123456789')).toBeNull();
    expect(useSignIn.getState().needed).toBe(false);
  });

  it('media URLs never carry a token, and a rooted file name goes through the preview route', async () => {
    store.set('reel.token', 'good-token-0123456789');
    vi.stubGlobal('location', { protocol: 'http:', host: 'localhost:5173' });
    const { createHttpApi } = await import('../src/api/http');
    const api = createHttpApi('');
    expect(api.mediaUrl('p-1', 'cut.mp4')).toBe('/media/p-1/cut.mp4');
    expect(api.mediaUrl('p-1', '/media/p-1/@final/a')).toBe('/media/p-1/@final/a');
    expect(api.mediaUrl('p-1', 'media:/b-roll.mp4')).toBe('/api/projects/p-1/preview/file?path=media%3A%2Fb-roll.mp4');
    for (const u of [api.mediaUrl('p-1', 'cut.mp4'), api.mediaUrl('p-1', 'media:/x.png')]) expect(u).not.toContain('token');
  });
});
