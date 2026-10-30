// Emoji parity page (emoji.mjs drives it): every item of the library drawn by the live preview's own code
// (preview/emoji.ts emojiRaster) at the asked sizes, both styles, returned as PNG data urls to compare with the engine
// (tools/emoji/parity.py). The runner hands the library in as window.__emojiData = {catalog, draw}.
import type { EmojiDrawing, EmojiNode } from '../emoji';
import { addEmojiDrawings, emojiRaster, hexRgb } from '../emoji';

declare global {
  interface Window {
    __emoji?: { done: boolean; error?: string; images: Record<string, string> };
    __emojiData?: { catalog: { items: { name: string; colors: EmojiDrawing['colors'] }[] }; draw: Record<string, { flat: EmojiNode[]; volume: EmojiNode[] }> };
  }
}

async function run() {
  const q = new URLSearchParams(location.search);
  const sizes = (q.get('sizes') ?? '96').split(',').map(Number);
  const only = q.get('only')?.split(',');
  const status = document.getElementById('status')!;
  const out: Record<string, string> = {};
  window.__emoji = { done: false, images: out };
  try {
    while (!window.__emojiData) await new Promise((r) => setTimeout(r, 50));
    const { catalog: cat, draw } = window.__emojiData;
    const items = cat.items.filter((i) => !only || only.includes(i.name));
    addEmojiDrawings(items.map((i) => ({ name: i.name, colors: i.colors, flat: draw[i.name]!.flat, volume: draw[i.name]!.volume })));
    const over = q.get('color') ? { p: hexRgb(q.get('color')!) } : {};
    for (const size of sizes)
      for (const it of items)
        for (const st of ['flat', 'volume']) {
          const im = emojiRaster(it.name, st, size, over);
          const blob = await im.c.convertToBlob({ type: 'image/png' });
          const buf = new Uint8Array(await blob.arrayBuffer());
          let s = '';
          for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
          out[`${it.name}.${st}.${size}`] = btoa(s);
        }
    status.textContent = `${Object.keys(out).length} drawn`;
  } catch (err) {
    window.__emoji.error = String(err);
  }
  window.__emoji.done = true;
}
void run();
