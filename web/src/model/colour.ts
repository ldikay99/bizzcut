// Colour values of effect params: '#RGB', '#RGBA', '#RRGGBB', '#RRGGBBAA' (with or without '#'), 'rgb(r, g, b)' and
// 'rgba(r, g, b, a)' (a 0-1 or 0-255 when > 1). Written back as '#RRGGBB' when opaque (what older plans and engines
// read) and '#RRGGBBAA' when the colour is semi-transparent.

export interface RGBA {
  r: number;
  g: number;
  b: number;
  /** 0-255 */
  a: number;
}

const clamp255 = (x: number) => Math.max(0, Math.min(255, Math.round(x)));

export function parseColour(v: unknown): RGBA | null {
  if (v === null || v === undefined) return null;
  if (Array.isArray(v)) {
    const [r, g, b, a = 255] = v.map(Number);
    return [r, g, b, a].every(Number.isFinite) ? { r: clamp255(r), g: clamp255(g), b: clamp255(b), a: clamp255(a) } : null;
  }
  const s = String(v).trim();
  const fn = /^rgba?\(\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*[, ]\s*([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/i.exec(s);
  if (fn) {
    let a = 255;
    if (fn[4] !== undefined) {
      const raw = fn[4];
      const n = parseFloat(raw);
      a = raw.endsWith('%') ? (n / 100) * 255 : n <= 1 ? n * 255 : n;
    }
    return { r: clamp255(+fn[1]), g: clamp255(+fn[2]), b: clamp255(+fn[3]), a: clamp255(a) };
  }
  const h = s.replace(/^#+/, '');
  if (!/^[0-9a-f]+$/i.test(h)) return null;
  if (h.length === 3 || h.length === 4) {
    const d = [...h].map((c) => parseInt(c + c, 16));
    return { r: d[0], g: d[1], b: d[2], a: d[3] ?? 255 };
  }
  if (h.length === 6 || h.length === 8) {
    const p = (i: number) => parseInt(h.slice(i, i + 2), 16);
    return { r: p(0), g: p(2), b: p(4), a: h.length === 8 ? p(6) : 255 };
  }
  return null;
}

const hex2 = (n: number) => clamp255(n).toString(16).padStart(2, '0').toUpperCase();

/** '#RRGGBB' when opaque, '#RRGGBBAA' otherwise */
export function formatColour(c: RGBA): string {
  return `#${hex2(c.r)}${hex2(c.g)}${hex2(c.b)}${c.a >= 255 ? '' : hex2(c.a)}`;
}

/** CSS colour of a param value (null when it does not parse) */
export function cssColour(v: unknown): string | null {
  const c = parseColour(v);
  return c ? `rgba(${c.r},${c.g},${c.b},${(c.a / 255).toFixed(3)})` : null;
}
