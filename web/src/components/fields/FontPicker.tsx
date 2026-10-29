// Picker for `font` params: the effect's bundled quick picks, the project's own fonts (upload, delete) and the whole
// free catalogue (search, category and script filters, a virtualised list with every family drawn in its own
// font, loaded lazily). The value it writes is a font ref (src/api/fontRef.ts); one pick = one undo step.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Italic, Loader2, Search, Trash2, Upload, X } from 'lucide-react';
import type { FontFamily, UserFont } from '../../api/types';
import {
  BUNDLED, CATEGORIES, FONT_EXTS, SCRIPTS, checkFontFile, fontLabel, formatFontRef, nearestStyle, parseFontRef, sampleFor, userFontRef, weightName,
} from '../../api/fontRef';
import { api } from '../../api';
import { reloadProjectFonts, useFamilyInfo, useFontFace, useFontSearch, useProjectFonts } from '../../state/fonts';
import { useEditor } from '../../state/store';
import { Select } from './Select';
import { hasFiles } from '../upload/files';
import { markHandled } from '../upload/DropLayer';
import './font-picker.css';

interface Props {
  value: unknown;
  /** the effect's bundled quick picks */
  options: readonly string[];
  /** the effect's default, shown while the param is unset */
  defaultValue?: unknown;
  /** several clips with different values (multi-selection inspector) */
  mixed?: boolean;
  id?: string;
  /** a font ref, or null = back to the default */
  onChange(v: string | null): void;
}

/** under a font field (the catalog's help is written for the AI and lists the ref syntax) */
export const FONT_FIELD_HELP = 'any free font or one of yours; characters a font lacks fall back to a font of their script';

type Tab = 'set' | 'yours' | 'all';

type Item =
  | { t: 'default' }
  | { t: 'bundled'; key: string }
  | { t: 'user'; font: UserFont }
  | { t: 'family'; f: FontFamily }
  | { t: 'searchAll' };

const ROW = 34;
/** families whose files are large (CJK): drawn in their own font only when highlighted or chosen */
const HEAVY = new Set(['japanese', 'korean', 'chinese-simplified', 'chinese-traditional', 'chinese-hongkong']);
const fold = (s: string) => s.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase();

/** inline style that draws text in a loaded face, else in the named family if this machine has it, else the UI font */
function faceStyle(face: string | null, family?: string, weight?: number, italic?: boolean): React.CSSProperties {
  if (face) return { fontFamily: `"${face}", var(--font)` };
  if (!family) return {};
  return { fontFamily: `"${family}", var(--font)`, fontWeight: weight, fontStyle: italic ? 'italic' : undefined };
}

/** the file ref that shows a value in its own font */
function faceRefOf(value: string, options: readonly string[]): string | null {
  const r = parseFontRef(value, options);
  if (r.kind === 'none') return null;
  if (r.kind === 'bundled') return r.key;
  if (r.kind === 'user') return userFontRef(r.name);
  return formatFontRef(r.family, r.weight, r.italic);
}

function fallbackOf(value: string, options: readonly string[]): { family?: string; weight?: number; italic?: boolean } {
  const r = parseFontRef(value, options);
  if (r.kind === 'bundled') return BUNDLED[r.key] ?? {};
  if (r.kind === 'family') return { family: r.family, weight: r.weight, italic: r.italic };
  return {};
}

export function FontPicker({ value, options, defaultValue, mixed, id, onChange }: Props) {
  const project = useEditor((s) => s.projectId);
  const v = value === undefined || value === null ? '' : String(value);
  const def = defaultValue === undefined || defaultValue === null ? '' : String(defaultValue);
  const shown = v || (mixed ? '' : def);
  const [open, setOpen] = useState<{ q: string } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const face = useFontFace(shown ? faceRefOf(shown, options) : null, project);
  const fb = fallbackOf(shown, options);
  const cur = parseFontRef(v, options);
  const label = mixed && !v ? 'mixed' : fontLabel(shown, options) || 'default';

  const close = (refocus = true) => {
    setOpen(null);
    if (refocus) btn.current?.focus();
  };

  return (
    <div className="fp">
      <button
        ref={btn}
        id={id}
        type="button"
        className={`select fp-trigger ${open ? 'open' : ''}`}
        aria-haspopup="dialog"
        aria-expanded={!!open}
        title={v ? v : def ? `default: ${def}` : undefined}
        onClick={() => (open ? close() : setOpen({ q: '' }))}
        onKeyDown={(e) => {
          if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
            e.preventDefault();
            e.stopPropagation();
            setOpen({ q: '' });
          } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
            // type to search: opens on "All fonts" with what was typed
            e.preventDefault();
            e.stopPropagation();
            setOpen({ q: e.key });
          }
        }}
      >
        <span className={`select-value ellipsis fp-trigger-name ${mixed && !v ? 'muted' : ''}`} style={faceStyle(face, fb.family, fb.weight, fb.italic)}>
          {label}
        </span>
        {!v && !mixed && def && <span className="fp-tag">default</span>}
        <ChevronDown size={13} className="select-chev" />
      </button>
      {cur.kind === 'family' && (
        <InlineStyle family={cur.family} weight={cur.weight} italic={cur.italic} onChange={(w, it) => onChange(formatFontRef(cur.family, w, it))} />
      )}
      {open && (
        <FontPopover
          anchor={btn.current}
          initialQuery={open.q}
          value={v}
          def={def}
          options={options}
          project={project}
          onPick={(ref, keepOpen) => {
            if (ref !== (v || null)) onChange(ref);
            if (!keepOpen) close();
          }}
          onClose={close}
        />
      )}
    </div>
  );
}

/** weight + italic of a catalogue family, limited to the styles it has */
function StyleControls({ f, weight, italic, onChange, small = true }: { f: FontFamily; weight: number; italic: boolean; onChange(w: number, it: boolean): void; small?: boolean }) {
  const canItalic = f.italics.includes(weight);
  return (
    <div className="fp-style">
      <Select
        small={small}
        className="fp-weight"
        ariaLabel={`Weight of ${f.family}`}
        value={String(weight)}
        options={(f.weights.includes(weight) ? f.weights : [...f.weights, weight].sort((a, b) => a - b)).map((w) => ({
          value: String(w),
          label: `${w} ${weightName(w)}`,
          hint: f.italics.includes(w) ? 'italic too' : undefined,
          disabled: !f.weights.includes(w),
        }))}
        onChange={(s) => {
          const w = Number(s);
          onChange(w, italic && f.italics.includes(w));
        }}
      />
      <button
        type="button"
        className={`icon-btn fp-italic ${italic ? 'on' : ''}`}
        aria-pressed={italic}
        disabled={!canItalic && !italic}
        title={canItalic ? (italic ? 'Upright' : 'Italic') : `${f.family} has no italic at ${weight}`}
        onClick={() => onChange(weight, !italic && canItalic)}
      >
        <Italic size={13} />
      </button>
    </div>
  );
}

/** under the closed picker, for a catalogue family: its weight and italic */
function InlineStyle({ family, weight, italic, onChange }: { family: string; weight: number; italic: boolean; onChange(w: number, it: boolean): void }) {
  const f = useFamilyInfo(family);
  if (!f) return null;
  return (
    <div className="fp-inline-style">
      <span className="muted small">Style</span>
      <StyleControls f={f} weight={weight} italic={italic} onChange={onChange} />
    </div>
  );
}

interface PopoverProps {
  anchor: HTMLElement | null;
  initialQuery: string;
  value: string;
  def: string;
  options: readonly string[];
  project: string | null;
  onPick(ref: string | null, keepOpen?: boolean): void;
  onClose(refocus?: boolean): void;
}

interface UploadItem {
  id: number;
  name: string;
  loaded: number;
  total: number;
  error: string | null;
  ctl: AbortController | null;
}

let uploadSeq = 0;

function FontPopover({ anchor, initialQuery, value, def, options, project, onPick, onClose }: PopoverProps) {
  const cur = parseFontRef(value, options);
  const effective = parseFontRef(value || def, options);
  const [tab, setTab] = useState<Tab>(() => (initialQuery ? 'all' : cur.kind === 'user' ? 'yours' : cur.kind === 'family' ? 'all' : 'set'));
  const [q, setQ] = useState(initialQuery);
  const [search, searcher] = useFontSearch({ q: initialQuery });
  const { fonts: userFonts, error: userError } = useProjectFonts(project);
  const [active, setActive] = useState(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(300);
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [delBusy, setDelBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const keyNav = useRef(false);
  const listId = useId();

  // where: under the trigger (above when there is more room there), as wide as fits
  const [pos] = useState(() => {
    const b = anchor?.getBoundingClientRect() ?? { left: 8, top: 8, bottom: 40, width: 300 };
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const width = Math.min(vw - 16, Math.max(300, Math.min(400, b.width + 60)));
    const below = vh - b.bottom - 8;
    const above = b.top - 8;
    const up = below < 340 && above > below;
    const maxH = Math.max(220, Math.min(460, up ? above : below));
    const left = Math.max(8, Math.min(b.left, vw - width - 8));
    return { left, width, maxH, up, top: up ? b.top - 4 : b.bottom + 4 };
  });

  // what each tab lists
  const needle = fold(q.trim());
  const items: Item[] = useMemo(() => {
    if (tab === 'set') {
      const out: Item[] = [];
      if (def && (!needle || fold(`default ${fontLabel(def, options)}`).includes(needle))) out.push({ t: 'default' });
      for (const k of options) {
        const b = BUNDLED[k];
        if (!needle || fold(`${b?.label ?? k} ${b?.family ?? ''} ${k}`).includes(needle)) out.push({ t: 'bundled', key: k });
      }
      if (needle && out.length === 0) out.push({ t: 'searchAll' });
      return out;
    }
    if (tab === 'yours') {
      const out: Item[] = (userFonts ?? []).filter((f) => !needle || fold(`${f.name} ${f.family}`).includes(needle)).map((font) => ({ t: 'user', font }));
      if (needle && out.length === 0) out.push({ t: 'searchAll' });
      return out;
    }
    return search.families.map((f) => ({ t: 'family', f }));
  }, [tab, needle, def, options, userFonts, search.families]);

  const isSelected = (it: Item): boolean => {
    if (it.t === 'default') return !value;
    if (it.t === 'bundled') return cur.kind === 'bundled' && cur.key === it.key;
    if (it.t === 'user') return cur.kind === 'user' && cur.name === it.font.name;
    if (it.t === 'family') return cur.kind === 'family' && cur.family.toLowerCase() === it.f.family.toLowerCase();
    return false;
  };

  // the highlighted row starts on the current value
  useEffect(() => {
    const i = items.findIndex(isSelected);
    setActive(Math.max(0, i));
    const top = i > 0 ? Math.max(0, i * ROW - ROW * 2) : 0;
    setScrollTop(top);
    if (list.current) list.current.scrollTop = top;
    // when the list changes kind or first arrives, not on every page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, needle, items.length > 0]);

  useLayoutEffect(() => {
    input.current?.focus({ preventScroll: true });
  }, []);

  useLayoutEffect(() => {
    const el = list.current;
    if (!el) return;
    const measure = () => setViewH(el.clientHeight || 300);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [tab]);

  // close on a click outside (the dropdowns of the filters are part of it), on resize and on page scroll
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const inside = (t: EventTarget | null) =>
      !!t && t instanceof Node && (!!root.current?.contains(t) || !!anchor?.contains(t) || !!(t instanceof Element && t.closest('.select-list')));
    const off = (e: Event) => {
      if (!inside(e.target)) closeRef.current(false);
    };
    const opened = performance.now();
    const reflow = (e: Event) => {
      // scroll events arrive a frame late: one caused by bringing the field into view does not close it
      if (e.type === 'scroll' && (inside(e.target) || performance.now() - opened < 250)) return;
      closeRef.current(false);
    };
    window.addEventListener('pointerdown', off, true);
    window.addEventListener('resize', reflow);
    window.addEventListener('scroll', reflow, true);
    return () => {
      window.removeEventListener('pointerdown', off, true);
      window.removeEventListener('resize', reflow);
      window.removeEventListener('scroll', reflow, true);
    };
  }, [anchor]);

  // keep the highlighted row in view (keyboard)
  useEffect(() => {
    if (!keyNav.current) return;
    keyNav.current = false;
    const el = list.current;
    if (!el) return;
    const top = active * ROW;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW - el.clientHeight;
  }, [active]);

  // next page of the catalogue when the end comes into view
  useEffect(() => {
    if (tab !== 'all') return;
    if (scrollTop + viewH > items.length * ROW - ROW * 6) searcher.more();
  }, [tab, scrollTop, viewH, items.length, searcher]);

  const searchAll = () => {
    setTab('all');
    searcher.set({ q }, true);
  };

  const refFor = (it: Item): string | null => {
    if (it.t === 'default') return null;
    if (it.t === 'bundled') return it.key;
    if (it.t === 'user') return userFontRef(it.font.name);
    if (it.t === 'family') {
      // keep the weight / italic in use where the family has it
      const want = effective.kind === 'family' ? effective : effective.kind === 'bundled' ? { weight: BUNDLED[effective.key]?.weight ?? 400, italic: !!BUNDLED[effective.key]?.italic } : { weight: 400, italic: false };
      if (cur.kind === 'family' && cur.family.toLowerCase() === it.f.family.toLowerCase()) return value;
      const s = nearestStyle(it.f, want.weight, want.italic);
      return formatFontRef(it.f.family, s.weight, s.italic);
    }
    return null;
  };

  const choose = (i: number) => {
    const it = items[i];
    if (!it) return;
    if (it.t === 'searchAll') return searchAll();
    onPick(refFor(it));
  };

  const move = (d: number) => {
    if (!items.length) return;
    keyNav.current = true;
    setActive((a) => Math.max(0, Math.min(items.length - 1, a + d)));
  };

  const onKey = (e: React.KeyboardEvent) => {
    e.stopPropagation();
    const onButton = (e.target as HTMLElement).tagName === 'BUTTON';
    if (e.key === 'Escape') {
      if (confirmDel) setConfirmDel(null);
      else onClose();
    } else if (onButton) return;
    else if (e.key === 'ArrowDown') move(1);
    else if (e.key === 'ArrowUp') move(-1);
    else if (e.key === 'PageDown') move(Math.max(1, Math.floor(viewH / ROW) - 1));
    else if (e.key === 'PageUp') move(-Math.max(1, Math.floor(viewH / ROW) - 1));
    else if (e.key === 'Enter') choose(active);
    else return;
    e.preventDefault();
  };

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'set', label: 'In this set', count: options.length },
    { id: 'yours', label: 'Your fonts', count: userFonts?.length },
    { id: 'all', label: 'All fonts', count: search.total || undefined },
  ];

  // ---- uploads ----
  const upload = (files: File[]) => {
    if (!project) return;
    for (const file of files) {
      const id = ++uploadSeq;
      const bad = checkFontFile(file.name, file.size);
      const ctl = bad ? null : new AbortController();
      setUploads((u) => [...u, { id, name: file.name, loaded: 0, total: file.size, error: bad, ctl }]);
      if (bad || !ctl) continue;
      api()
        .uploadFont(project, file, file.name, (loaded, total) => setUploads((u) => u.map((x) => (x.id === id ? { ...x, loaded, total } : x))), ctl.signal)
        .then(() => {
          setUploads((u) => u.filter((x) => x.id !== id));
          void reloadProjectFonts(project);
        })
        .catch((err: Error) => {
          if (err.name === 'AbortError') return setUploads((u) => u.filter((x) => x.id !== id));
          setUploads((u) => u.map((x) => (x.id === id ? { ...x, error: `${file.name}: ${err.message}`, ctl: null } : x)));
        });
    }
  };

  const remove = async (name: string) => {
    if (!project) return;
    setDelBusy(true);
    try {
      await api().deleteFont(project, name);
      setConfirmDel(null);
      void reloadProjectFonts(project);
    } catch (err) {
      setUploads((u) => [...u, { id: ++uploadSeq, name, loaded: 0, total: 0, error: `Could not delete ${name}: ${(err as Error).message}`, ctl: null }]);
      setConfirmDel(null);
    } finally {
      setDelBusy(false);
    }
  };

  const activeItem = items[active];
  const footFamily = tab === 'all' && activeItem?.t === 'family' ? activeItem.f : null;
  const footStyle = (() => {
    if (!footFamily) return null;
    const r = refFor({ t: 'family', f: footFamily });
    const p = r ? parseFontRef(r) : null;
    return p && p.kind === 'family' ? p : { weight: 400, italic: false };
  })();

  // virtual window
  const first = Math.max(0, Math.floor(scrollTop / ROW) - 4);
  const last = Math.min(items.length, Math.ceil((scrollTop + viewH) / ROW) + 4);
  const script = search.filters.script;

  const host = (document.fullscreenElement as HTMLElement | null) ?? document.body;
  return createPortal(
    <div
      ref={root}
      className={`fp-pop ${pos.up ? 'up' : ''}`}
      role="dialog"
      aria-label="Choose a font"
      style={{ left: pos.left, width: pos.width, maxHeight: pos.maxH, top: pos.up ? undefined : pos.top, bottom: pos.up ? window.innerHeight - pos.top : undefined }}
      onKeyDown={onKey}
    >
      <div className="search fp-search">
        <Search size={13} />
        <input
          ref={input}
          value={q}
          placeholder={tab === 'all' ? 'Search every free font' : tab === 'yours' ? 'Search your fonts' : 'Search this set'}
          aria-label="Search fonts"
          role="combobox"
          aria-expanded
          aria-controls={listId}
          aria-activedescendant={items.length ? `${listId}-${active}` : undefined}
          onChange={(e) => {
            setQ(e.target.value);
            searcher.set({ q: e.target.value });
          }}
        />
        {q && (
          <button
            type="button"
            className="icon-btn fp-clear"
            title="Clear"
            onClick={() => {
              setQ('');
              searcher.set({ q: '' }, true);
              input.current?.focus();
            }}
          >
            <X size={12} />
          </button>
        )}
      </div>
      <div className="fp-tabs" role="tablist">
        {tabs.map((t, i) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={`fp-tab ${tab === t.id ? 'on' : ''}`}
            onClick={() => setTab(t.id)}
            onKeyDown={(e) => {
              if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
              e.preventDefault();
              const n = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
              setTab(n.id);
              (e.currentTarget.parentElement?.children[tabs.indexOf(n)] as HTMLElement | undefined)?.focus();
            }}
          >
            <span className="ellipsis">{t.label}</span>
            {t.count !== undefined && <span className="fp-count">{t.count > 999 ? `${(t.count / 1000).toFixed(1)}k` : t.count}</span>}
          </button>
        ))}
      </div>

      {tab === 'all' && (
        <div className="fp-filters">
          <Select
            small
            ariaLabel="Category"
            value={search.filters.category}
            options={[{ value: '', label: 'Any style' }, ...CATEGORIES.map((c) => ({ value: c.value, label: c.label }))]}
            onChange={(c) => searcher.set({ category: c })}
          />
          <Select
            small
            ariaLabel="Script or language"
            value={search.filters.script}
            options={[{ value: '', label: 'Any script' }, ...SCRIPTS.map((s) => ({ value: s.value, label: s.label }))]}
            onChange={(s) => searcher.set({ script: s })}
          />
        </div>
      )}

      {tab === 'yours' && (
        <div
          className={`fp-drop ${dragOver ? 'over' : ''}`}
          onDragOver={(e) => {
            if (!hasFiles(e.dataTransfer)) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'copy';
            if (!dragOver) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            setDragOver(false);
            if (!hasFiles(e.dataTransfer)) return;
            e.preventDefault();
            markHandled(e);
            upload([...e.dataTransfer.files]);
          }}
        >
          {project ? (
            <>
              <button type="button" className="btn btn-small" onClick={() => fileInput.current?.click()}>
                <Upload size={12} /> Upload font
              </button>
              <span className="muted small fp-drop-hint">or drop .ttf .otf .woff .woff2 (up to 20 MB) here</span>
              <input
                ref={fileInput}
                type="file"
                hidden
                multiple
                accept={FONT_EXTS.join(',')}
                onChange={(e) => {
                  upload([...(e.target.files ?? [])]);
                  e.target.value = '';
                }}
              />
            </>
          ) : (
            <span className="muted small">Open a project to add your own fonts.</span>
          )}
        </div>
      )}
      {tab === 'yours' && uploads.length > 0 && (
        <div className="fp-uploads">
          {uploads.map((u) => (
            <div key={u.id} className={`fp-upload ${u.error ? 'bad' : ''}`}>
              <span className="ellipsis grow small">{u.error ?? u.name}</span>
              {!u.error && (
                <div className="progress thin fp-progress" aria-label={`Uploading ${u.name}`}>
                  <div className="progress-bar" style={{ width: `${u.total ? Math.round((100 * u.loaded) / u.total) : 0}%` }} />
                </div>
              )}
              <button
                type="button"
                className="icon-btn"
                title={u.error ? 'Dismiss' : 'Cancel upload'}
                onClick={() => (u.ctl ? u.ctl.abort() : setUploads((x) => x.filter((y) => y.id !== u.id)))}
              >
                <X size={12} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div
        ref={list}
        id={listId}
        role="listbox"
        className="fp-list"
        onScroll={(e) => setScrollTop(e.currentTarget.scrollTop)}
        onMouseDown={(e) => {
          // keep typing in the search box while picking with the mouse
          if (!(e.target as HTMLElement).closest('button')) e.preventDefault();
        }}
      >
        <div style={{ height: items.length * ROW, position: 'relative' }}>
          {items.slice(first, last).map((it, k) => {
            const i = first + k;
            const sel = isSelected(it);
            const common = {
              id: `${listId}-${i}`,
              active: i === active,
              selected: sel,
              top: i * ROW,
              onHover: () => setActive(i),
              onPick: () => choose(i),
            };
            if (it.t === 'default') return <DefaultRow key="default" {...common} def={def} options={options} project={project} />;
            if (it.t === 'bundled') return <BundledRow key={`b-${it.key}`} {...common} kind={it.key} project={project} />;
            if (it.t === 'user')
              return (
                <UserRow
                  key={`u-${it.font.name}`}
                  {...common}
                  font={it.font}
                  project={project}
                  confirming={confirmDel === it.font.name}
                  busy={delBusy}
                  onAskDelete={() => setConfirmDel(it.font.name)}
                  onDelete={() => void remove(it.font.name)}
                  onCancelDelete={() => setConfirmDel(null)}
                />
              );
            if (it.t === 'family') return <FamilyRow key={`f-${it.f.family}`} {...common} f={it.f} script={script} />;
            return (
              <div key="search-all" {...rowProps(common)} className={`fp-row fp-row-cta ${common.active ? 'active' : ''}`}>
                <Search size={12} />
                <span className="ellipsis">Search all fonts for "{q.trim()}"</span>
              </div>
            );
          })}
        </div>
        {tab === 'yours' && userFonts !== null && !userFonts.length && !needle && (
          <div className="fp-empty muted small">No fonts of yours in this project yet. Only this project can use them.</div>
        )}
        {tab === 'yours' && userError && <div className="fp-empty small fp-err">{userError}</div>}
        {tab === 'all' && search.error && <div className="fp-empty small fp-err">{search.error}</div>}
        {tab === 'all' && !search.loading && !search.error && !items.length && <div className="fp-empty muted small">No family matches.</div>}
        {tab === 'all' && search.loading && (
          <div className="fp-empty muted small">
            <Loader2 size={12} className="spin" /> Searching…
          </div>
        )}
      </div>

      {footFamily && footStyle && (
        <div className="fp-foot">
          <span className="ellipsis grow small" title={footFamily.family}>
            {footFamily.family} <span className="muted">{footFamily.styles.length} style{footFamily.styles.length === 1 ? '' : 's'}</span>
          </span>
          <StyleControls f={footFamily} weight={footStyle.weight} italic={footStyle.italic} onChange={(w, it) => onPick(formatFontRef(footFamily.family, w, it), true)} />
        </div>
      )}
    </div>,
    host,
  );
}

interface RowCommon {
  id: string;
  active: boolean;
  selected: boolean;
  top: number;
  onHover(): void;
  onPick(): void;
}

function rowProps(c: RowCommon) {
  return {
    id: c.id,
    role: 'option' as const,
    'aria-selected': c.selected,
    style: { top: c.top, height: ROW },
    onPointerEnter: c.onHover,
    onClick: c.onPick,
  };
}

function rowClass(c: RowCommon, extra = '') {
  return `fp-row ${c.active ? 'active' : ''} ${c.selected ? 'selected' : ''} ${extra}`;
}

function Tick({ on }: { on: boolean }) {
  return <span className="select-check">{on && <Check size={12} />}</span>;
}

function DefaultRow({ def, options, project, ...c }: RowCommon & { def: string; options: readonly string[]; project: string | null }) {
  const face = useFontFace(faceRefOf(def, options), project);
  const fb = fallbackOf(def, options);
  return (
    <div {...rowProps(c)} className={rowClass(c)}>
      <Tick on={c.selected} />
      <span className="fp-name ellipsis" style={faceStyle(face, fb.family, fb.weight, fb.italic)}>
        {fontLabel(def, options)}
      </span>
      <span className="fp-meta">default</span>
    </div>
  );
}

function BundledRow({ kind, project, ...c }: RowCommon & { kind: string; project: string | null }) {
  const b = BUNDLED[kind];
  const face = useFontFace(kind, project);
  return (
    <div {...rowProps(c)} className={rowClass(c)} title={b ? `${b.family} ${b.weight}${b.italic ? ' italic' : ''} (${kind})` : kind}>
      <Tick on={c.selected} />
      <span className="fp-name ellipsis" style={faceStyle(face, b?.family, b?.weight, b?.italic)}>
        {b?.label ?? kind}
      </span>
      <span className="fp-meta ellipsis">{b ? b.family : kind}</span>
    </div>
  );
}

function UserRow({
  font, project, confirming, busy, onAskDelete, onDelete, onCancelDelete, ...c
}: RowCommon & { font: UserFont; project: string | null; confirming: boolean; busy: boolean; onAskDelete(): void; onDelete(): void; onCancelDelete(): void }) {
  const face = useFontFace(userFontRef(font.name), project);
  if (confirming)
    return (
      <div {...rowProps(c)} onClick={undefined} className={rowClass(c, 'fp-row-confirm')}>
        <span className="ellipsis grow small">Delete {font.name}? Clips using it fall back to another font.</span>
        <button type="button" className="btn btn-small btn-danger" disabled={busy} onClick={onDelete}>
          {busy ? <Loader2 size={12} className="spin" /> : 'Delete'}
        </button>
        <button type="button" className="btn btn-small" disabled={busy} onClick={onCancelDelete}>
          Keep
        </button>
      </div>
    );
  const style = [font.weight && font.weight !== 400 ? String(font.weight) : '', font.italic ? 'italic' : ''].filter(Boolean).join(' ');
  return (
    <div {...rowProps(c)} className={rowClass(c)} title={`user:${font.name}${font.scripts?.length ? ` · ${font.scripts.join(', ')}` : ''}`}>
      <Tick on={c.selected} />
      <span className="fp-name ellipsis" style={faceStyle(face)}>
        {font.name}
      </span>
      <span className="fp-meta ellipsis">{[font.family !== font.name ? font.family : '', style].filter(Boolean).join(' ')}</span>
      <button
        type="button"
        className="icon-btn danger-hover fp-del"
        title={`Delete ${font.name} from this project`}
        onClick={(e) => {
          e.stopPropagation();
          onAskDelete();
        }}
      >
        <Trash2 size={12} />
      </button>
    </div>
  );
}

const CATEGORY_SHORT: Record<string, string> = { 'Sans Serif': 'Sans', Serif: 'Serif', Display: 'Display', Handwriting: 'Hand', Monospace: 'Mono' };

function FamilyRow({ f, script, ...c }: RowCommon & { f: FontFamily; script: string }) {
  const heavy = f.scripts.some((s) => HEAVY.has(s));
  const s = nearestStyle(f, 400, false);
  const face = useFontFace(formatFontRef(f.family, s.weight, s.italic), null, !heavy || c.active || c.selected);
  const sample = sampleFor(f, script);
  return (
    <div {...rowProps(c)} className={rowClass(c)} title={`${f.family} · ${f.category} · ${f.scripts.join(', ')}`}>
      <Tick on={c.selected} />
      <span className="fp-name ellipsis" style={faceStyle(face, f.family, s.weight)}>
        {f.family}
      </span>
      {sample && (
        <span className="fp-sample ellipsis" style={faceStyle(face, f.family, s.weight)}>
          {sample}
        </span>
      )}
      <span className="fp-meta">{CATEGORY_SHORT[f.category] ?? f.category}</span>
    </div>
  );
}
