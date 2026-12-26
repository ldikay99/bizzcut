#!/usr/bin/env python3
"""Baja un video de una red (YouTube, Instagram, Facebook, X, Threads, TikTok y todo lo que soporte yt-dlp).

Uso (desde la raíz del repo):
  python kit/herramientas/descargar.py <enlace> [más enlaces] [opciones]

Deja en material/descargas/ (no va al repo):
  <sitio>_<id>_<título>.mp4      el video en la mejor calidad que haya, con audio
  <sitio>_<id>_<título>.json     título, autor, duración, descripción, URL, fecha, tamaño
  <sitio>_<id>_<título>.<idioma>.srt y .txt   subtítulos o transcripción automática, si el sitio los tiene

Opciones:
  --carpeta dir               otra carpeta de destino
  --cookies-from-browser N    usa la sesión abierta en ese navegador (chrome, firefox, brave, edge, chromium, safari…)
                              para contenido privado, con restricción de edad o cuando el sitio pide iniciar sesión.
                              Las cookies se leen del navegador en el momento y no se guardan en ningún archivo.
  --cookies archivo.txt       cookies en formato Netscape; el archivo tiene que estar FUERA del repo
  --compatible                prefiere H.264 + AAC (se abre en todo) aunque exista una versión VP9/AV1 mejor
  --max-alto N                no bajar más de N px de alto (1080, 720…)
  --idiomas es,en             idiomas de subtítulos a buscar (por defecto: el original, es y en)
  --sin-subtitulos            no buscar subtítulos
  --solo-datos                solo el .json y los subtítulos, sin bajar el video

Usa el yt-dlp de la .venv del repo (el del sistema es de 2024 y falla con Instagram). Para actualizarlo:
  PIP_USER=0 .venv/bin/pip install -U "yt-dlp[default]"
Si no hay subtítulos, la transcripción se saca con kit/herramientas/transcribir.py sobre el archivo bajado.
"""
import argparse, json, os, re, shutil, subprocess, sys
from pathlib import Path

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")


RAIZ = Path(__file__).resolve().parents[2]
VENV_PY = RAIZ / '.venv' / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')


def _yt_dlp():
    """El yt-dlp de la .venv. Si se llamó con otro Python, se vuelve a lanzar con el de la .venv."""
    en_venv = Path(sys.prefix).resolve() == (RAIZ / '.venv').resolve()
    if not en_venv and VENV_PY.exists() and not os.environ.get('DESCARGAR_REEXEC'):
        os.environ['DESCARGAR_REEXEC'] = '1'
        os.execv(str(VENV_PY), [str(VENV_PY), str(Path(__file__).resolve()), *sys.argv[1:]])
    try:
        import yt_dlp
    except ImportError:
        sys.exit('Falta yt-dlp en la .venv. Instálalo con:\n  PIP_USER=0 .venv/bin/pip install -U "yt-dlp[default]"')
    v = yt_dlp.version.__version__
    if v < '2025.06':
        print(f'  aviso: yt-dlp {v} es viejo y puede fallar. Actualiza: PIP_USER=0 .venv/bin/pip install -U "yt-dlp[default]"')
    return yt_dlp


def _limpio(texto, n=60):
    t = re.sub(r'[^\w\-]+', '_', texto or '', flags=re.UNICODE).strip('_')
    return t[:n].rstrip('_') or 'video'


def _duracion(archivo):
    """Instagram y otros no dicen cuánto dura: se le pregunta al archivo."""
    if not archivo or not os.path.exists(archivo) or not shutil.which('ffprobe'):
        return None
    try:
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', archivo], capture_output=True, text=True, encoding="utf-8", errors="replace")
        return round(float(r.stdout.strip()), 2)
    except ValueError:
        return None


def _srt_a_texto(srt: Path) -> str:
    """Texto corrido de un .srt. Los automáticos de YouTube repiten cada línea en el bloque siguiente: se quita lo repetido."""
    lineas = []
    for bloque in re.split(r'\n\s*\n', srt.read_text(encoding='utf-8', errors='replace')):
        for l in bloque.strip().splitlines():
            l = re.sub(r'<[^>]+>', '', l).strip()
            if not l or l.isdigit() or '-->' in l:
                continue
            if not lineas or lineas[-1] != l:
                lineas.append(l)
    return '\n'.join(lineas) + '\n'


AYUDA_SESION = """
  El sitio pide iniciar sesión (contenido privado, con restricción de edad o bloqueo por demasiadas peticiones).
  Abre el sitio en tu navegador con la sesión iniciada y repite con:
      --cookies-from-browser chrome        (o firefox, brave, edge, chromium, safari)
  Así se usa esa sesión solo para esta descarga: no se guarda ninguna cookie ni contraseña en el repo.
  Con Chrome en Linux puede pedir la clave del llavero; con Firefox no hace falta nada más."""


def bajar(url, a, yt_dlp):
    carpeta = Path(a.carpeta).resolve()
    carpeta.mkdir(parents=True, exist_ok=True)
    base = {
        'quiet': True, 'no_warnings': True, 'noprogress': False, 'restrictfilenames': True, 'windowsfilenames': True,
        'outtmpl': {'default': str(carpeta / '%(extractor_key)s_%(id)s_%(title).60B.%(ext)s')},
        'overwrites': False, 'noplaylist': True, 'retries': 5, 'fragment_retries': 5, 'concurrent_fragment_downloads': 4,
        'merge_output_format': 'mp4',
    }
    if shutil.which('node') and not shutil.which('deno'):
        base['js_runtimes'] = {'node': {}}                    # YouTube necesita un motor de JavaScript; por defecto solo busca deno
    if a.cookies_from_browser:
        base['cookiesfrombrowser'] = (a.cookies_from_browser,)
    if a.cookies:
        base['cookiefile'] = a.cookies
    alto = f'[height<={a.max_alto}]' if a.max_alto else ''
    base['format'] = f'bv*{alto}+ba/b{alto}/b'
    if a.compatible:
        base['format_sort'] = ['vcodec:h264', 'res', 'acodec:m4a']

    def intento(opc):
        with yt_dlp.YoutubeDL({**opc, 'skip_download': a.solo_datos}) as y:
            return y.sanitize_info(y.extract_info(url, download=True))
    try:
        try:
            info = intento(base)
        except yt_dlp.utils.DownloadError as e:
            # YouTube a veces pide «confirma que no eres un bot» según la red. Sin sesión, el reproductor incrustado suele pasar.
            if 'not a bot' not in str(e) or a.cookies_from_browser or a.cookies:
                raise
            print('  YouTube pide confirmar que no eres un bot: se reintenta con el reproductor incrustado…')
            base['extractor_args'] = {'youtube': {'player_client': ['web_embedded']}}
            info = intento(base)
    except yt_dlp.utils.DownloadError as e:
        msg = str(e)
        print(f'\n✗ No se pudo bajar {url}\n  {msg.splitlines()[0][:300]}')
        if re.search(r'log ?in|sign in|private|cookies|rate.?limit|not available|age|restricted|empty media response|confirm you', msg, re.I):
            print(AYUDA_SESION)
        return []

    # una publicación con varios videos (carrusel) llega como lista
    entradas = [e for e in (info.get('entries') or [info]) if e]
    hechos = []
    for e in entradas:
        archivo = None
        for d in e.get('requested_downloads') or []:
            archivo = d.get('filepath') or archivo
        if archivo:
            stem = Path(archivo).with_suffix('')
        else:
            stem = carpeta / f"{e.get('extractor_key', 'video')}_{e.get('id')}_{_limpio(e.get('title'))}"

        subs = []
        if not a.sin_subtitulos:
            subs = subtitulos(e, stem, base, a, yt_dlp)

        datos = {
            'titulo': e.get('title'), 'autor': e.get('uploader') or e.get('channel') or e.get('creator'),
            'usuario': (e.get('channel') if e.get('channel') and e.get('channel') != e.get('uploader') else None) or e.get('uploader_id') or e.get('channel_id'), 'url_autor': e.get('uploader_url') or e.get('channel_url'),
            'plataforma': e.get('extractor_key'), 'id': e.get('id'), 'url': e.get('webpage_url') or url, 'url_pedida': url,
            'duracion_s': e.get('duration') or _duracion(archivo), 'fecha': e.get('upload_date'), 'descripcion': e.get('description'),
            'ancho': e.get('width'), 'alto': e.get('height'), 'fps': e.get('fps'),
            'video': e.get('vcodec'), 'audio': e.get('acodec'), 'idioma': e.get('language'),
            'vistas': e.get('view_count'), 'me_gusta': e.get('like_count'), 'comentarios': e.get('comment_count'),
            'etiquetas': e.get('tags') or None, 'miniatura': e.get('thumbnail'),
            'archivo': Path(archivo).name if archivo else None,
            'tamano_mb': round(os.path.getsize(archivo) / 1048576, 2) if archivo and os.path.exists(archivo) else None,
            'subtitulos': [s.name for s in subs] or None,
        }
        fj = Path(str(stem) + '.json')
        fj.write_text(json.dumps({k: v for k, v in datos.items() if v is not None}, ensure_ascii=False, indent=1), encoding='utf-8')
        dur = f"{datos['duracion_s']:.0f} s" if datos.get('duracion_s') else 'duración desconocida'
        print(f"\n✓ {datos['titulo']} · {datos['autor'] or 'autor desconocido'} · {dur}")
        if archivo:
            print(f"  video  → {archivo}  ({datos['tamano_mb']} MB, {datos['ancho']}×{datos['alto']})")
        print(f'  datos  → {fj}')
        for s in subs:
            print(f'  texto  → {s}')
        if not subs and not a.sin_subtitulos:
            print('  sin subtítulos en el sitio. Transcripción: python kit/herramientas/transcribir.py <video> <carpeta>')
        hechos.append(archivo or str(fj))
    return hechos


def subtitulos(e, stem, base, a, yt_dlp):
    """Subtítulos hechos a mano y, si no hay, los automáticos. Si el sitio no los da o falla, el video ya está bajado igual."""
    idiomas = a.idiomas.split(',') if a.idiomas else list(dict.fromkeys(
        [x for x in [e.get('language'), (e.get('language') or '').split('-')[0], 'es', 'en'] if x]))
    hay = {**(e.get('automatic_captions') or {}), **(e.get('subtitles') or {})}
    quiero = [l for l in idiomas if l in hay or any(k.split('-')[0] == l for k in hay)]
    if not quiero:
        return []
    opc = {**base, 'skip_download': True, 'writesubtitles': True, 'writeautomaticsub': True, 'subtitleslangs': quiero,
           'subtitlesformat': 'srt/vtt/best', 'outtmpl': {'default': str(stem) + '.%(ext)s'}, 'quiet': True, 'no_warnings': True,
           'postprocessors': [{'key': 'FFmpegSubtitlesConvertor', 'format': 'srt'}]}
    try:
        with yt_dlp.YoutubeDL(opc) as y:
            y.extract_info(e.get('webpage_url') or e.get('original_url'), download=True)
    except Exception as err:                                   # un 429 en los subtítulos no debe tumbar la descarga
        print(f'  (subtítulos no disponibles ahora: {str(err).splitlines()[0][:160]})')
    salen = []
    for srt in sorted(stem.parent.glob(glob_seguro(stem.name) + '.*.srt')):
        txt = srt.with_suffix('.txt')
        txt.write_text(_srt_a_texto(srt), encoding='utf-8')
        salen += [srt, txt]
    return salen


def glob_seguro(nombre):
    return re.sub(r'([\[\]*?])', r'[\1]', nombre)


def main():
    p = argparse.ArgumentParser(description='Baja videos de redes con yt-dlp, con sus datos y subtítulos.', add_help=True)
    p.add_argument('enlaces', nargs='+')
    p.add_argument('--carpeta', default=str(RAIZ / 'material' / 'descargas'))
    p.add_argument('--cookies-from-browser', metavar='NAVEGADOR')
    p.add_argument('--cookies', metavar='ARCHIVO')
    p.add_argument('--compatible', action='store_true')
    p.add_argument('--max-alto', type=int)
    p.add_argument('--idiomas')
    p.add_argument('--sin-subtitulos', action='store_true')
    p.add_argument('--solo-datos', action='store_true')
    a = p.parse_args()
    if a.cookies:
        c = Path(a.cookies).resolve()
        if RAIZ in c.parents:
            sys.exit(f'✗ {c} está dentro del repo. Las cookies no se guardan aquí: muévelo fuera (por ejemplo a ~/.config/) '
                     'o usa --cookies-from-browser.')
        if not c.exists():
            sys.exit(f'✗ No existe {c}')
    yt_dlp = _yt_dlp()
    print(f'yt-dlp {yt_dlp.version.__version__} → {a.carpeta}')
    hechos = []
    for url in a.enlaces:
        hechos += bajar(url, a, yt_dlp)
    if not hechos:
        sys.exit(1)


if __name__ == '__main__':
    main()
