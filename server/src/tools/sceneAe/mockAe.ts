// A stand-in for the After Effects scripting DOM, just wide enough for build.jsx: it runs the script in a Node vm and
// records what After Effects would hold (compositions, layers, properties with their keyframes, expressions, mattes),
// so the export can be checked on a machine without After Effects. `valueAt` evaluates a property at a time the way
// After Effects does for these keys (linear between keys, hold where the key says so). The check renders this state
// in Chrome (preview.ts) and compares it with the scene's own frames.
import vm from 'node:vm';

export type Val = number | number[] | Record<string, unknown> | string | boolean | null;
export interface Key { t: number; v: Val; holdOut: boolean }

export class Prop {
  value: Val = null;
  keys: Key[] = [];
  expression = '';
  dimensionsSeparated = false;
  /** the After Effects match name (a script may rename the property; this stays) */
  readonly matchName: string;
  name: string;
  children = new Map<string, Prop>();
  added: Prop[] = [];
  constructor(name: string, value: Val = null) {
    this.name = name;
    this.matchName = name;
    this.value = value;
  }
  property(n: string): Prop {
    let p = this.children.get(n);
    if (!p) this.children.set(n, (p = new Prop(n, DEFAULTS[n] ?? null)));
    return p;
  }
  addProperty(n: string): Prop {
    const p = new Prop(n, DEFAULTS[n] ?? null);
    this.added.push(p);
    return p;
  }
  setValue(v: Val) {
    this.value = clone(v);
  }
  setValuesAtTimes(ts: number[], vs: Val[]) {
    ts.forEach((t, i) => this.keys.push({ t, v: clone(vs[i]!), holdOut: false }));
    this.keys.sort((a, b) => a.t - b.t);
  }
  get numKeys() {
    return this.keys.length;
  }
  setInterpolationTypeAtKey(i: number, _in: unknown, out: unknown) {
    if (this.keys[i - 1]) this.keys[i - 1]!.holdOut = out === 'HOLD';
  }
  valueAt(t: number): Val {
    if (!this.keys.length) return this.value;
    if (t <= this.keys[0]!.t) return this.keys[0]!.v;
    for (let i = 0; i < this.keys.length - 1; i++) {
      const a = this.keys[i]!, b = this.keys[i + 1]!;
      if (t < b.t) {
        if (a.holdOut || typeof a.v !== 'number' && !Array.isArray(a.v)) return a.v;
        const f = (t - a.t) / (b.t - a.t);
        if (typeof a.v === 'number') return a.v + ((b.v as number) - a.v) * f;
        return (a.v as number[]).map((x, k) => x + (((b.v as number[])[k] ?? x) - x) * f);
      }
    }
    return this.keys[this.keys.length - 1]!.v;
  }
}

const clone = <T>(v: T): T => (v && typeof v === 'object' ? JSON.parse(JSON.stringify(v)) : v);
const DEFAULTS: Record<string, Val> = {
  'ADBE Anchor Point': [0, 0], 'ADBE Position_0': 0, 'ADBE Position_1': 0, 'ADBE Scale': [100, 100], 'ADBE Rotate Z': 0, 'ADBE Opacity': 100,
  'ADBE Vector Rect Size': [100, 100], 'ADBE Vector Rect Position': [0, 0], 'ADBE Vector Rect Roundness': 0, 'ADBE Vector Fill Color': [1, 0, 0], 'ADBE Vector Fill Opacity': 100,
  'ADBE Vector Stroke Width': 2, 'ADBE Vector Stroke Color': [1, 1, 1], 'ADBE Vector Stroke Opacity': 100, 'ADBE Text Percent Start': 0, 'ADBE Text Opacity': 100,
};

export interface MLayer {
  kind: 'shape' | 'text' | 'footage' | 'solid' | 'comp';
  name: string; inPoint: number; outPoint: number; startTime: number; enabled: boolean; locked: boolean; comment: string;
  root: Prop; matte: MLayer | null; blendingMode?: string; source?: MItem; text?: Record<string, unknown>; color?: number[];
  property(n: string): Prop; setTrackMatte(l: MLayer, kind: unknown): void;
}
export interface MItem { kind: 'comp' | 'folder' | 'footage'; name: string; parentFolder: MItem | null; file?: string; comp?: MComp }
export interface MComp extends MItem { width: number; height: number; duration: number; frameRate: number; bgColor: number[]; layers: { list: MLayer[] } }

export function runJsx(source: string, jsxPath: string): { comps: MComp[]; footage: MItem[]; log: string[] } {
  const comps: MComp[] = [], footage: MItem[] = [], log: string[] = [];
  const layer = (comp: MComp, kind: MLayer['kind'], name: string, extra: Partial<MLayer> = {}): MLayer => {
    const root = new Prop('root');
    const l: MLayer = {
      kind, name, inPoint: 0, outPoint: comp.duration, startTime: 0, enabled: true, locked: false, comment: '', root, matte: null, ...extra,
      property: (n: string) => root.property(n),
      setTrackMatte(m: MLayer) { l.matte = m; },
    };
    comp.layers.list.unshift(l); // After Effects adds a new layer on top (index 1)
    return l;
  };
  const makeComp = (name: string, w: number, h: number, _pa: number, dur: number, fps: number): MComp => {
    const c: MComp = { kind: 'comp', name, width: w, height: h, duration: dur, frameRate: fps, bgColor: [0, 0, 0], parentFolder: null, layers: { list: [] } } as unknown as MComp;
    const api = {
      addShape: () => layer(c, 'shape', 'Shape Layer'),
      addText: (s: string) => {
        const l = layer(c, 'text', s);
        const td = { text: s, font: 'ArialMT', fontSize: 36, fillColor: [1, 1, 1], tracking: 0, leading: 0, autoLeading: true, justification: 'LEFT_JUSTIFY', applyFill: true, applyStroke: false, resetCharStyle() {}, resetParagraphStyle() {} };
        const doc = l.property('ADBE Text Properties').property('ADBE Text Document');
        doc.value = td as unknown as Val;
        return l;
      },
      addSolid: (color: number[], name: string) => layer(c, 'solid', name, { color }),
      add: (item: MItem) => layer(c, item.kind === 'comp' ? 'comp' : 'footage', item.name, { source: item }),
    };
    Object.assign(c.layers, api);
    (c as unknown as { openInViewer: () => void }).openInViewer = () => undefined;
    comps.push(c);
    return c;
  };
  const project = {
    items: {
      addComp: makeComp,
      addFolder: (name: string): MItem => ({ kind: 'folder', name, parentFolder: null }),
    },
    importFile: (io: { file: { fsName: string } }): MItem => {
      const it: MItem = { kind: 'footage', name: io.file.fsName.split(/[\\/]/).pop()!, parentFolder: null, file: io.file.fsName };
      footage.push(it);
      return it;
    },
  };
  class FileObj {
    fsName: string;
    constructor(p: string) { this.fsName = p; }
    get parent() { return new FileObj(this.fsName.replace(/[\\/][^\\/]*$/, '')); }
  }
  const ctx = vm.createContext({
    app: { project },
    File: function (p: string) { return new FileObj(p); },
    ImportOptions: class { file: unknown; constructor(f: unknown) { this.file = f; } },
    KeyframeInterpolationType: { HOLD: 'HOLD', LINEAR: 'LINEAR' },
    TrackMatteType: { ALPHA: 'ALPHA' },
    BlendingMode: new Proxy({}, { get: (_t, k) => String(k) }),
    ParagraphJustification: { LEFT_JUSTIFY: 'LEFT_JUSTIFY', CENTER_JUSTIFY: 'CENTER_JUSTIFY', RIGHT_JUSTIFY: 'RIGHT_JUSTIFY' },
    $: { fileName: jsxPath, writeln: (s: string) => log.push(s) },
    Math, String, Number, Array, JSON: undefined,
  });
  // text documents are values: setValue keeps a copy, so later edits of the object do not leak in
  vm.runInContext(source, ctx, { filename: 'build.jsx', timeout: 120000 });
  return { comps, footage, log };
}
