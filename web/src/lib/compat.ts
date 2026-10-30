// Older Safari (before 16.4) has no OffscreenCanvas on the page: the live preview draws text, stickers and thumbnails
// on one, and a missing class threw on every frame. A plain canvas element does the same work there (the worker paths
// keep their own checks). Imported first by main.tsx.
const g = globalThis as unknown as { OffscreenCanvas?: unknown; document?: Document };
if (typeof g.OffscreenCanvas === 'undefined' && g.document) {
  g.OffscreenCanvas = class {
    constructor(w: number, h: number) {
      const c = g.document!.createElement('canvas');
      c.width = w;
      c.height = h;
      return c;
    }
  };
}
export {};
