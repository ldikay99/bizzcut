// The Media tab is the project bin (like Premiere's Project panel): everything the edit contains, derived from the plan
// in memory (model/bin.ts) - the main video, every video / sound / picture the clips use (also files outside the
// project folder, with their "@t" frames), uploaded files nothing uses yet, the music, and the placed text, effects,
// transitions and grade. Sections collapse, a search narrows them, the list is virtualised (only the rows on screen are
// mounted). Click = select the clip(s) and put the playhead there; files can be put in the edit from here.
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  AudioLines,
  Blend,
  Camera,
  ChevronDown,
  ChevronRight,
  Clapperboard,
  Copy,
  FileQuestion,
  Image as ImageIcon,
  Layers,
  ListTree,
  Maximize2,
  Music,
  Palette,
  PictureInPicture2,
  Plus,
  Search,
  Type,
  Upload,
  X,
} from 'lucide-react';
import { useShallow } from 'zustand/react/shallow';
import { api } from '../../api';
import type { Asset } from '../../api/types';
import { EmptySearch } from '../../brand/Illustrations';
import { FileKindIcon } from '../../brand/FileIcons';
import { addMediaFiles, placeMedia, switchHere, syncWhole } from '../../lib/mediaAdd';
import { DND_ASSET, formatBytes, useUploads } from '../../lib/uploads';
import type { Bin, BinClip, BinFile, FileUse } from '../../model/bin';
import { binCount, deriveBin, filterBin, fmtSec, usageLine } from '../../model/bin';
import { parseMedia, serializeMedia } from '../../model/media';
import { clipName } from '../../model/plan';
import { TRACK_BY_ID } from '../../model/tracks';
import { formatTime, r4 } from '../../model/time';
import { mediaSource } from '../../preview/mediaSources';
import { select, updateClipParams, updateSettings } from '../../state/actions';
import { playback } from '../../state/playback';
import { toast, useEditor, usePlan, useWords } from '../../state/store';
import { refreshAssets } from '../../state/sync';
import { fileUrl, useFrameThumb } from '../inspector/MediaList';
import { useMediaUrl } from '../player/useMediaUrl';
import { pickFiles } from '../upload/files';
import { Select } from '../fields/Select';
import { UploadCard } from '../upload/UploadCard';
import { Art, useAssetEvents, useUseFile } from './AssetsSection';
import { assetDuration } from './mediaActions';
import { LaneIcon } from '../timeline/laneIcons';
import './styles-panel.css';
import './bin.css';

// ---------- the flat list the virtual scroller shows ----------
type Sec = 'video' | 'audio' | 'image' | 'text' | 'effects' | 'transitions' | 'grade' | 'other';
const SECTIONS: { id: Sec; title: string; icon: React.ReactNode; empty: string }[] = [
  { id: 'video', title: 'Video', icon: <Clapperboard size={14} />, empty: 'No video yet.' },
  { id: 'audio', title: 'Audio', icon: <Music size={14} />, empty: 'No music or sounds yet.' },
  { id: 'image', title: 'Images', icon: <ImageIcon size={14} />, empty: 'No pictures yet.' },
  { id: 'text', title: 'Text', icon: <Type size={14} />, empty: 'No text in the edit.' },
  { id: 'effects', title: 'Effects', icon: <Layers size={14} />, empty: 'No effects placed.' },
  { id: 'transitions', title: 'Transitions', icon: <Blend size={14} />, empty: 'No transitions placed.' },
  { id: 'grade', title: 'Grade', icon: <Palette size={14} />, empty: 'No grade placed.' },
  { id: 'other', title: 'Other files', icon: <FileQuestion size={14} />, empty: '' },
];

type Row =
  | { k: 'head'; key: string; h: number; sec: Sec; n: number; open: boolean }
  | { k: 'file'; key: string; h: number; f: BinFile }
  | { k: 'use'; key: string; h: number; f: BinFile; u: FileUse }
  | { k: 'clip'; key: string; h: number; c: BinClip }
  | { k: 'note'; key: string; h: number; text: string }
  | { k: 'look'; key: string; h: number; look: string };

const H = { head: 32, file: 62, use: 28, clip: 50, note: 30, look: 50 };

/** The whole-video colour looks (plan.grade); 'none' = the footage as it was shot. */
const LOOKS = [
  { value: 'none', label: 'None' },
  { value: 'creator', label: 'Creator' },
  { value: 'cinematic', label: 'Cinematic' },
  { value: 'natural', label: 'Natural' },
];
const LOOK_SAYS: Record<string, string> = {
  none: 'none: the video keeps its own colour',
  creator: 'clean, warm, punchy - on every frame',
  cinematic: 'darker, toned - on every frame',
  natural: 'balance only - on every frame',
};

function flatten(bin: Bin, closed: Set<string>, expanded: Set<string>, searching: boolean, look: string): Row[] {
  const rows: Row[] = [];
  for (const s of SECTIONS) {
    const list = bin[s.id] as (BinFile | BinClip)[];
    // the Grade section always holds the whole-video look (first row), so a colour is never hidden somewhere else
    const withLook = s.id === 'grade' && !searching;
    if (s.id === 'other' && !list.length) continue;
    if (searching && !list.length) continue;
    const open = searching || !closed.has(s.id);
    rows.push({ k: 'head', key: `h:${s.id}`, h: H.head, sec: s.id, n: list.length + (withLook && look !== 'none' ? 1 : 0), open });
    if (!open) continue;
    if (withLook) rows.push({ k: 'look', key: 'look', h: H.look, look });
    if (!list.length && !withLook) rows.push({ k: 'note', key: `n:${s.id}`, h: H.note, text: s.empty });
    for (const it of list) {
      if ('uses' in it) {
        rows.push({ k: 'file', key: `f:${it.id}`, h: H.file, f: it });
        if (expanded.has(it.id)) it.uses.forEach((u, i) => rows.push({ k: 'use', key: `u:${it.id}:${i}`, h: H.use, f: it, u }));
      } else rows.push({ k: 'clip', key: `c:${it.id}`, h: H.clip, c: it });
    }
  }
  return rows;
}

// ---------- picking ----------
/** select clips and put the playhead on the first of them (or where asked) */
function reveal(ids: string[], t: number) {
  select(ids);
  playback.seek(Math.max(0, t));
}

// ---------- thumbnails ----------
function Shot({ src, t, w = 96 }: { src: string | null; t: number | null; w?: number }) {
  const url = useFrameThumb(src, src ? t : null, w);
  return url ? <img src={url} alt="" draggable={false} /> : null;
}

function FileArt({ f, mainUrl, projectId }: { f: BinFile; mainUrl: string | null; projectId: string | null }) {
  if (f.main) {
    return (
      <>
        <FileKindIcon kind="video" size={22} />
        <Shot src={mainUrl} t={1} />
      </>
    );
  }
  if (f.asset) {
    const strip = mediaSource(f.asset.path)?.strip;
    if (f.kind === 'image' || (f.kind === 'video' && strip)) return <Art a={f.asset} kind={f.kind} />;
  }
  if (f.kind === 'video') {
    const at = f.uses.find((u) => u.ats.length)?.ats[0] ?? 1;
    return (
      <>
        <FileKindIcon kind="video" size={22} />
        <Shot src={fileUrl(projectId, f.path)} t={at} />
      </>
    );
  }
  if (f.kind === 'image') {
    return (
      <>
        <FileKindIcon kind="image" size={22} />
        <img src={fileUrl(projectId, f.path) ?? undefined} alt="" draggable={false} />
      </>
    );
  }
  return <FileKindIcon kind={f.kind === 'folder' ? 'other' : (f.kind as never)} size={26} />;
}

const fileMeta = (f: BinFile, duration: number | null, probe: string | null): string => {
  const bits: string[] = [];
  if (f.main) {
    if (probe) bits.push(probe);
    if (duration) bits.push(formatTime(duration));
    return bits.join(' - ');
  }
  bits.push(f.kind === 'lut' ? 'LUT' : f.kind);
  const d = f.asset ? assetDuration(f.asset) : null;
  if (d) bits.push(formatTime(d));
  if (f.asset?.size) bits.push(formatBytes(f.asset.size));
  return bits.join(' - ');
};

/** a file of the project, or - for a file outside it - a copy made in the project's assets first (media clips can only show files of their project) */
async function ensureAsset(f: BinFile, projectId: string | null): Promise<Asset | null> {
  if (f.asset) return f.asset;
  const imp = api().importAsset;
  if (!projectId || !imp) {
    toast('This server cannot copy files into the project', 'error');
    return null;
  }
  toast(`Copying ${f.name} into the project…`);
  try {
    const a = await imp(projectId, { path: f.path });
    void refreshAssets(projectId);
    return a;
  } catch (e) {
    toast(`${f.name} is outside the folders this server may read: add it with Upload (${(e as Error).message})`, 'error', 6000);
    return null;
  }
}

// ---------- rows ----------
const FileRow = memo(function FileRow({
  f,
  selected,
  open,
  duration,
  probe,
  mainUrl,
  projectId,
  useFile,
  v,
  onPick,
  onToggle,
}: {
  f: BinFile;
  selected: boolean;
  open: boolean;
  duration: number | null;
  probe: string | null;
  mainUrl: string | null;
  projectId: string | null;
  useFile: ReturnType<typeof useUseFile>;
  v: number;
  onPick(f: BinFile): void;
  onToggle(id: string): void;
}) {
  void v; // local copies and server media arriving redraw the art
  const media = f.kind === 'video' || f.kind === 'image' || f.kind === 'audio';
  const label = f.name.replace(/\.[^.]+$/, '');
  const dur = f.asset ? assetDuration(f.asset) : null;
  const m = f.asset?.media;
  const local = mediaSource(f.path);
  const asAsset: Asset = f.asset ?? { name: f.name, path: f.path, kind: f.kind };
  const place = async (layout?: 'pip-br' | 'full') => {
    const at = playback.time;
    const a = await ensureAsset(f, projectId);
    if (a) placeMedia(a.path, at, { layout, duration: a.media ? assetDuration(a) : dur, label });
  };
  return (
    <div
      className={`bin-row bin-file ${selected ? 'on' : ''} ${f.unused ? 'unused' : ''}`}
      draggable={media && !f.main}
      onDragStart={(e) => {
        e.dataTransfer.setData(DND_ASSET, JSON.stringify(asAsset));
        e.dataTransfer.setData('text/plain', f.name);
        e.dataTransfer.effectAllowed = 'copy';
      }}
      title={`${f.path}${media && !f.main ? '\nDrag onto the timeline or the picture to put it in the edit' : ''}`}
    >
      <button className="bin-hit" onClick={() => onPick(f)} aria-pressed={selected} aria-label={`${f.name}: ${usageLine(f)}`}>
        <span className="bin-thumb">
          <FileArt f={f} mainUrl={mainUrl} projectId={projectId} />
          {f.uses.length > 1 && <span className="bin-badge mono">{f.uses.length}</span>}
        </span>
        <span className="bin-text">
          <span className="bin-name ellipsis">
            {f.name}
            {f.main && <i className="bin-tag main">main</i>}
            {f.unused && <i className="bin-tag warn">unused</i>}
            {f.external && !f.main && <i className="bin-tag" title="This file is outside the project folder">outside</i>}
          </span>
          <span className="bin-sub ellipsis">{usageLine(f)}</span>
          <span className="bin-sub ellipsis dim">{fileMeta(f, duration, probe)}</span>
        </span>
      </button>
      <span className="bin-actions" role="group" aria-label={`Actions for ${f.name}`}>
        {f.uses.length > 0 && (
          <button className="icon-btn" title={open ? 'Hide where it is used' : 'Show where it is used'} aria-expanded={open} onClick={() => onToggle(f.id)}>
            {open ? <ChevronDown size={13} /> : <ListTree size={13} />}
          </button>
        )}
        {!f.main && useFile && media && (
          <button className="icon-btn" title={useFile.label} onClick={() => useFile.use(f.path, f.name)}>
            <Plus size={13} />
          </button>
        )}
        {!f.main && media && m?.state !== 'failed' && f.kind !== 'audio' && (
          <button className="icon-btn" title="Picture in picture at the playhead" onClick={() => void place('pip-br')}>
            <PictureInPicture2 size={13} />
          </button>
        )}
        {!f.main && media && m?.state !== 'failed' && f.kind !== 'audio' && (
          <button className="icon-btn" title="Full frame at the playhead (a cutaway)" onClick={() => void place('full')}>
            <Maximize2 size={13} />
          </button>
        )}
        {!f.main && f.kind === 'audio' && (
          <button className="icon-btn" title="Add the sound at the playhead" onClick={() => void place()}>
            <Plus size={13} />
          </button>
        )}
        {!f.main && f.asset && f.kind !== 'image' && media && (m?.has_audio ?? local?.has_audio ?? true) && (
          <button className="icon-btn" title="Sync with the main video by sound: a second recording of the same moment, over the whole edit" onClick={() => void syncWhole(f.path, label)}>
            <AudioLines size={13} />
          </button>
        )}
        {!f.main && f.asset && f.kind === 'video' && (
          <button className="icon-btn" title="Show it instead of the main video from the playhead to the next cut (in sync)" onClick={() => void switchHere(f.path, label)}>
            <ArrowLeftRight size={13} />
          </button>
        )}
      </span>
    </div>
  );
});

const UseRow = memo(function UseRow({ u, selected, onPick }: { u: FileUse; selected: boolean; onPick(u: FileUse): void }) {
  return (
    <div className={`bin-row bin-use ${selected ? 'on' : ''} ${u.enabled ? '' : 'off'}`}>
      <button className="bin-hit" onClick={() => onPick(u)} aria-pressed={selected}>
        <span className="mono bin-when">{fmtSec(u.start)}</span>
        <span className="bin-text">
          <span className="ellipsis">{u.label}</span>
        </span>
        {u.ats.length > 0 && <span className="mono bin-ats ellipsis">{u.ats.map((t) => `@${r4(t)}`).join(' ')}</span>}
      </button>
    </div>
  );
});

const ClipRow = memo(function ClipRow({ c, selected, onPick }: { c: BinClip; selected: boolean; onPick(c: BinClip): void }) {
  const color = TRACK_BY_ID[c.rowKind].color;
  const isText = c.section === 'text' && !!c.text;
  // "name - effect - row", each said once (a caption clip is "Captions" three times over)
  const seen = new Set<string>();
  const sub = (isText ? [c.label, c.effect, c.rowName] : [c.text, c.effect, c.rowName])
    .filter((x): x is string => !!x && !seen.has(x.toLowerCase()) && !!seen.add(x.toLowerCase()))
    .join(' - ');
  return (
    <div className={`bin-row bin-clip ${selected ? 'on' : ''} ${c.enabled ? '' : 'off'}`} style={{ '--lane': color } as React.CSSProperties}>
      <button className="bin-hit" onClick={() => onPick(c)} aria-pressed={selected} title={`${c.label} - ${c.effect} on ${c.rowName}${c.text ? `\n${c.text}` : ''}`}>
        <span className="bin-lane" aria-hidden>
          <LaneIcon track={c.rowKind} size={14} />
        </span>
        <span className="bin-text">
          <span className={`bin-name ellipsis ${isText ? 'txt' : ''}`}>{isText ? c.text : c.label}{!c.enabled && <i className="bin-tag">off</i>}</span>
          <span className="bin-sub ellipsis">{sub}</span>
        </span>
        <span className="bin-time mono">
          {fmtSec(c.start)}
          <i>{fmtSec(c.end - c.start)}</i>
        </span>
      </button>
    </div>
  );
});

/** The whole-video look: which one, change it, or take it off (back to the footage as shot). One undo step. */
function LookRow({ look }: { look: string }) {
  const on = look !== 'none';
  return (
    <div className={`bin-row bin-clip bin-look ${on ? '' : 'off'}`} style={{ '--lane': TRACK_BY_ID.grade.color } as React.CSSProperties}>
      <span className="bin-lane" aria-hidden>
        <Palette size={14} />
      </span>
      <span className="bin-text">
        <span className="bin-name ellipsis">Whole video look</span>
        <span className="bin-sub ellipsis" title="Filters placed on the Grade row of the timeline stack on top of this look">{LOOK_SAYS[look] ?? 'on every frame'}</span>
      </span>
      <Select small ariaLabel="Whole video colour look" value={look} options={LOOKS} onChange={(v) => updateSettings({ grade: v || 'none' }, 'Look')} />
      {on && (
        <button className="icon-btn" title="Remove the look (keep the colour as shot)" aria-label="Remove the whole video look" onClick={() => updateSettings({ grade: 'none' }, 'Look')}>
          <X size={14} />
        </button>
      )}
    </div>
  );
}

function Head({ sec, n, open, onToggle }: { sec: Sec; n: number; open: boolean; onToggle(s: Sec): void }) {
  const s = SECTIONS.find((x) => x.id === sec)!;
  return (
    <button className="bin-head" onClick={() => onToggle(sec)} aria-expanded={open}>
      {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      {s.icon}
      <span>{s.title}</span>
      <span className="bin-n mono">{n}</span>
    </button>
  );
}

// ---------- the panel ----------
export function MediaPanel() {
  const project = useEditor((s) => s.project);
  const id = useEditor((s) => s.projectId);
  const plan = usePlan();
  const words = useWords();
  const catalog = useEditor((s) => s.catalog);
  const assets = useEditor((s) => s.assets);
  const selection = useEditor((s) => s.selection);
  const v = useAssetEvents();
  const useFile = useUseFile();
  const { cutUrl } = useMediaUrl();
  const uploads = useUploads(useShallow((s) => s.items.filter((u) => u.purpose === 'asset' && u.project === id && u.state !== 'done')));
  const source = project?.source ?? null;
  const duration = project?.timeline?.duration ?? null;

  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());

  // derived from the plan in memory; only a change of the plan / files / words redoes it
  const bin = useMemo(() => deriveBin({ plan, catalog, assets, source, words }), [plan, catalog, assets, source, words]);
  const shown = useMemo(() => filterBin(bin, query), [bin, query]);
  const searching = query.trim().length > 0;
  const look = String(plan.grade ?? 'none');
  const rows = useMemo(() => flatten(shown, closed, expanded, searching, look), [shown, closed, expanded, searching, look]);
  const layout = useMemo(() => {
    const tops: number[] = [];
    let y = 0;
    for (const r of rows) {
      tops.push(y);
      y += r.h;
    }
    return { tops, total: y };
  }, [rows]);

  // virtual window
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, h: 600 });
  const raf = useRef(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const measure = () => setView((s) => (s.h === el.clientHeight ? s : { ...s, h: el.clientHeight }));
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    measure();
    return () => ro.disconnect();
  }, []);
  const onScroll = () => {
    if (raf.current) return;
    raf.current = requestAnimationFrame(() => {
      raf.current = 0;
      const el = scroller.current;
      if (el) setView((s) => (s.top === el.scrollTop ? s : { ...s, top: el.scrollTop }));
    });
  };
  const OVER = 240;
  const first = useMemo(() => {
    let lo = 0;
    let hi = rows.length;
    const y = view.top - OVER;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (layout.tops[mid] + rows[mid].h < y) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }, [rows, layout, view.top]);
  const visible: number[] = [];
  for (let i = first; i < rows.length && layout.tops[i] <= view.top + view.h + OVER; i++) visible.push(i);

  const sel = useMemo(() => new Set(selection), [selection]);
  const cursors = useRef(new Map<string, number>());

  const toggleSec = useCallback((s: Sec) => setClosed((c) => (c.has(s) ? new Set([...c].filter((x) => x !== s)) : new Set([...c, s]))), []);
  const toggleUses = useCallback((fid: string) => setExpanded((c) => (c.has(fid) ? new Set([...c].filter((x) => x !== fid)) : new Set([...c, fid]))), []);
  const pickUse = useCallback((u: FileUse) => {
    if (u.clipId) reveal([u.clipId], u.start);
    else reveal([], u.start);
  }, []);
  // a file: all the clips that use it are selected, the playhead goes to the first use; again = the next use
  const pickFile = useCallback((f: BinFile) => {
    if (!f.uses.length) {
      if (f.main) reveal([], 0);
      return;
    }
    const n = cursors.current.get(f.id) ?? 0;
    const u = f.uses[n % f.uses.length];
    cursors.current.set(f.id, n + 1);
    reveal(f.uses.flatMap((x) => (x.clipId ? [x.clipId] : [])), u.start);
  }, []);
  const pickClip = useCallback((c: BinClip) => reveal([c.id], c.start), []);

  const probe = useMemo(() => {
    const p = ((project?.analysis ?? {}) as { probe?: { w?: number; h?: number; fps?: number } }).probe;
    return p?.w ? `${p.w}x${p.h} ${p.fps ?? 30} fps` : null;
  }, [project?.analysis]);

  const total = binCount(bin);
  const empty = binCount(shown) === 0;

  return (
    <div className="styles-panel bin">
      <div className="styles-head">
        <div className="row bin-top">
          <label className="search block bin-search">
            <Search size={14} />
            <input placeholder={`Search ${total} items`} value={query} onChange={(e) => setQuery(e.target.value)} aria-label="Search the media of this edit" />
          </label>
          <button
            className="btn btn-small"
            disabled={!id}
            onClick={async () => {
              const p = await pickFiles('any');
              if (id && p.files.length) addMediaFiles(p.files, id, { handles: p.handles });
            }}
          >
            <Upload size={12} /> Upload
          </button>
        </div>
        {uploads.map((u) => (
          <UploadCard key={u.key} u={u} compact />
        ))}
      </div>
      <div className="bin-scroll" ref={scroller} onScroll={onScroll}>
        {empty && searching && (
          <div className="empty-state">
            <EmptySearch />
            <div>Nothing in this edit matches “{query}”.</div>
          </div>
        )}
        {!empty && (
          <div className="bin-canvas" style={{ height: layout.total }} role="list">
            {visible.map((i) => {
              const r = rows[i];
              const style = { top: layout.tops[i], height: r.h };
              return (
                <div key={r.key} className="bin-pos" style={style} role="listitem">
                  {r.k === 'head' && <Head sec={r.sec} n={r.n} open={r.open} onToggle={toggleSec} />}
                  {r.k === 'note' && <div className="bin-note muted small">{r.text}</div>}
                  {r.k === 'look' && <LookRow look={r.look} />}
                  {r.k === 'file' && (
                    <FileRow
                      f={r.f}
                      v={v}
                      selected={r.f.uses.some((u) => u.clipId && sel.has(u.clipId))}
                      open={expanded.has(r.f.id)}
                      duration={duration}
                      probe={probe}
                      mainUrl={cutUrl}
                      projectId={id}
                      useFile={useFile}
                      onPick={pickFile}
                      onToggle={toggleUses}
                    />
                  )}
                  {r.k === 'use' && <UseRow u={r.u} selected={!!r.u.clipId && sel.has(r.u.clipId)} onPick={pickUse} />}
                  {r.k === 'clip' && <ClipRow c={r.c} selected={sel.has(r.c.id)} onPick={pickClip} />}
                </div>
              );
            })}
          </div>
        )}
        {!searching && <FramesSection cutUrl={cutUrl} />}
      </div>
    </div>
  );
}

// ---------- frames of the main video ("@t" references) ----------
function FramesSection({ cutUrl }: { cutUrl: string | null }) {
  const plan = usePlan();
  const clip = useEditor((s) => (s.selection.length === 1 ? (plan.effects.find((c) => c.id === s.selection[0]) ?? null) : null));
  const catalog = useEditor((s) => s.catalog);
  const [frames, setFrames] = useState<number[]>([]);
  const used = useMemo(() => {
    const out = new Set<number>();
    for (const c of plan.effects)
      for (const val of Object.values(c))
        if (typeof val === 'string' && val.includes('@')) for (const m of parseMedia(val)) if (m.kind === 'frame') out.add(m.t);
    return out;
  }, [plan]);
  const all = useMemo(() => [...new Set([...frames, ...used])].sort((a, b) => a - b), [frames, used]);
  const mediaKey = clip ? catalog.get(clip.fx)?.params.find((p) => p.type === 'media')?.key : undefined;
  return (
    <details className="bin-frames">
      <summary>
        <Camera size={14} /> Frames of this video <span className="bin-n mono">{all.length}</span>
      </summary>
      <p className="muted small">
        Reference frames as <code>@t</code> in media params (cards, refs, orbit…).{' '}
        {mediaKey ? 'Click + to add one to the selected clip.' : 'Select a clip with images to add frames to it.'}
      </p>
      <button className="btn btn-small" onClick={() => setFrames((f) => [...f, r4(playback.time)])} title="Grab the frame at the playhead">
        <Camera size={14} /> Grab @playhead
      </button>
      <div className="frame-grid">
        {all.map((t) => (
          <div key={t} className="frame-cell">
            <button className="frame-thumb" onClick={() => playback.seek(t)} title="Go to frame">
              <span className="thumb">
                <Shot src={cutUrl} t={t} w={120} />
              </span>
              <span className="mono small">@{t}</span>
            </button>
            <div className="row">
              <button
                className="icon-btn"
                title="Copy @t"
                onClick={() => {
                  void navigator.clipboard?.writeText(`@${t}`);
                  toast(`Copied @${t}`);
                }}
              >
                <Copy size={13} />
              </button>
              {clip && mediaKey && (
                <button
                  className="icon-btn"
                  title={`Add to ${clipName(clip, catalog.get(clip.fx))}`}
                  onClick={() => {
                    const items = parseMedia(clip[mediaKey]);
                    items.push({ kind: 'frame', t, raw: `@${t}` });
                    updateClipParams(clip.id, { [mediaKey]: serializeMedia(items) }, 'Add frame');
                  }}
                >
                  <Plus size={13} />
                </button>
              )}
            </div>
          </div>
        ))}
        {!all.length && <div className="muted small">No frames yet.</div>}
      </div>
    </details>
  );
}
