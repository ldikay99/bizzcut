// A small sample of the free font catalogue for mock mode (the real one, ~1,950 families, comes from GET /api/fonts).
import type { FontFamily } from '../../api/types';

const L = ['latin', 'latin-ext'];
const LV = [...L, 'vietnamese'];
const LCG = [...LV, 'cyrillic', 'cyrillic-ext', 'greek'];

/** family, category, scripts, weights, italic weights, popularity rank (1 = most used) */
const ROWS: [string, FontFamily['category'], string[], number[], number[], number][] = [
  ['Roboto', 'Sans Serif', LCG, [100, 300, 400, 500, 700, 900], [100, 300, 400, 500, 700, 900], 1],
  ['Open Sans', 'Sans Serif', [...LCG, 'hebrew'], [300, 400, 500, 600, 700, 800], [300, 400, 500, 600, 700, 800], 2],
  ['Montserrat', 'Sans Serif', LCG.filter((s) => s !== 'greek'), [100, 200, 300, 400, 500, 600, 700, 800, 900], [100, 200, 300, 400, 500, 600, 700, 800, 900], 3],
  ['Inter', 'Sans Serif', LCG, [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 4],
  ['Poppins', 'Sans Serif', [...L, 'devanagari'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [100, 200, 300, 400, 500, 600, 700, 800, 900], 5],
  ['Lato', 'Sans Serif', L, [100, 300, 400, 700, 900], [100, 300, 400, 700, 900], 6],
  ['Oswald', 'Sans Serif', [...LV, 'cyrillic'], [200, 300, 400, 500, 600, 700], [], 8],
  ['Raleway', 'Sans Serif', [...LV, 'cyrillic'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [100, 200, 300, 400, 500, 600, 700, 800, 900], 9],
  ['Noto Sans', 'Sans Serif', [...LCG, 'devanagari'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [100, 200, 300, 400, 500, 600, 700, 800, 900], 7],
  ['Noto Sans Arabic', 'Sans Serif', ['arabic'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 60],
  ['Noto Sans Hebrew', 'Sans Serif', ['hebrew', 'latin-ext'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 120],
  ['Noto Sans Devanagari', 'Sans Serif', ['devanagari', 'latin', 'latin-ext'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 140],
  ['Noto Sans JP', 'Sans Serif', ['japanese', 'latin', 'latin-ext', 'cyrillic', 'vietnamese'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 12],
  ['Noto Sans KR', 'Sans Serif', ['korean', 'latin', 'latin-ext', 'cyrillic', 'vietnamese'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 20],
  ['Noto Sans SC', 'Sans Serif', ['chinese-simplified', 'latin', 'latin-ext', 'cyrillic', 'vietnamese'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 30],
  ['Noto Sans Thai', 'Sans Serif', ['thai', 'latin', 'latin-ext'], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 150],
  ['Cairo', 'Sans Serif', ['arabic', ...L], [200, 300, 400, 500, 600, 700, 800, 900, 1000].filter((w) => w <= 900), [], 70],
  ['Tajawal', 'Sans Serif', ['arabic', 'latin'], [200, 300, 400, 500, 700, 800, 900], [], 110],
  ['Heebo', 'Sans Serif', ['hebrew', ...L], [100, 200, 300, 400, 500, 600, 700, 800, 900], [], 90],
  ['Rubik', 'Sans Serif', [...L, 'cyrillic', 'cyrillic-ext', 'hebrew', 'arabic'], [300, 400, 500, 600, 700, 800, 900], [300, 400, 500, 600, 700, 800, 900], 15],
  ['Bebas Neue', 'Display', L, [400], [], 25],
  ['Anton', 'Sans Serif', [...LV], [400], [], 40],
  ['Archivo Black', 'Sans Serif', L, [400], [], 160],
  ['Lobster', 'Display', [...LV, 'cyrillic', 'cyrillic-ext'], [400], [], 50],
  ['Abril Fatface', 'Display', L, [400], [], 80],
  ['Bangers', 'Display', LV, [400], [], 100],
  ['Press Start 2P', 'Display', [...L, 'cyrillic', 'greek'], [400], [], 180],
  ['Playfair Display', 'Serif', [...LV, 'cyrillic'], [400, 500, 600, 700, 800, 900], [400, 500, 600, 700, 800, 900], 10],
  ['Merriweather', 'Serif', [...LV, 'cyrillic', 'cyrillic-ext'], [300, 400, 700, 900], [300, 400, 700, 900], 14],
  ['Lora', 'Serif', [...LV, 'cyrillic', 'cyrillic-ext'], [400, 500, 600, 700], [400, 500, 600, 700], 18],
  ['Instrument Serif', 'Serif', L, [400], [400], 130],
  ['Noto Serif', 'Serif', LCG, [100, 200, 300, 400, 500, 600, 700, 800, 900], [100, 200, 300, 400, 500, 600, 700, 800, 900], 22],
  ['Noto Serif JP', 'Serif', ['japanese', 'latin', 'latin-ext', 'cyrillic', 'vietnamese'], [200, 300, 400, 500, 600, 700, 800, 900], [], 45],
  ['Amiri', 'Serif', ['arabic', ...L], [400, 700], [400, 700], 95],
  ['Dancing Script', 'Handwriting', LV, [400, 500, 600, 700], [], 35],
  ['Pacifico', 'Handwriting', [...LV, 'cyrillic'], [400], [], 28],
  ['Caveat', 'Handwriting', [...L, 'cyrillic', 'cyrillic-ext'], [400, 500, 600, 700], [], 32],
  ['Permanent Marker', 'Handwriting', L, [400], [], 75],
  ['Space Mono', 'Monospace', LV, [400, 700], [400, 700], 85],
  ['JetBrains Mono', 'Monospace', [...LCG], [100, 200, 300, 400, 500, 600, 700, 800], [100, 200, 300, 400, 500, 600, 700, 800], 55],
  ['Roboto Mono', 'Monospace', LCG, [100, 200, 300, 400, 500, 600, 700], [100, 200, 300, 400, 500, 600, 700], 26],
];

export const fontCatalog: FontFamily[] = ROWS.map(([family, category, scripts, weights, italics, popularity]) => ({
  family,
  category,
  scripts,
  weights,
  italics,
  styles: [...weights.map(String), ...italics.map((w) => `${w}i`)],
  popularity: 1 / popularity,
  ref_example: weights.includes(700) ? `${family}:700` : family,
}));
