// Fetches a person-matte atlas (studio/preview_assets.py) off the main thread as one byte per pixel, so the
// compositor uploads it as an R8 texture with a plain copy. The raw form (fmt=r8: a gzip file of b'RSM1' + uint32
// LE width + uint32 LE height + pixels) only needs the native DecompressionStream; a server that only has the PNG
// answers with the PNG, decoded here. The compressed bytes go back with the pixels (the page keeps them: media.ts
// matteBytes), and a request may bring them along (`gz`) instead of fetching.
interface Req {
  id: number;
  url: string;
  gz?: ArrayBuffer;
}

const MAGIC = 0x314d5352; // 'RSM1' little-endian

async function inflate(gz: ArrayBuffer): Promise<ArrayBuffer> {
  return new Response(new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

function raw(buf: ArrayBuffer): { w: number; h: number; data: Uint8Array } {
  const head = new DataView(buf, 0, 12);
  if (head.getUint32(0, true) !== MAGIC) throw new Error('bad matte atlas');
  const w = head.getUint32(4, true);
  const h = head.getUint32(8, true);
  if (buf.byteLength < 12 + w * h) throw new Error('short matte atlas');
  return { w, h, data: new Uint8Array(buf, 12, w * h) };
}

self.onmessage = async (ev: MessageEvent<Req>) => {
  const { id, url } = ev.data;
  try {
    let gz = ev.data.gz;
    let out: { w: number; h: number; data: Uint8Array };
    if (gz) out = raw(await inflate(gz));
    else {
      const r = await fetch(url);
      if (!r.ok) throw new Error(String(r.status));
      const type = r.headers.get('content-type') ?? '';
      if (type.includes('gzip')) {
        gz = await r.arrayBuffer();
        // inflated from a copy: the compressed bytes themselves go back to the page
        out = raw(await inflate(gz.slice(0)));
      } else if (type.includes('octet-stream')) out = raw(await r.arrayBuffer());
      else {
        const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
        const cv = new OffscreenCanvas(bmp.width, bmp.height);
        const g = cv.getContext('2d', { willReadFrequently: true })!;
        g.drawImage(bmp, 0, 0);
        const rgba = g.getImageData(0, 0, bmp.width, bmp.height).data;
        const data = new Uint8Array(bmp.width * bmp.height);
        for (let i = 0, j = 0; j < data.length; i += 4, j++) data[j] = rgba[i];
        out = { w: bmp.width, h: bmp.height, data };
        bmp.close();
      }
    }
    const back = gz && !ev.data.gz ? gz : undefined;
    (self as unknown as Worker).postMessage({ id, ...out, gz: back }, back ? [out.data.buffer, back] : [out.data.buffer]);
  } catch (e) {
    (self as unknown as Worker).postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
