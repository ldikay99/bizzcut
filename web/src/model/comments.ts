// `comments` params (comment-box, messages): people's comments exactly as they were written, or screenshots of
// them. Same reading as vendor/fx.py parse_comments: a JSON list of {name, handle, avatar, text, image} (what the
// editor writes), or plain lines separated by "|" / new lines, each "text", "Name::text" or "Name::text::avatar".
// avatar / image are media items: an image file, a video file, "@t" (a frame of this video) or "clip.mp4@t".

export interface CommentItem {
  name: string;
  handle: string;
  avatar: string;
  text: string;
  /** a picture of the comment (screenshot): shown as the card instead of drawn text */
  image: string;
}

const KEYS: Record<keyof CommentItem, string[]> = {
  name: ['name', 'author', 'user', 'from'],
  handle: ['handle', 'username'],
  avatar: ['avatar', 'photo', 'pic'],
  text: ['text', 'comment', 'body', 'message'],
  image: ['image', 'screenshot', 'img'],
};

export const emptyComment = (): CommentItem => ({ name: '', handle: '', avatar: '', text: '', image: '' });

function normalise(r: unknown): CommentItem | null {
  if (typeof r === 'string') r = { text: r };
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const low: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r as Record<string, unknown>)) low[k.toLowerCase()] = v;
  const it = emptyComment();
  for (const k of Object.keys(KEYS) as (keyof CommentItem)[]) {
    const hit = KEYS[k].map((n) => low[n]).find((v) => v !== undefined && v !== null && v !== '');
    it[k] = hit === undefined ? '' : String(hit).trim();
  }
  return it;
}

/** every item, also the empty ones (the editor keeps a row the user is still filling in) */
export function readComments(v: unknown): CommentItem[] {
  if (v === undefined || v === null) return [];
  let raw: unknown[] | null = Array.isArray(v) ? v : null;
  if (!raw) {
    const s = String(v).trim();
    if (!s) return [];
    if (s[0] === '[' || s[0] === '{') {
      try {
        const j = JSON.parse(s) as unknown;
        raw = Array.isArray(j) ? j : [j];
      } catch {
        raw = null;
      }
    }
    if (!raw)
      raw = s.split(/\r?\n|\|/).map((line) => {
        const f = line.split('::').map((x) => x.trim());
        return f.length === 1 ? { text: f[0] } : { name: f[0], text: f[1], avatar: f[2] ?? '' };
      });
  }
  return raw.map(normalise).filter((x): x is CommentItem => !!x);
}

/** the comments an effect draws: items with neither text nor picture are dropped (fx.parse_comments) */
export function parseComments(v: unknown): CommentItem[] {
  return readComments(v).filter((it) => it.text || it.image);
}

/** what the editor stores: a JSON list, only the fields that are set */
export function serializeComments(items: CommentItem[]): string | null {
  const out = items.map((it) => {
    const o: Partial<CommentItem> = {};
    for (const k of ['name', 'handle', 'avatar', 'text', 'image'] as const) if (it[k]) o[k] = it[k];
    return o;
  });
  return out.length ? JSON.stringify(out) : null;
}

/**
 * Comments pasted as text (copied from a phone / a chat): one per line; "Name: text" (or "Name - text", or
 * "@handle text") gives the author. A line that is only a name or "@handle" names the comment on the next line
 * (the way apps lay comments out when copied).
 */
export function parsePastedComments(text: string): CommentItem[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const out: CommentItem[] = [];
  let pendingName = '';
  let pendingHandle = '';
  for (const line of lines) {
    const it = emptyComment();
    let m = /^([^:]{1,40}?):\s+(.+)$/.exec(line) ?? /^(.{1,40}?)\s+[-–—]\s+(.+)$/.exec(line);
    if (m && !/^https?$/i.test(m[1])) {
      const who = m[1].trim();
      if (who.startsWith('@')) it.handle = who;
      else it.name = who;
      it.text = m[2].trim();
    } else if ((m = /^(@[\w.]{1,30})\s+(.+)$/.exec(line))) {
      it.handle = m[1];
      it.text = m[2].trim();
    } else if (/^@[\w.]{1,30}$/.test(line)) {
      pendingHandle = line;
      continue;
    } else if (lines.length > 1 && !pendingName && !pendingHandle && /^[\p{Lu}][\p{L}'.-]*( [\p{Lu}][\p{L}'.-]*){0,2}$/u.test(line) && line.length <= 30) {
      // a lone capitalised name ("Ana Ruiz") over its comment
      pendingName = line;
      continue;
    } else it.text = line;
    if (!it.name && pendingName) it.name = pendingName;
    if (!it.handle && pendingHandle) it.handle = pendingHandle;
    pendingName = pendingHandle = '';
    out.push(it);
  }
  return out;
}

/** "Ana Ruiz" -> "AR", "@juan" -> "J" (fx.initials) */
export function initials(name: string): string {
  const parts = name.trim().replace(/^@+/, '').split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((p) => Array.from(p)[0]).join('').toUpperCase() || '?';
}

/** avatar colour from the name (fx.AVATAR_COLOURS / fx.avatar_colour) */
export const AVATAR_COLOURS: [number, number, number][] = [
  [233, 90, 140], [88, 101, 242], [16, 163, 127], [245, 158, 11], [14, 165, 233], [168, 85, 247], [239, 68, 68], [34, 197, 94],
];
export function avatarColour(it: Pick<CommentItem, 'name' | 'handle'>): [number, number, number] {
  let s = 0;
  for (const ch of it.name || it.handle) s += ch.codePointAt(0) ?? 0;
  return AVATAR_COLOURS[s % AVATAR_COLOURS.length];
}
