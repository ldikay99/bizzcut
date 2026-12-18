import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { Catalog, EffectSpec, ParamSpec, Template } from '../types.js';
import { guessTrack } from '../services/plan.js';
import { readJson, writeJsonAtomic } from '../util/fsx.js';
import type { Engine } from './engine.js';

const CATEGORY_BY_TRACK: Record<string, string> = {
  camera: 'camera',
  transitions: 'transition',
  captions: 'captions',
  text: 'text',
  grade: 'grade',
  overlay: 'motion',
  audio: 'audio',
};

const DEFAULT_DURATION: Record<string, number> = { transitions: 0.25, camera: 1.0 };

function titleCase(name: string): string {
  return name
    .split('-')
    .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function fallbackParams(track: string, fx: string): ParamSpec[] {
  if (fx === 'captions') return [{ key: 'words', type: 'words', default: '', help: 'words_out.json (edit time)' }];
  if (track === 'transitions') return [{ key: 'at', type: 'time', default: null, help: 'cut point (edit time, seconds)' }];
  if (track === 'text') return [{ key: 'text', type: 'text', default: '', multiline: true, help: 'lines separated by |' }];
  return [];
}

/**
 * Effect list built from the engine sources without running Python (`@effect('name', 'desc')` registrations),
 * for engines that do not have the `catalog` command yet.
 */
export async function fallbackCatalog(repoRoot: string): Promise<Catalog> {
  const files = [path.join(repoRoot, 'vendor', 'fx.py')];
  try {
    for (const n of await fs.readdir(path.join(repoRoot, 'studio'))) if (n.endsWith('.py')) files.push(path.join(repoRoot, 'studio', n));
  } catch {
    /* no engine sources */
  }
  const seen = new Map<string, EffectSpec>();
  const re = /@effect\(\s*'([^']+)'\s*,\s*'((?:[^'\\]|\\.)*)'/g;
  for (const f of files) {
    let src: string;
    try {
      src = await fs.readFile(f, 'utf8');
    } catch {
      continue;
    }
    for (const m of src.matchAll(re)) {
      const name = m[1]!;
      const track = guessTrack(name);
      seen.set(name, {
        name,
        label: titleCase(name),
        category: CATEGORY_BY_TRACK[track] ?? 'motion',
        track,
        desc: m[2]!.replace(/\\'/g, "'"),
        default_duration: DEFAULT_DURATION[track] ?? 3.0,
        params: fallbackParams(track, name),
      });
    }
  }
  return { effects: [...seen.values()].sort((a, b) => a.name.localeCompare(b.name)), templates: [], source: 'fallback' };
}

async function sourcesKey(repoRoot: string): Promise<string> {
  const parts: string[] = [];
  for (const dir of ['studio', 'vendor']) {
    try {
      for (const n of (await fs.readdir(path.join(repoRoot, dir))).sort()) {
        if (!n.endsWith('.py')) continue;
        const st = await fs.stat(path.join(repoRoot, dir, n));
        parts.push(`${dir}/${n}:${st.size}:${Math.round(st.mtimeMs)}`);
      }
    } catch {
      /* folder missing */
    }
  }
  return parts.join('|');
}

function normalizeEffect(e: Partial<EffectSpec>): EffectSpec | null {
  if (!e || typeof e.name !== 'string') return null;
  const track = typeof e.track === 'string' ? e.track : guessTrack(e.name);
  return {
    ...e,
    name: e.name,
    label: typeof e.label === 'string' ? e.label : titleCase(e.name),
    category: typeof e.category === 'string' ? e.category : (CATEGORY_BY_TRACK[track] ?? 'motion'),
    track,
    desc: typeof e.desc === 'string' ? e.desc : '',
    default_duration: typeof e.default_duration === 'number' ? e.default_duration : 3.0,
    params: Array.isArray(e.params) ? e.params : [],
  };
}

/** `python -m studio catalog --json`, cached in memory and on disk (keyed by the engine sources). */
export class CatalogService {
  private mem: Catalog | null = null;
  private inflight: Promise<Catalog> | null = null;

  constructor(
    private engine: Engine,
    private repoRoot: string,
    private cacheFile: string,
  ) {}

  /** Serve this catalog from now on (tests, embedded setups that build it elsewhere). */
  use(catalog: Catalog): void {
    this.mem = catalog;
  }

  /** Last known catalog without waiting (null before the first load). */
  peek(): Catalog | null {
    return this.mem;
  }

  async get(refresh = false): Promise<Catalog> {
    if (this.mem && !refresh) return this.mem;
    if (!this.inflight) {
      this.inflight = this.load(refresh).finally(() => {
        this.inflight = null;
      });
    }
    return this.inflight;
  }

  private async load(refresh: boolean): Promise<Catalog> {
    const key = await sourcesKey(this.repoRoot);
    if (!refresh) {
      const cached = await readJson<{ key: string; catalog: Catalog }>(this.cacheFile).catch(() => undefined);
      if (cached?.key === key && cached.catalog?.source === 'engine') return (this.mem = cached.catalog);
    }
    let cat: Catalog | null = null;
    try {
      const r = await this.engine.run('catalog', []);
      const effects = Array.isArray(r.result.effects) ? (r.result.effects as Partial<EffectSpec>[]) : null;
      if (r.ok && effects) {
        cat = {
          effects: effects.map(normalizeEffect).filter((e): e is EffectSpec => e !== null),
          templates: Array.isArray(r.result.templates) ? (r.result.templates as Template[]) : [],
          source: 'engine',
          ...(r.result.guide && typeof r.result.guide === 'object' ? { guide: r.result.guide as Record<string, unknown> } : {}),
        };
      }
    } catch {
      /* no `catalog` command yet, or the engine failed to start: use the fallback below */
    }
    if (!cat) cat = await fallbackCatalog(this.repoRoot);
    else await writeJsonAtomic(this.cacheFile, { key, catalog: cat }).catch(() => undefined);
    this.mem = cat;
    return cat;
  }
}
