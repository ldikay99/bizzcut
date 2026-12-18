// The owner's report of the idea vault (`reel vault report`): what the AIs use, where they crash and what they could
// not do, with a suggested fix per friction, and the repeated successful combinations worth turning into templates,
// recipes or ideas. Reads the vault files only; never served by a route or a tool.
import type { VaultEntry } from './vault.js';

export interface ReportOptions {
  since: Date;
  until?: Date;
  /** every MCP tool name (for "never used") */
  tools: string[];
  /** rows per table (default 10) */
  top?: number;
}

interface ToolRow {
  tool: string;
  calls: number;
  errors: number;
  error_rate: number;
  p50_ms: number | null;
  p95_ms: number | null;
}
interface FrictionRow {
  tool: string;
  signal: string;
  count: number;
  actors: number;
  example_error?: string;
  example_params?: string;
  suggest?: string[];
  fix: string;
}

export interface VaultReport {
  period: { since: string; until: string; days: number };
  totals: {
    calls: number; mcp: number; rest: number; chat: number; actors: number; projects: number; errors: number; error_rate: number;
    edits: number; edits_undone: number; kept_rate: number | null; limitations: number; detail_records: number;
  };
  tools: ToolRow[];
  templates: { template: string; builds: number; failed: number; projects: number }[];
  recipes: { recipe: string; opened: number }[];
  frictions: FrictionRow[];
  failing_params: { tool: string; param: string; count: number; example_error?: string }[];
  never_used: string[];
  ideas: {
    scene_combos: { template: string; params: string[]; builds: number; projects: number; example?: string }[];
    recipe_combos: { recipes: string[]; count: number }[];
    idea_combos: { ideas: string[]; count: number }[];
    gaps: { query: string; count: number }[];
  };
  limitations: { text: string; kind?: string; about?: string; count: number }[];
}

/** "7d", "30d", "12h", "2026-10-01" -> the start of the window. */
export function parseSince(v: string | undefined, now = new Date()): Date {
  const s = (v ?? '7d').trim();
  const m = /^(\d+)\s*([dhw])$/i.exec(s);
  if (m) {
    const n = Number(m[1]);
    const unit = m[2]!.toLowerCase() === 'h' ? 3_600_000 : m[2]!.toLowerCase() === 'w' ? 7 * 86_400_000 : 86_400_000;
    return new Date(now.getTime() - n * unit);
  }
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) throw new Error(`--since: a span like 7d, 30d, 12h or a date (got "${s}")`);
  return d;
}

const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
function quantile(xs: number[], q: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor(q * (s.length - 1) + 0.5))]! * 10) / 10;
}
/** a message with its numbers and quoted values generalised, to group the same error */
const shape = (m: string) => m.replace(/"[^"]*"|'[^']*'/g, '"…"').replace(/[^\s"]*\d[^\s"]*/g, 'N').replace(/\s+/g, ' ').trim().slice(0, 140);
const short = (v: unknown, n = 160) => {
  const s = (typeof v === 'string' ? v : JSON.stringify(v))?.replace(/\s+/g, ' ');
  return s && s.length > n ? `${s.slice(0, n)}...` : s;
};

function fixFor(signal: string, tool: string, e: VaultEntry): string {
  const s = e.suggest?.[0];
  const bad = e.bad_params?.[0] ?? e.unknown_params?.[0];
  switch (signal) {
    case 'unknown_tool':
      return `Clients call a tool that does not exist${s ? ` (${s})` : ''}: add an alias, or name the right tool in the server instructions.`;
    case 'unknown_route':
      return `Clients call a route that does not exist${s ? ` (${s})` : ''}: add it or point at the right one in the OpenAPI description.`;
    case 'unknown_param':
      return `${tool} silently ignores ${e.unknown_params?.join(', ') ?? 'a param'}${s ? ` (${s})` : ''}: accept it as an alias or reject it with a hint.`;
    case 'invalid_args':
    case 'validation':
      return `Clarify ${bad ? `"${bad}" in ` : ''}${tool}'s description and its error hint; consider accepting the value clients send.`;
    case 'not_found':
      return `Clients pass ids ${tool} cannot find: say in the error which listing gives valid ids.`;
    case 'conflict':
      return `Stale revisions: make sure every answer carries the new rev and the error says to re-read.`;
    case 'rate_limit':
      return `Clients reach the hourly limit of ${tool}: raise it or state the budget in the description.`;
    case 'timeout':
      return `${tool} times out: make it faster or answer with a job id (wait: false).`;
    case 'server_error':
      return `A server bug: reproduce with the example params and fix.`;
    case 'retry':
      return e.ok
        ? `Clients repeat ${tool} with the same params: the answer should say clearly that it worked and what to do next.`
        : `Clients send the same failing ${tool} call again: its error does not tell them how to fix it.`;
    case 'reattempt':
      return `Clients need several tries to get ${tool} right: add an example call to its description.`;
    case 'ai_undo':
      return `The AI undoes its own ${e.after?.tool ?? 'edit'}: check that tool's defaults and the guide's advice for it.`;
    case 'user_undo':
      return `Users undo ${e.after?.tool ?? 'an AI edit'} right after it: review its defaults and the editorial rules the AI follows.`;
    case 'forbidden':
      return `Clients try what their token does not allow: say the scope in the instructions.`;
    case 'too_large':
      return `Payloads too big for ${tool}: point at the resumable upload or a smaller form.`;
    default:
      return `Read the message: a bug, or a precondition ${tool}'s description should state.`;
  }
}

export function buildReport(all: VaultEntry[], opts: ReportOptions): VaultReport {
  const top = opts.top ?? 10;
  const since = opts.since.toISOString();
  const until = (opts.until ?? new Date()).toISOString();
  const entries = all.filter((e) => e.time >= since && e.time <= until);
  const calls = entries.filter((e) => e.type === 'call');
  const details = entries.filter((e) => !e.type);
  const frictionRecords = entries.filter((e) => e.type === 'friction');
  const limits = entries.filter((e) => e.type === 'limitation');
  // vaults from before call records: the detail records are the calls
  const usage = calls.length ? calls : details;

  // ---- tools ----
  const byTool = new Map<string, VaultEntry[]>();
  for (const e of usage) byTool.set(e.tool, [...(byTool.get(e.tool) ?? []), e]);
  const tools: ToolRow[] = [...byTool.entries()]
    .map(([tool, list]) => {
      const errors = list.filter((e) => !e.ok).length;
      const ms = list.map((e) => e.ms).filter((x): x is number => typeof x === 'number');
      return { tool, calls: list.length, errors, error_rate: pct(errors, list.length), p50_ms: ms.length ? quantile(ms, 0.5) : null, p95_ms: ms.length ? quantile(ms, 0.95) : null };
    })
    .sort((a, b) => b.calls - a.calls || a.tool.localeCompare(b.tool));

  // ---- templates and recipes ----
  const builds = details.filter((e) => e.tool === 'build_scene');
  const tpl = new Map<string, { builds: number; failed: number; projects: Set<string> }>();
  for (const e of builds) {
    const t = e.template || '(none)';
    const row = tpl.get(t) ?? { builds: 0, failed: 0, projects: new Set<string>() };
    row.builds++;
    if (!e.ok) row.failed++;
    if (e.project) row.projects.add(e.project);
    tpl.set(t, row);
  }
  const templates = [...tpl.entries()].map(([template, r]) => ({ template, builds: r.builds, failed: r.failed, projects: r.projects.size })).sort((a, b) => b.builds - a.builds);
  const rc = new Map<string, number>();
  for (const e of details) if (e.tool === 'get_recipe' && e.template) rc.set(e.template, (rc.get(e.template) ?? 0) + 1);
  const recipes = [...rc.entries()].map(([recipe, opened]) => ({ recipe, opened })).sort((a, b) => b.opened - a.opened);

  // ---- frictions ----
  const fr = new Map<string, { tool: string; signal: string; list: VaultEntry[] }>();
  for (const e of [...calls, ...frictionRecords, ...(calls.length ? [] : details.filter((d) => !d.ok))]) {
    const signals = e.friction ?? (!e.ok ? ['error'] : []);
    for (const signal of signals) {
      const tool = signal === 'user_undo' || signal === 'ai_undo' ? (e.after?.tool ?? e.tool) : e.tool;
      const k = `${tool}\u0000${signal}\u0000${signal === 'retry' || signal === 'reattempt' ? '' : shape(e.error ?? '')}`;
      const row = fr.get(k) ?? { tool, signal, list: [] };
      row.list.push(e);
      fr.set(k, row);
    }
  }
  const frictions: FrictionRow[] = [...fr.values()]
    .map(({ tool, signal, list }) => {
      const ex = list.find((e) => e.params !== undefined) ?? list[0]!;
      return {
        tool, signal, count: list.length, actors: new Set(list.map((e) => e.actor)).size,
        ...(ex.error ? { example_error: short(ex.error, 140) } : {}),
        ...(ex.params !== undefined ? { example_params: short(ex.params) } : ex.keys ? { example_params: `keys: ${ex.keys.join(', ')}` } : {}),
        ...(ex.suggest?.length ? { suggest: ex.suggest } : {}),
        fix: fixFor(signal, tool, ex),
      };
    })
    .sort((a, b) => b.count - a.count || b.actors - a.actors);

  // ---- failing params ----
  const fp = new Map<string, { tool: string; param: string; count: number; example_error?: string }>();
  for (const e of calls) {
    for (const p of [...(e.bad_params ?? []), ...(e.unknown_params ?? []).map((x) => `${x} (unknown)`)]) {
      const k = `${e.tool}\u0000${p}`;
      const row = fp.get(k) ?? { tool: e.tool, param: p, count: 0, ...(e.error ? { example_error: short(e.error, 120) } : {}) };
      row.count++;
      fp.set(k, row);
    }
  }
  const failing_params = [...fp.values()].sort((a, b) => b.count - a.count);

  // ---- never used ----
  const used = new Set([...calls.filter((e) => e.via === 'mcp' || e.via === 'chat'), ...limits].map((e) => e.tool));
  const never_used = calls.some((e) => e.via === 'mcp') ? opts.tools.filter((t) => !used.has(t)).sort() : [];

  // ---- ideas ----
  const sc = new Map<string, { template: string; params: string[]; builds: number; projects: Set<string>; example?: string }>();
  for (const e of builds.filter((b) => b.ok)) {
    const keys = e.params && typeof e.params === 'object' ? Object.keys(e.params as object).sort() : [];
    const k = `${e.template}\u0000${keys.join(',')}`;
    const row = sc.get(k) ?? { template: e.template ?? '', params: keys, builds: 0, projects: new Set<string>(), example: short(e.params, 200) };
    row.builds++;
    if (e.project) row.projects.add(e.project);
    sc.set(k, row);
  }
  const scene_combos = [...sc.values()]
    .filter((r) => r.builds >= 2)
    .map((r) => ({ template: r.template, params: r.params, builds: r.builds, projects: r.projects.size, ...(r.example ? { example: r.example } : {}) }))
    .sort((a, b) => b.projects - a.projects || b.builds - a.builds);
  const combos = (tool: string, field: 'combined' | 'ids') => {
    const m = new Map<string, number>();
    for (const e of details) {
      const list = (e.params as Record<string, unknown> | undefined)?.[field];
      if (e.tool === tool && Array.isArray(list) && list.length > 1) {
        const k = [...list].map(String).sort().join(' + ');
        m.set(k, (m.get(k) ?? 0) + 1);
      }
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const recipe_combos = combos('get_recipe', 'combined').map(([k, count]) => ({ recipes: k.split(' + '), count }));
  const idea_combos = combos('get_idea', 'ids').map(([k, count]) => ({ ideas: k.split(' + '), count }));
  const gm = new Map<string, number>();
  for (const e of details) {
    const p = e.params as { gap?: boolean; query?: string } | undefined;
    if (e.tool === 'search_ideas' && p?.gap && p.query) gm.set(p.query.toLowerCase(), (gm.get(p.query.toLowerCase()) ?? 0) + 1);
  }
  const gaps = [...gm.entries()].map(([query, count]) => ({ query, count })).sort((a, b) => b.count - a.count);

  // ---- limitations ----
  const lm = new Map<string, { text: string; kind?: string; about?: string; count: number }>();
  for (const e of limits) {
    const k = `${e.category ?? ''}\u0000${(e.text ?? '').toLowerCase().replace(/\s+/g, ' ').trim()}`;
    const row = lm.get(k) ?? { text: e.text ?? '', ...(e.category ? { kind: e.category } : {}), ...(e.about ? { about: e.about } : {}), count: 0 };
    row.count++;
    lm.set(k, row);
  }
  const limitations = [...lm.values()].sort((a, b) => b.count - a.count);

  const edits = calls.filter((e) => e.edit && e.ok).length;
  const undone = frictionRecords.filter((e) => e.friction?.includes('user_undo')).length + calls.filter((e) => e.friction?.includes('ai_undo')).length;
  const errors = usage.filter((e) => !e.ok).length;
  return {
    period: { since, until, days: Math.round(((opts.until ?? new Date()).getTime() - opts.since.getTime()) / 864e5) },
    totals: {
      calls: calls.length,
      mcp: calls.filter((e) => e.via === 'mcp').length,
      rest: calls.filter((e) => e.via === 'rest').length,
      chat: calls.filter((e) => e.via === 'chat').length,
      actors: new Set(usage.map((e) => e.actor)).size,
      projects: new Set(usage.map((e) => e.project).filter(Boolean)).size,
      errors,
      error_rate: pct(errors, usage.length),
      edits,
      edits_undone: undone,
      kept_rate: edits ? pct(Math.max(0, edits - undone), edits) : null,
      limitations: limits.length,
      detail_records: details.length,
    },
    tools: tools.slice(0, top + 5),
    templates: templates.slice(0, top),
    recipes: recipes.slice(0, top),
    frictions: frictions.slice(0, top + 5),
    failing_params: failing_params.slice(0, top),
    never_used,
    ideas: { scene_combos: scene_combos.slice(0, top), recipe_combos: recipe_combos.slice(0, top), idea_combos: idea_combos.slice(0, 5), gaps: gaps.slice(0, top) },
    limitations: limitations.slice(0, top),
  };
}

const cell = (v: unknown) => String(v ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');

/** The report as Markdown (English, under ~200 lines). */
export function reportMarkdown(r: VaultReport): string {
  const t = r.totals;
  const out: string[] = [];
  const table = (head: string[], rows: unknown[][]) => {
    if (!rows.length) {
      out.push('_none_', '');
      return;
    }
    out.push(`| ${head.join(' | ')} |`, `|${head.map(() => '---').join('|')}|`, ...rows.map((row) => `| ${row.map(cell).join(' | ')} |`), '');
  };
  out.push(`# Idea vault report`, '', `${r.period.since.slice(0, 10)} to ${r.period.until.slice(0, 10)} (${r.period.days} days)`, '');
  out.push(
    t.calls
      ? `- Calls: ${t.calls} (MCP ${t.mcp}, chat ${t.chat}, REST ${t.rest}) from ${t.actors} clients on ${t.projects} projects; errors ${t.errors} (${t.error_rate}%).`
      : `- No call records in this period (a vault from before them): the tables below use the detail records.`,
    `- AI edits: ${t.edits}; undone right after (by the user or the AI): ${t.edits_undone}${t.kept_rate === null ? '' : `; kept ${t.kept_rate}%`}.`,
    `- Limitations reported: ${t.limitations}. Detail records (scenes, ideas, references, brand): ${t.detail_records}.`,
    '',
  );
  out.push('## Most used tools', '');
  table(['tool', 'calls', 'errors', 'error %', 'p50 ms', 'p95 ms'], r.tools.map((x) => [x.tool, x.calls, x.errors, x.error_rate, x.p50_ms ?? '-', x.p95_ms ?? '-']));
  out.push('## Templates and recipes', '');
  table(['template', 'builds', 'failed', 'projects'], r.templates.map((x) => [x.template, x.builds, x.failed, x.projects]));
  if (r.recipes.length) table(['recipe opened', 'times'], r.recipes.map((x) => [x.recipe, x.opened]));
  out.push('## Most repeated frictions', '');
  if (!r.frictions.length) out.push('_none_', '');
  r.frictions.forEach((f, i) => {
    out.push(`${i + 1}. **${f.tool}** - ${f.signal} x${f.count} (${f.actors} client${f.actors === 1 ? '' : 's'})`);
    if (f.example_error) out.push(`   - error: ${f.example_error}`);
    if (f.example_params) out.push(`   - params: \`${f.example_params.replace(/`/g, "'")}\``);
    if (f.suggest?.length) out.push(`   - did you mean: ${f.suggest.join('; ')}`);
    out.push(`   - fix: ${f.fix}`);
  });
  out.push('');
  out.push('## Failing params', '');
  table(['tool', 'param', 'count', 'example error'], r.failing_params.map((x) => [x.tool, x.param, x.count, x.example_error ?? '']));
  out.push('## Tools never used', '');
  out.push(r.never_used.length ? r.never_used.join(', ') : '_none (or no MCP calls in this period)_', '');
  out.push('## Best new ideas', '', 'Repeated successful scene builds (template + the params set):', '');
  table(['template', 'params set', 'builds', 'projects'], r.ideas.scene_combos.map((x) => [x.template, x.params.join(', '), x.builds, x.projects]));
  if (r.ideas.recipe_combos.length) table(['recipes combined', 'times'], r.ideas.recipe_combos.map((x) => [x.recipes.join(' + '), x.count]));
  if (r.ideas.idea_combos.length) table(['ideas combined', 'times'], r.ideas.idea_combos.map((x) => [x.ideas.join(' + '), x.count]));
  out.push('Searches with no match (catalogue gaps):', '');
  table(['query', 'times'], r.ideas.gaps.map((x) => [x.query, x.count]));
  out.push('## Limitations reported', '');
  table(['what could not be done', 'kind', 'tool', 'times'], r.limitations.map((x) => [x.text, x.kind ?? '', x.about ?? '', x.count]));
  return out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n';
}
