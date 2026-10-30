// What the idea vault keeps of a call's params and texts (docs/CONTRACT.md "Idea vault"): personal data out of free
// text (e-mail addresses, phone and id numbers, people's names, @handles, urls with their query, file paths and names
// reduced to the extension, tokens), and in "content" mode the texts a user's video shows (captions, titles, brand
// lines) reduced to their length. Heuristic by design: it errs on the side of removing too much.

/** idea: free text is an idea (a request, a search, a scene's lines) and is kept without personal data;
 *  content: free text is the user's own content (captions, titles of an edit) and only its length is kept */
export type StripMode = 'idea' | 'content';

// every repetition is bounded: these run over long strings (scene params, error messages) without backtracking blow-ups
const EMAIL = /[A-Z0-9._%+-]{1,64}@[A-Z0-9-]{1,63}(?:\.[A-Z0-9-]{1,63}){0,6}\.[A-Z]{2,24}\b/gi;
const PHONE = /(?<![\w.])\+?\d(?:[\s().-]?\d){7,14}(?![\w.])/g;
const URL_RE = /\b(?:https?|ftp|s3|gs|file):\/\/[^\s"'<>]+|\bwww\.[^\s"'<>]+/gi;
const EXT =
  'mp4|mov|mkv|webm|avi|m4v|mts|mpe?g|mp3|wav|m4a|aac|ogg|oga|opus|flac|aiff?|png|jpe?g|gif|webp|bmp|tiff?|svg|heic|heif|avif|pdf|ttf|otf|woff2?|srt|vtt|ass|ssa|lrc|txt|csv|json|html?|docx?|pptx?|xlsx?|key|psd|zip|rar|7z|gz|tar|cube';
/** an absolute / home / relative path that ends in a known extension (spaces allowed: "/home/x/Boda Ana.mp4") */
const PATH_EXT = new RegExp(`(?:[A-Za-z]:[\\\\/]|~[\\\\/]|\\.\\.?[\\\\/]|/)[^"'<>|\\n]{0,240}?\\.(${EXT})\\b`, 'gi');
/** a path without an extension: two separators at least, no spaces */
const PATH = /(?<![\w.])(?:[A-Za-z]:[\\/]|~[\\/]|\.\.?[\\/]|\/)[^\s"'<>|\\/]+(?:[\\/][^\s"'<>|\\/]*)+/g;
const FILE = new RegExp(`(?<![\\w.\\]-])[^\\s"'<>|\\\\/:]{1,120}\\.(${EXT})\\b`, 'gi');
const HANDLE = /(?<![\w.@])@[A-Za-z_][\w.]{2,29}\b/g;
/** a random-looking run (keys, tokens, signatures): 24+ characters with letters and digits */
const TOKEN = /(?<![A-Za-z0-9_-])(?=[A-Za-z0-9_-]{0,300}\d)(?=[A-Za-z0-9_-]{0,300}[A-Za-z])[A-Za-z0-9_-]{24,}/g;
const DIGITS = /\d{9,}/g;
const DATA_URI = /^data:[\w/+.-]*(;[\w=.-]+)*(;base64)?,/i;
const BASE64 = /^[A-Za-z0-9+/=\s_-]{200,}$/;

/** capitalised words a request mentions that are not people (platforms, tools, languages, formats) */
const ALLOW = new Set(
  (
    'instagram tiktok youtube reels reel shorts short linkedin facebook whatsapp twitter threads snapchat pinterest twitch ' +
    'google apple iphone ipad mac macos ios android windows linux chrome safari firefox figma canva capcut premiere davinci ' +
    'photoshop illustrator gsap html css javascript typescript python node react ai ia api mcp cta ui ux seo sdk gpu cpu ' +
    'ok pro max plus mini b-roll broll lut hdr sdr fps 4k hd fullhd spanish english español inglés espanol ingles ' +
    'portuguese portugués french francés german alemán italian italiano latam usa uk eu hook intro outro'
  ).split(/\s+/),
);

/** common first words of a sentence (Spanish and English): kept when a sentence starts with one, capitalised */
const COMMON = new Set(
  (
    'a al algo algún alguna antes aquí así bueno cada como cómo con cual cuál cuando cuándo de del desde después donde dónde ' +
    'el él ella ellos en entonces es esa ese eso esta este esto estos estas hay hazme haz hola igual la las le lo los luego ' +
    'más me mejor mi mis muy nada ni no nos nosotros o otra otro para pero poco por porque pon ponle puedes podrías que qué ' +
    'quiero queremos necesito necesitamos se sea según si sí sin sobre solo sólo su sus también tampoco te tengo tiene toda ' +
    'todo todos tu tú un una uno unos y ya crea créame crear agrega añade agregar cambia cambiar corta cortar quita quitar ' +
    'mueve mover usa usar muestra mostrar busca buscar sube subir baja bajar deja dejar haga hacer pon poner arregla revisa ' +
    'genera haz edita editar elimina borra mantén mantener intenta prueba gracias favor ojo nota importante ' +
    'a about add after all also an and any are as at be because before but by can could create cut delete do does ' +
    'don\'t each edit even every find first fix for from get give go has have here how i if in into is it its just keep ' +
    'let let\'s like make many maybe more most move my need no not now of on once one only or other our out please put ' +
    'remove replace same see set should show so some start still such take than thanks that the their then there these ' +
    'they this those to try turn up use we what when where which while who why will with would yes you your ' +
    'okay hi hello hey note important looks look change try using use'
  ).split(/\s+/),
);

/** param keys whose string values are the brand, a person or a way to reach them: only the length is kept */
const BRAND_KEYS = /^(name|names|handle|handles|cta|ctas|brand|brand_name|company|business|website|site|url|urls|email|phone|author|owner|user|username|logo|contact|address|signature|app_name|person)$/i;
/** param keys whose values are the texts a video shows (content mode: only the length is kept) */
const TEXT_KEYS = /^(text|texts|words|word|caption|captions|subtitle|subtitles|title|titles|label|labels|_label|tagline|slogan|headline|heading|body|quote|quotes|line|lines|message|messages|say|says|content|summary|description|lyrics|transcript|sentences|phrase|items|chunks)$/i;
/** keys whose values are design choices (fonts, colours, easing...): free text there is never a person */
const STYLE_KEYS = /font|family|colou?r|palette|ease|easing|css|style|^fx$|effect|template|preset|transition|anim|blend|mode$/i;
/** keys whose values are secrets */
const SECRET_KEYS = /^(token|password|passwd|secret|authorization|api_?key|access_?key|bearer|cookie|session)$/i;

const CUES = ['me llamo', 'mi nombre es', 'soy', 'se llama', 'de parte de', 'my name is', 'i am', "i'm", 'this is', 'named', 'called', 'llamado', 'llamada'];

const len = (s: string) => Array.from(s).length;

/** People's names in free text: after a title or a "my name is", runs of capitalised words, a capitalised word
 *  inside a sentence that is not a known platform / tool word, a capitalised first word that is not a common one. */
function stripNames(text: string): string {
  const W = "\\p{Lu}[\\p{Ll}\\p{M}'’-]*";
  const LINK = "(?:\\s+(?:de|del|de la|de los|y|e|van|von|da|di|le|la|du|dos|das)\\s+|\\s+)";
  let t = text.replace(new RegExp(`\\b(?:Dr|Dra|Sr|Sra|Srta|Mr|Mrs|Ms|Mx|Prof|Lic|Ing|Don|Doña)\\.?\\s+${W}(?:${LINK}${W})*`, 'gu'), '[name]');
  // the cue in any case, the name itself capitalised
  const cue = CUES.map((c) => `[${c[0]!.toUpperCase()}${c[0]}]${c.slice(1)}`).join('|');
  t = t.replace(new RegExp(`(\\b(?:${cue})\\s+)${W}(?:${LINK}${W})*`, 'gu'), '$1[name]');
  // two or more capitalised words in a row ("Ana María Pérez", "Casa Lume")
  t = t.replace(new RegExp(`(?<![\\p{L}\\p{N}])${W}(?:${LINK}${W})+(?![\\p{L}\\p{N}])`, 'gu'), (m) =>
    m.split(/\s+/).every((w) => ALLOW.has(w.toLowerCase()) || /^(de|del|la|los|y|e|van|von|da|di|le|du|dos|das)$/.test(w)) ? m : '[name]',
  );
  // one capitalised word: at the start of a sentence a common word stays; inside a sentence only known words stay
  t = t.replace(new RegExp(`(^|[.!?¿¡:;\\n"“(]\\s*|\\s)(${W})(?=$|[^\\p{L}\\p{N}])`, 'gu'), (m, pre: string, w: string) => {
    const lower = w.toLowerCase().replace(/['’]s$/, '');
    if (ALLOW.has(lower)) return m;
    const start = pre === '' || /[.!?¿¡:;\n"“(]/.test(pre);
    if (start && COMMON.has(lower)) return m;
    if (w.length === 1) return m;
    return `${pre}[name]`;
  });
  return t.replace(/\[name\](?:['’]s)?(?:\s+\[name\])+/g, '[name]');
}

/** Personal data out of one free text (requests, searches, limitation reports, scene lines). */
export function stripText(text: string, opts: { names?: boolean } = {}): string {
  let t = String(text);
  if (t.length > 20_000) return `[long:${t.length}]`;
  if (DATA_URI.test(t) || (t.length >= 200 && BASE64.test(t))) return `[data:${t.length}]`;
  t = t
    .replace(URL_RE, (u) => {
      try {
        const x = new URL(u.startsWith('www.') ? `https://${u}` : u);
        return `[url:${x.hostname.replace(/^www\./, '')}]`;
      } catch {
        return '[url]';
      }
    })
    .replace(EMAIL, '[email]')
    .replace(PATH_EXT, (_m, ext: string) => `[file].${ext.toLowerCase()}`)
    .replace(PATH, '[path]')
    .replace(FILE, (_m, ext: string) => `[file].${ext.toLowerCase()}`)
    .replace(HANDLE, '[handle]')
    .replace(TOKEN, '[token]')
    .replace(PHONE, '[phone]')
    .replace(DIGITS, '[number]');
  if (opts.names !== false && /\s/.test(t.trim())) t = stripNames(t);
  return t;
}

/** An error message as the vault keeps it: no personal data, quoted texts with spaces reduced to their length. */
export function stripMessage(msg: string, opts: { project?: string | null; max?: number } = {}): string {
  let t = String(msg ?? '');
  if (opts.project) t = t.split(opts.project).join('[project]');
  t = t.replace(/(^|[\s(:=,[])(["“'])([^"”'\n]*\s[^"”'\n]*)(["”'])(?=$|[\s),.;:?!\]])/g, (_m, pre: string, a: string, body: string, b: string) => `${pre}${a}[text:${len(body)}]${b}`);
  // the user's own fonts and sounds, by name
  t = t.replace(/\b(user|pack):[^\s"'”,;)?]+/gi, (_m, k: string) => `${k.toLowerCase()}:[name]`).replace(/\b(user font|sound pack|pack|sound|font)\s+"[^"\n]*"/gi, '$1 "[name]"');
  t = stripText(t, { names: false });
  const max = opts.max ?? 300;
  return t.length > max ? `${t.slice(0, max)}...` : t;
}

const MAX_STRING = 300;
const MAX_ITEMS = 40;
const MAX_KEYS = 60;
const cap = (s: string) => (s.length > MAX_STRING ? `${s.slice(0, MAX_STRING)}...` : s);

/**
 * A call's params as the vault keeps them. Numbers, booleans and single-word values (effects, fonts, colours, ids,
 * enums) stay; free text is stripped of personal data (idea mode) or reduced to its length (content mode); brand,
 * person and secret fields, media data and long lists are reduced.
 */
export function stripParams(v: unknown, mode: StripMode = 'content', key = '', depth = 0): unknown {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string') {
    if (SECRET_KEYS.test(key)) return '[secret]';
    if (DATA_URI.test(v) || (v.length >= 200 && BASE64.test(v))) return `[data:${v.length}]`;
    if (BRAND_KEYS.test(key)) return v ? `[text:${len(v)}]` : '';
    // a font or a sound the user added to the project (user:<font>, pack:<sound>): its name is theirs
    const own = /^(user|pack):/i.exec(v);
    if (own) return `${own[1]!.toLowerCase()}:[name]`;
    if (STYLE_KEYS.test(key)) return cap(stripText(v, { names: false }));
    const free = /\s/.test(v.trim());
    if (mode === 'content' && (TEXT_KEYS.test(key) || free)) return v ? `[text:${len(v)}]` : '';
    return cap(stripText(v));
  }
  if (depth > 8) return '[deep]';
  if (Array.isArray(v)) {
    const out = v.slice(0, MAX_ITEMS).map((x) => stripParams(x, mode, key, depth + 1));
    if (v.length > MAX_ITEMS) out.push(`[+${v.length - MAX_ITEMS} more]`);
    return out;
  }
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    let n = 0;
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (n++ >= MAX_KEYS) {
        out['[more]'] = Object.keys(v as object).length - MAX_KEYS;
        break;
      }
      // keys are param names; a key that is free text (a custom map of the user's) is not kept
      const kk = /^[\w.:@-]{1,40}$/.test(k) ? k : '[key]';
      out[kk] = stripParams(x, mode, kk, depth + 1);
    }
    return out;
  }
  return undefined;
}

/** What a call too big to keep whole did: its top-level keys and the ops / effects / templates it names, counted. */
export function summarise(v: unknown): Record<string, unknown> {
  const names: Record<string, number> = {};
  const walk = (x: unknown, depth: number) => {
    if (depth > 6 || !x || typeof x !== 'object') return;
    if (Array.isArray(x)) {
      for (const y of x.slice(0, 500)) walk(y, depth + 1);
      return;
    }
    for (const [k, y] of Object.entries(x as Record<string, unknown>)) {
      if (/^(op|type|fx|kind|template|preset|effect)$/.test(k) && typeof y === 'string' && /^[\w:.-]{1,40}$/.test(y)) {
        const n = `${k}:${y}`;
        names[n] = (names[n] ?? 0) + 1;
      } else walk(y, depth + 1);
    }
  };
  walk(v, 0);
  return {
    keys: v && typeof v === 'object' && !Array.isArray(v) ? Object.keys(v as object).filter((k) => /^[\w.:@-]{1,40}$/.test(k)).slice(0, MAX_KEYS) : [],
    names: Object.fromEntries(Object.entries(names).sort((a, b) => b[1] - a[1]).slice(0, 40)),
  };
}

/** Legacy names (scenes, knowledge, brand): personal data out of a free text, and out of every text of a value. */
export function redact(text: string): string {
  return stripText(text);
}
export function redactDeep<T>(v: T, key = ''): T {
  if (typeof v === 'string') {
    if (SECRET_KEYS.test(key)) return '[secret]' as T;
    if (BRAND_KEYS.test(key) && v) return `[text:${len(v)}]` as T;
    return stripText(v, { names: !STYLE_KEYS.test(key) }) as T;
  }
  if (Array.isArray(v)) return v.map((x) => redactDeep(x, key)) as T;
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, redactDeep(x, k)])) as T;
  return v;
}
