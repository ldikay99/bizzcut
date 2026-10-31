// Params measured in fractions of the frame width (sizes, some positions) are shown and edited as whole pixels at
// 1080 wide: 0.095 reads "103 px". The stored value stays the fraction (contract and old projects unchanged).
import type { ParamSpec } from '../api/types';

/** the width the pixels refer to */
export const REF_W = 1080;

/** the spec's unit is the frame width: `unit: 'w'` (catalog), or a help text saying so (older catalogs) */
export function isWidthUnit(spec: Pick<ParamSpec, 'help'> & { unit?: unknown }): boolean {
  if (spec.unit === 'w') return true;
  // a place on the frame (the Inspector's Position section): x and y read the same way, as fractions
  if (spec.unit === 'frac') return false;
  const h = (spec.help ?? '').toLowerCase();
  return h.includes('x frame width') || h.includes('fraction of the frame width');
}

/** fraction of the width -> whole pixels at 1080 */
export function toPx(f: number): number {
  return Math.round(f * REF_W);
}

/** pixels at 1080 -> fraction of the width (5 decimals) */
export function fromPx(px: number): number {
  return Math.round((px / REF_W) * 1e5) / 1e5;
}

/** the help of a width-unit param in pixels: "x frame width (default 0.24 big)" -> "px at 1080 wide (default 259 px big)" */
export function pxHelp(help: string | undefined): string {
  const h = (help ?? '')
    .replace(/x frame width|fraction of the frame width/gi, 'px at 1080 wide')
    .replace(/(^|[^\d.])(0?\.\d+)(?![\d.])/g, (_m, pre: string, n: string) => `${pre}${toPx(Number(n))} px`);
  return h.includes('px at 1080 wide') ? h : h ? `${h}; px at 1080 wide` : 'px at 1080 wide';
}

/** what a number field shows for a param: px for width units, the plain numbers otherwise */
export interface NumberView {
  px: boolean;
  min?: number;
  max?: number;
  step?: number;
  int: boolean;
  /** stored value -> shown value */
  show(v: number): number;
  /** shown value -> stored value */
  store(v: number): number;
}

export function numberView(spec: Pick<ParamSpec, 'type' | 'min' | 'max' | 'step' | 'help'> & { unit?: unknown }): NumberView {
  if (isWidthUnit(spec))
    return {
      px: true,
      min: spec.min === undefined ? undefined : toPx(spec.min),
      max: spec.max === undefined ? undefined : toPx(spec.max),
      step: 1,
      int: true,
      show: toPx,
      store: fromPx,
    };
  return { px: false, min: spec.min, max: spec.max, step: spec.step, int: spec.type === 'int', show: (v) => v, store: (v) => v };
}
