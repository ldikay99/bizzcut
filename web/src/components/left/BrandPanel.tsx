// Brand: the project's brand kit (name, palette, fonts, logo, tone, banned defaults, caption style, call to action,
// language), read and written through the same API the AI tools use (GET / PATCH /api/projects/:id/brand). Each change
// is one PATCH; the server checks it and answers with the kit and its readability warnings. Another client's change
// (an AI, the CLI) arrives as a "brand" event. Nothing here touches the plan or the live preview.
import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { api } from '../../api';
import { NotSupportedError } from '../../api/api';
import { brandHex, brandInitials, fieldPatch, isBrandEvent, LOGO_PLACEMENTS, logoChoices, PALETTE_KEYS, paletteIssues, splitList, type BrandKit, type BrandPatch, type BrandView, type PaletteKey } from '../../model/brand';
import { toast, useEditor } from '../../state/store';
import { Field, SelectControl } from '../fields/Controls';
import { FontPicker } from '../fields/FontPicker';
import './brand-panel.css';

const PALETTE_HELP: Record<PaletteKey, string> = {
  primary: 'the main brand colour (scene accents, buttons)',
  secondary: 'a supporting colour',
  accent: 'highlights: the word being said, boxes, bars',
  background: 'the brand background',
  text: 'text on the brand background',
};

/** text committed on blur / Enter; empty removes the field */
function TextField({ value, placeholder, onCommit, max }: { value: string; placeholder?: string; max?: number; onCommit(v: string): void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      className="input grow"
      value={text}
      maxLength={max}
      placeholder={placeholder}
      onChange={(e) => setText(e.target.value)}
      onBlur={() => text.trim() !== value && onCommit(text.trim())}
      onKeyDown={(e) => {
        if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
        e.stopPropagation();
      }}
    />
  );
}

/** an opaque brand colour: swatch (system picker), hex text, remove */
function Swatch({ label, value, help, onChange }: { label: string; value: string | undefined; help?: string; onChange(v: string | null): void }) {
  const [text, setText] = useState(value ?? '');
  useEffect(() => setText(value ?? ''), [value]);
  return (
    <div className="brand-swatch" title={help}>
      <label className={`brand-chip ${value ? '' : 'empty'}`} style={value ? { background: value } : undefined}>
        <input type="color" value={(value ?? '#000000').toLowerCase()} onChange={(e) => onChange(brandHex(e.target.value))} aria-label={`${label} colour`} />
      </label>
      <span className="brand-swatch-name">{label}</span>
      <input
        className="input mono brand-hex"
        value={text}
        placeholder="#RRGGBB"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          const t = text.trim();
          if (!t) return value && onChange(null);
          const h = brandHex(t);
          if (h && h !== value) onChange(h);
          else setText(value ?? '');
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          e.stopPropagation();
        }}
        aria-label={`${label} hex`}
      />
      {value && (
        <button className="icon-btn" title={`Remove ${label}`} onClick={() => onChange(null)}>
          <X size={12} />
        </button>
      )}
    </div>
  );
}

/** the brand kit of a project: loaded once, reloaded when another client changes it */
function useBrand(project: string | null) {
  const [view, setView] = useState<BrandView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const a = api();
    if (!project || !a.brand) return setError('The brand kit is not available on this server');
    try {
      setView(await a.brand(project));
      setError(null);
    } catch (e) {
      setError(e instanceof NotSupportedError ? 'The brand kit is not available on this server' : (e as Error).message);
    }
  }, [project]);
  useEffect(() => {
    if (!project) return;
    void load();
    return api().events.subscribe((e) => {
      if (isBrandEvent(e, project)) void load();
    });
  }, [project, load]);
  const save = useCallback(
    async (patch: BrandPatch) => {
      const a = api();
      if (!project || !a.setBrand) return;
      try {
        setView(await a.setBrand(project, patch));
      } catch (e) {
        toast((e as Error).message.split('\n').slice(0, 3).join(' '), 'error', 6000);
        void load();
      }
    },
    [project, load],
  );
  return { view, error, save };
}

export function BrandPanel() {
  const project = useEditor((s) => s.projectId);
  const assets = useEditor((s) => s.assets);
  const { view, error, save } = useBrand(project);
  if (error) return <div className="form muted small">{error}</div>;
  if (!view) return <div className="form muted small">Loading the brand...</div>;
  const kit: BrandKit = view.kit ?? {};
  const set = (group: 'palette' | 'fonts' | 'logo' | 'captions' | null, key: string, v: string | string[] | null) => void save(fieldPatch(group, key, v));
  const issues = paletteIssues(kit.palette);
  const logos = logoChoices(assets);
  const logoOptions = ['', ...logos.map((a) => a.name)];
  const logoUrl = (name: string | undefined) => (name && project ? (logos.find((a) => a.name === name)?.url ?? api().mediaUrl(project, `assets/${name}`)) : null);

  return (
    <div className="form brand-panel">
      <p className="muted small">Stated once for this project: scenes, captions and titles added by the AI use it, and the edit check warns about what ignores it.</p>

      <Field label="Name">
        <TextField value={kit.name ?? ''} max={80} placeholder="Brand or product name" onCommit={(v) => set(null, 'name', v)} />
      </Field>

      <h3 className="form-title">Palette</h3>
      <div className="brand-palette">
        {PALETTE_KEYS.map((k) => (
          <Swatch key={k} label={k} value={kit.palette?.[k]} help={PALETTE_HELP[k]} onChange={(v) => set('palette', k, v)} />
        ))}
      </div>
      {issues.map((i) => (
        <div key={i.key} className="brand-warn small">
          {i.key} on background: contrast {i.ratio}:1 (needs {i.min}:1)
        </div>
      ))}
      {view.scene_palette && (
        <div className="brand-scene small muted" title="the colours scenes get from the palette (scenes are drawn on a dark background)">
          scenes
          {(['bg', 'accent', 'accent2'] as const).map((k) => (
            <span key={k} className="brand-dot" style={{ background: view.scene_palette![k] }} />
          ))}
        </div>
      )}

      <h3 className="form-title">Fonts</h3>
      <Field label="Display" help="titles and big words">
        <FontPicker value={kit.fonts?.display ?? null} options={[]} onChange={(v) => set('fonts', 'display', v)} />
      </Field>
      <Field label="UI" help="labels, lists, captions by default">
        <FontPicker value={kit.fonts?.ui ?? null} options={[]} onChange={(v) => set('fonts', 'ui', v)} />
      </Field>

      <h3 className="form-title">Logo</h3>
      {logos.length === 0 && <div className="muted small">Add the logo to the Media bin first (a transparent PNG works best).</div>}
      {(['asset', 'light', 'dark'] as const).map((k) => (
        <Field key={k} label={k === 'asset' ? 'Logo' : k === 'light' ? 'Light version' : 'Dark version'} help={k === 'light' ? 'for dark backgrounds' : k === 'dark' ? 'for light backgrounds' : undefined}>
          <div className="row brand-logo-row">
            {logoUrl(kit.logo?.[k]) && <img className={`brand-logo ${k}`} src={logoUrl(kit.logo?.[k])!} alt="" />}
            <SelectControl value={kit.logo?.[k] ?? ''} options={logoOptions} placeholder="none" onChange={(v) => set('logo', k, v || null)} />
          </div>
        </Field>
      ))}
      <Field label="Placement">
        <SelectControl value={kit.logo?.placement ?? ''} options={['', ...LOGO_PLACEMENTS]} placeholder="not set" onChange={(v) => set('logo', 'placement', v || null)} />
      </Field>

      <h3 className="form-title">Voice</h3>
      <Field label="Tone" help="a few words, comma separated">
        <TextField value={(kit.tone ?? []).join(', ')} placeholder="warm, direct" onCommit={(v) => set(null, 'tone', splitList(v))} />
      </Field>
      <Field label="Never use" help="banned defaults, comma separated">
        <TextField value={(kit.banned ?? []).join(', ')} placeholder="no purple gradients, no neon" onCommit={(v) => set(null, 'banned', splitList(v))} />
      </Field>
      <Field label="Language" help="language code of the videos (es, en, pt-BR)">
        <TextField value={kit.language ?? ''} max={20} placeholder="es" onCommit={(v) => set(null, 'language', v)} />
      </Field>

      <h3 className="form-title">Captions</h3>
      <Field label="Font">
        <FontPicker value={kit.captions?.font ?? null} options={[]} defaultValue={kit.fonts?.ui} onChange={(v) => set('captions', 'font', v)} />
      </Field>
      <Swatch label="highlight" value={kit.captions?.accent} help="the word being said" onChange={(v) => set('captions', 'accent', v)} />
      <Field label="Preset" help="a captions look id (Styles panel), e.g. styles-punchy">
        <TextField value={kit.captions?.preset ?? ''} placeholder="styles-punchy" onCommit={(v) => set('captions', 'preset', v)} />
      </Field>

      <h3 className="form-title">Call to action</h3>
      <Field label="Handle">
        <TextField value={kit.handle ?? ''} max={60} placeholder="@brand" onCommit={(v) => set(null, 'handle', v)} />
      </Field>
      <Field label="Text">
        <TextField value={kit.cta ?? ''} max={160} placeholder="Comment GUIDE and we send it" onCommit={(v) => set(null, 'cta', v)} />
      </Field>
      <Field label="Keyword" help="the comment keyword">
        <TextField value={kit.keyword ?? ''} max={40} placeholder="GUIDE" onCommit={(v) => set(null, 'keyword', v)} />
      </Field>

      {kit.name && <div className="muted small">Scene avatars show &quot;{brandInitials(kit.name)}&quot;; app names in scenes show the brand name.</div>}
      {view.warnings.length > 0 && (
        <div className="brand-warnings">
          {view.warnings.map((w) => (
            <div key={w} className="brand-warn small">
              {w}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
