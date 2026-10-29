"""Path mapping between the machine that wrote a project and the one reading it (REEL_PATH_MAP).

Projects store absolute paths (plan params such as `images`, `words`, `src`, `music.file`; analysis.json `video`,
sheets.json). They were written on Windows (`C:/Users/me/Videos/a.studio/words_out.json`); in a Linux container the
same folder is mounted elsewhere (`/media`). The engine translates at its JSON boundary, like the server
(server/src/util/pathmap.ts - same rules, same tests):

    read  (plans, project JSON)  stored form -> local form   to_local()
    write (project JSON)         local form  -> stored form  to_store()

REEL_PATH_MAP = "from=to;from2=to2" (or newline-separated). `from` matches as a path prefix on whole segments:
Windows-style prefixes (drive letter or UNC) case-insensitively and with either slash, posix prefixes exactly. `*`
in `from` matches inside one segment. The first matching entry wins; writing back uses the first entry without `*`
whose `to` matches. Without REEL_PATH_MAP everything here is the identity.
"""
import json, os, re

_WIN = re.compile(r'^(?:[A-Za-z]:[\\/]|\\\\|//[^/])')


def is_win_path(p):
    return bool(_WIN.match(p))


def _trim(p):
    return p.rstrip('\\/') if len(p) > 1 else p


class Rule:
    __slots__ = ('frm', 'to', 'win', 'wildcard', 're')

    def __init__(self, frm, to):
        self.win = is_win_path(frm)
        self.frm = _trim(frm.replace('\\', '/') if self.win else frm)
        self.to = _trim(to.replace('\\', '/') if is_win_path(to) else to)
        self.wildcard = '*' in self.frm
        body = '[^/]*'.join(re.escape(x) for x in self.frm.split('*'))
        self.re = re.compile(f'^{body}(?=/|$)', re.I if self.win else 0)


def parse(value):
    rules = []
    for part in re.split(r'[;\n]', value or ''):
        frm, sep, to = part.partition('=')
        if sep and frm.strip() and to.strip(): rules.append(Rule(frm.strip(), to.strip()))
    return rules


class PathMap:
    def __init__(self, value):
        self.rules = parse(value) if isinstance(value, (str, type(None))) else list(value)

    @property
    def empty(self): return not self.rules

    def local_path(self, p):
        """One path (no '|' list): stored form -> local form; unmatched input comes back unchanged."""
        if not self.rules or not p: return p
        lead = p[:len(p) - len(p.lstrip())]; s = p.strip()
        norm = s.replace('\\', '/') if is_win_path(s) else s
        for r in self.rules:
            m = r.re.match(norm)
            if m: return lead + r.to + norm[m.end():]
        return p

    def store_path(self, p):
        """One path: local form -> stored form (entries with wildcards cannot be reversed)."""
        if not self.rules or not p: return p
        lead = p[:len(p) - len(p.lstrip())]; s = p.strip()
        norm = s.replace('\\', '/') if is_win_path(s) else s
        for r in self.rules:
            if r.wildcard: continue
            w = is_win_path(r.to)
            cmp, to = (norm.lower(), r.to.lower()) if w else (norm, r.to)
            if cmp == to or cmp.startswith(to + '/'): return lead + r.frm + norm[len(r.to):]
        return p

    def _string(self, s, one):
        if s.lstrip()[:1] in ('[', '{'):
            try: parsed = json.loads(s)
            except ValueError: parsed = None
            else:
                nxt = self._value(parsed, one)
                return s if nxt is parsed else json.dumps(nxt, ensure_ascii=False, separators=(',', ':'))
        if '|' not in s: return one(s)
        parts = s.split('|'); mapped = [one(x) for x in parts]
        return '|'.join(mapped) if mapped != parts else s

    def _value(self, v, one):
        """Copy on write: the same object comes back when nothing changed."""
        if isinstance(v, str): return self._string(v, one)
        if isinstance(v, list):
            out = None
            for i, x in enumerate(v):
                n = self._value(x, one)
                if n is not x:
                    if out is None: out = list(v)
                    out[i] = n
            return v if out is None else out
        if isinstance(v, dict):
            out = None
            for k, x in v.items():
                n = self._value(x, one)
                if n is not x:
                    if out is None: out = dict(v)
                    out[k] = n
            return v if out is None else out
        return v

    def to_local(self, v): return v if not self.rules else self._value(v, self.local_path)

    def to_store(self, v): return v if not self.rules else self._value(v, self.store_path)


_cache = [None, PathMap('')]


def current():
    """The process-wide map from REEL_PATH_MAP (re-read when the variable changes)."""
    key = os.environ.get('REEL_PATH_MAP')
    if _cache[0] != key: _cache[0], _cache[1] = key, PathMap(key)
    return _cache[1]


def to_local(v): return current().to_local(v)


def to_store(v): return current().to_store(v)


def local_path(p): return current().local_path(p)


# ---------- one-time migration (optional): python -m studio.pathmap rewrite <media root> [--dry-run] ----------
def rewrite(root, value=None, dry_run=False, log=print):
    """Rewrite the JSON files of every <stem>.studio project under `root` with their paths in local form (REEL_PATH_MAP
    applied for good), for a server that will not share the folder with the old machine again. Only files whose
    content changes are written (atomically). Stop the server first: it would see the rewrites as outside edits."""
    from pathlib import Path
    m = PathMap(os.environ.get('REEL_PATH_MAP') if value is None else value)
    if m.empty: raise SystemExit('REEL_PATH_MAP is empty: nothing to rewrite')
    changed = scanned = 0
    for proj in sorted(Path(root).rglob('*.studio')):
        if not proj.is_dir(): continue
        for f in sorted(proj.rglob('*.json')):
            if 'node_modules' in f.parts: continue
            scanned += 1
            try: raw = f.read_text(encoding='utf-8-sig'); doc = json.loads(raw)
            except (OSError, ValueError): continue
            new = m.to_local(doc)
            if new is doc: continue
            changed += 1; log(f'  {"would rewrite" if dry_run else "rewrote"} {f}')
            if not dry_run:
                tmp = f.with_name(f'.{f.name}.pathmap.tmp')
                tmp.write_text(json.dumps(new, ensure_ascii=False, indent=1) + '\n', encoding='utf-8'); os.replace(tmp, f)
    log(f'{changed} of {scanned} JSON files {"to rewrite" if dry_run else "rewritten"}')
    return changed


if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(description='REEL_PATH_MAP tools')
    sub = ap.add_subparsers(dest='cmd', required=True)
    r = sub.add_parser('rewrite', help='store every project path in local form (one-time migration)')
    r.add_argument('root'); r.add_argument('--dry-run', action='store_true'); r.add_argument('--map', help='instead of REEL_PATH_MAP')
    t = sub.add_parser('show', help='how one path maps'); t.add_argument('path')
    a = ap.parse_args()
    if a.cmd == 'rewrite': rewrite(a.root, a.map, a.dry_run)
    else: print(f'local: {local_path(a.path)}\nstore: {current().store_path(a.path)}')
