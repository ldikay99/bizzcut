// A text whose string changes over a scene, as something After Effects holds natively. Per-frame Source Text keys are
// never written (they slow every later scripted edit of a project down); instead:
//   static   one string;
//   counter  the same template with numbers that change ("12%", "3 of 8", "$1,250"): an expression reads a slider
//            (hold keys) and formats the number with the template's prefix / suffix and thousands separator;
//   typing   each string grows the previous one: the final string with a Text Animator that reveals characters
//            (opacity 0 outside a range whose end is keyed in characters, hold keys);
//   split    a few strings: one layer per string, trimmed to the frames it shows.
export type TextPlan =
  | { mode: 'static'; text: string }
  | { mode: 'counter'; prefix: string; suffix: string; sep: string; decimals: number; keys: [number, number][] }
  | { mode: 'typing'; text: string; keys: [number, number][]; before: [string, number, number][] }
  | { mode: 'split'; parts: [string, number, number | null][] };

const NUM = /^(\D*?)(-?\d{1,3}(?:([,.\s])\d{3})*(?:[.,]\d+)?|-?\d+(?:[.,]\d+)?)(\D*)$/;

function parseNum(s: string): { prefix: string; suffix: string; value: number; sep: string; decimals: number } | null {
  const m = NUM.exec(s.trim());
  if (!m) return null;
  const sep = m[3] ?? '';
  let body = m[2]!;
  if (sep) body = body.split(sep).join('');
  const dm = /[.,](\d+)$/.exec(body);
  const decimals = dm && (!sep || dm[0][0] !== sep) ? dm[1]!.length : 0;
  const value = Number(body.replace(',', '.'));
  return Number.isFinite(value) ? { prefix: m[1]!, suffix: m[4]!, value, sep, decimals } : null;
}

/** keys: [frame, string] at every change (first frame first). */
export function planText(keys: [number, string][], _fps: number): TextPlan {
  if (keys.length <= 1) return { mode: 'static', text: keys[0]?.[1] ?? '' };
  const nums = keys.map(([, s]) => parseNum(s));
  if (keys.length >= 3 && nums.every((n) => n && n.prefix === nums[0]!.prefix && n.suffix === nums[0]!.suffix)) {
    return { mode: 'counter', prefix: nums[0]!.prefix, suffix: nums[0]!.suffix, sep: nums.find((n) => n!.sep)?.sep ?? '', decimals: Math.max(...nums.map((n) => n!.decimals)), keys: keys.map(([f], i) => [f, nums[i]!.value]) };
  }
  let i0 = keys.length - 1;
  while (i0 > 0 && keys[i0]![1].startsWith(keys[i0 - 1]![1]) && keys[i0 - 1]![1].length < keys[i0]![1].length) i0--;
  if (keys.length - i0 >= 3) {
    const fin = keys[keys.length - 1]![1];
    return { mode: 'typing', text: fin, keys: keys.slice(i0).map(([f, s]) => [f, s.length]), before: keys.slice(0, i0).map(([f, s], j) => [s, f, keys[j + 1]![0]]) };
  }
  return { mode: 'split', parts: keys.map(([f, s], j) => [s, f, j + 1 < keys.length ? keys[j + 1]![0] : null]) };
}
