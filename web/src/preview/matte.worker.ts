// Fetches a person-matte atlas (studio/preview_assets.py) off the main thread as one byte per pixel, so the
// compositor uploads it as an R8 texture with a plain copy. The raw form (fmt=r8: a gzip file of b'RSM1' + uint32
// LE width + uint32 LE height + pixels) only needs the native DecompressionStream; a server that only has the PNG
// answers with the PNG, decoded here.
interface Req {
  id: number;
  url: string;
}

const MAGIC = 0x314d5352; // 'RSM1' little-endian

self.onmessage = async (ev: MessageEvent<Req>) => {
  const { id, url } = ev.data;
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    let w: number;
    let h: number;
    let data: Uint8Array;
    const type = r.headers.get('content-type') ?? '';
    if (type.includes('gzip') || type.includes('octet-stream')) {
      const buf = type.includes('gzip') ? await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer() : await r.arrayBuffer();
      const head = new DataView(buf, 0, 12);
      if (head.getUint32(0, true) !== MAGIC) throw new Error('bad matte atlas');
      w = head.getUint32(4, true);
      h = head.getUint32(8, true);
      if (buf.byteLength < 12 + w * h) throw new Error('short matte atlas');
      data = new Uint8Array(buf, 12, w * h);
    } else {
      const bmp = await createImageBitmap(await r.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
      w = bmp.width;
      h = bmp.height;
      const cv = new OffscreenCanvas(w, h);
      const g = cv.getContext('2d', { willReadFrequently: true })!;
      g.drawImage(bmp, 0, 0);
      bmp.close();
      const rgba = g.getImageData(0, 0, w, h).data;
      data = new Uint8Array(w * h);
      for (let i = 0, j = 0; j < data.length; i += 4, j++) data[j] = rgba[i];
    }
    (self as unknown as Worker).postMessage({ id, w, h, data }, [data.buffer]);
  } catch (e) {
    (self as unknown as Worker).postMessage({ id, error: e instanceof Error ? e.message : String(e) });
  }
};
