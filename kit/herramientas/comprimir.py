#!/usr/bin/env python3
"""Deja un video mucho más liviano sin pérdida visible. Nunca pisa el original.

Uso (desde la raíz del repo):
  python kit/herramientas/comprimir.py <video> [salida.mp4] [opciones]

Modos:
  (por defecto)        busca solo la compresión más fuerte que mantiene la calidad objetivo (VMAF 95: no se nota la
                       diferencia) probando trozos del video, y codifica con preset lento
  --crf N              calidad fija, sin búsqueda (18 = casi idéntico, 23 = normal, 28 = liviano)
  --mb N               tamaño máximo en MB, a dos pasadas (WhatsApp: 16 como video, 100 como documento; correo: 25)

Opciones:
  --vmaf N             calidad objetivo de la búsqueda (95 por defecto; 93 = más liviano, 97 = más fiel)
  --codec h264|h265|av1   h264 por defecto (se abre en todo). h265 y av1 pesan menos y no todos los equipos los abren
  --escala N           lado corto en px (720 deja 1280×720 o 720×1280). Nunca agranda
  --fps N              baja los fotogramas por segundo (nunca los sube)
  --preset P           preset del codificador (slow por defecto; medium es más rápido y pesa un poco más)
  --audio-kbps N       audio AAC a N kb/s (160 por defecto; 128 con --mb). Si el audio ya es AAC y pesa menos, se copia tal cual
  --sin-audio          quita el audio
  --sin-medir          no calcular VMAF/SSIM al final (ahorra tiempo en videos largos)

Conserva: orientación, espacio de color (BT.709/BT.601, rango), todas las pistas de audio y la fecha. Pone +faststart.
Un video HDR (10 bits) se pasa a H.265 de 10 bits para no lavar los colores.
Salida por defecto: <video>_liviano.mp4 junto al original (o _liviano_2, _3… si ya existe).
"""
import argparse, json, os, re, shutil, subprocess, sys, tempfile, time
from pathlib import Path

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")


CODECS = {
    # nombre: (codificador, crf mínimo y máximo de la búsqueda, argumentos)
    'h264': ('libx264', 17, 32, ['-profile:v', 'high']),
    'h265': ('libx265', 18, 34, ['-tag:v', 'hvc1', '-x265-params', 'log-level=error']),
    'av1': ('libsvtav1', 20, 48, ['-svtav1-params', 'tune=0']),
}
PRESET_AV1 = {'veryslow': '3', 'slower': '4', 'slow': '5', 'medium': '7', 'fast': '9', 'faster': '10', 'veryfast': '11'}


def ruta_en_filtro(p):
    """Una ruta dentro de las opciones de ffmpeg: los dos puntos de C:\\ se leerían como otra opción."""
    return str(p).replace('\\', '/').replace(':', '\\:')


def run(cmd, **k):
    return subprocess.run(cmd, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace", **k)


def sondear(f):
    d = json.loads(run(['ffprobe', '-v', 'error', '-show_format', '-show_streams', '-of', 'json', str(f)]).stdout)
    v = next((s for s in d['streams'] if s['codec_type'] == 'video' and s.get('disposition', {}).get('attached_pic') != 1), None)
    if not v:
        sys.exit(f'✗ {f} no tiene video')
    aud = [s for s in d['streams'] if s['codec_type'] == 'audio']
    dur = float(d['format'].get('duration') or v.get('duration') or 0)
    num, den = (v.get('avg_frame_rate') or '0/1').split('/')
    fps = float(num) / float(den) if float(den) else 0
    rot = 0
    for sd in v.get('side_data_list', []):
        if 'rotation' in sd:
            rot = int(sd['rotation'])
    w, h = v['width'], v['height']
    if abs(rot) % 180 == 90:
        w, h = h, w                                            # ffmpeg gira solo: así es como se ve
    return {'v': v, 'aud': aud, 'dur': dur, 'fps': fps, 'w': w, 'h': h, 'rot': rot,
            'kbps': float(d['format'].get('bit_rate') or 0) / 1000, 'bytes': int(d['format'].get('size') or os.path.getsize(f))}


def hay_filtro(nombre):
    return bool(re.search(rf'\b{nombre}\b', run(['ffmpeg', '-hide_banner', '-filters']).stdout))


def progreso(cmd, dur, titulo):
    """Corre ffmpeg mostrando porcentaje, velocidad y tiempo restante (una línea cada 5 s en un registro)."""
    p = subprocess.Popen([*cmd[:1], '-progress', 'pipe:1', '-nostats', *cmd[1:]], stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace")
    t0 = time.time(); ultimo = -1; tty = sys.stdout.isatty()
    for linea in p.stdout:
        m = re.match(r'out_time_us=(\d+)', linea)
        if not m or not dur:
            continue
        hecho = min(1.0, int(m.group(1)) / 1e6 / dur); seg = time.time() - t0
        falta = seg / hecho * (1 - hecho) if hecho > 0.01 else 0
        txt = f'  {titulo}: {hecho * 100:3.0f} % · {int(m.group(1)) / 1e6 / max(seg, 0.1):.2f}× · faltan ~{falta:.0f} s'
        if tty:
            print('\r' + txt + '   ', end='', flush=True)
        elif int(seg / 5) != ultimo:
            ultimo = int(seg / 5); print(txt, flush=True)
    err = p.stderr.read(); p.wait()
    if tty:
        print('\r' + ' ' * 70 + '\r', end='')
    if p.returncode:
        sys.exit(f'✗ ffmpeg falló ({titulo}):\n{err[-1500:]}')
    print(f'  {titulo}: listo en {time.time() - t0:.0f} s', flush=True)


def filtros(src, a, hdr):
    """Filtros de video, y el tamaño y los fps con que queda."""
    f = []; w, h, fps = src['w'], src['h'], src['fps']
    if a.escala and a.escala < min(w, h):
        k = a.escala / min(w, h)
        w, h = int(round(w * k / 2) * 2), int(round(h * k / 2) * 2)
        f.append(f'scale={w}:{h}:flags=lanczos')
    elif w % 2 or h % 2:
        w, h = w - w % 2, h - h % 2; f.append(f'crop={w}:{h}')
    if a.fps and fps and a.fps < fps - 0.01:
        fps = a.fps; f.append(f'fps={a.fps:g}')
    f.append('format=' + ('yuv420p10le' if hdr else 'yuv420p'))
    return f, w, h, fps


def color(src):
    """Las mismas etiquetas de color del original, para que no cambien ni el contraste ni los tonos."""
    v = src['v']; out = []
    for clave, arg in (('color_primaries', '-color_primaries'), ('color_transfer', '-color_trc'), ('color_space', '-colorspace'), ('color_range', '-color_range')):
        val = v.get(clave)
        if val and val not in ('unknown', 'unspecified', 'reserved'):
            out += [arg, val]
    return out


def args_video(a, crf=None, kbps=None, pasada=None, log=None):
    enc, _, _, extra = CODECS[a.codec]
    preset = PRESET_AV1.get(a.preset, '5') if a.codec == 'av1' else a.preset
    out = ['-c:v', enc, '-preset', preset, *extra]
    if crf is not None:
        out += ['-crf', str(crf)]
    else:
        out += ['-b:v', f'{kbps:.0f}k']
        if a.codec == 'h264':
            out += ['-maxrate', f'{kbps * 1.6:.0f}k', '-bufsize', f'{kbps * 3:.0f}k']
        if a.codec == 'h265':
            out[out.index('-x265-params') + 1] += f':pass={pasada}:stats={ruta_en_filtro(log)}'
        else:
            out += ['-pass', str(pasada), '-passlogfile', log]
    return out


def args_audio(src, a, kbps):
    if a.sin_audio or not src['aud']:
        return ['-an']
    copiar = all(s.get('codec_name') == 'aac' and 0 < float(s.get('bit_rate') or 0) <= kbps * 1000 * 1.15 for s in src['aud'])
    if copiar:
        return ['-map', '0:a', '-c:a', 'copy']
    return ['-map', '0:a', '-c:a', 'aac', '-b:a', f'{kbps}k']


def medir(ref, dist, vf_ref, dur, ss=None, t=None, titulo='calidad'):
    """VMAF (o SSIM si este ffmpeg no trae libvmaf) de dist contra ref. Al original se le aplican los mismos filtros."""
    corte = (['-ss', f'{ss:.3f}', '-t', f'{t:.3f}'] if ss is not None else [])
    vmaf = hay_filtro('libvmaf')
    # en videos largos se mide uno de cada N fotogramas: el promedio casi no cambia y tarda N veces menos
    sub = max(1, int((t or dur) * 30 / 1800))
    met = (f'libvmaf=n_threads={os.cpu_count()}:n_subsample={sub}:log_fmt=json:log_path=' + '{log}') if vmaf else 'ssim=stats_file={log}'
    with tempfile.TemporaryDirectory(prefix='comprimir-') as tmp:
        log = os.path.join(tmp, 'm.log')
        lavfi = f"[0:v]setpts=PTS-STARTPTS[d];[1:v]{vf_ref},setpts=PTS-STARTPTS[r];[d][r]{met.format(log=chr(39) + ruta_en_filtro(log) + chr(39))}"
        cmd = ['ffmpeg', '-v', 'error', '-i', str(dist), *corte, '-i', str(ref), '-lavfi', lavfi, '-an', '-f', 'null', '-']
        if titulo:
            progreso(cmd, t or dur, titulo)
        else:
            run(cmd)
        if vmaf:
            d = json.load(open(log, encoding='utf-8'))['pooled_metrics']['vmaf']
            return 'VMAF', d['mean'], d.get('harmonic_mean', d['mean']), d['min']
        vals = [float(m) for m in re.findall(r'All:([\d.]+)', open(log, encoding='utf-8').read())]
        return 'SSIM', sum(vals) / len(vals), sum(vals) / len(vals), min(vals)


def buscar_crf(entrada, src, a, vf, tmp):
    """El CRF más alto (archivo más liviano) cuyo VMAF en trozos repartidos por el video no baja del objetivo."""
    _, lo, hi, _ = CODECS[a.codec]
    dur = src['dur']
    if dur <= 24:
        trozos = [(0, dur)]
    else:
        n = 4 if dur < 600 else 6; largo = 4.0
        trozos = [(dur * (i + 0.5) / n - largo / 2, largo) for i in range(n)]
    print(f"  buscando la calidad: {len(trozos)} trozo(s), {sum(t for _, t in trozos):.0f} s en total · objetivo VMAF {a.vmaf:g}")
    vff = ','.join(vf)

    def prueba(crf):
        vals = []
        for i, (ss, t) in enumerate(trozos):
            out = os.path.join(tmp, f'p{crf}_{i}.mp4')
            run(['ffmpeg', '-v', 'error', '-y', '-ss', f'{ss:.3f}', '-t', f'{t:.3f}', '-i', str(entrada), '-map', '0:v:0', '-vf', vff,
                 *args_video(a, crf=crf), '-an', out])
            vals.append((medir(entrada, out, vff, t, ss, t, titulo=None)[1], os.path.getsize(out)))
        m = sum(v for v, _ in vals) / len(vals)
        print(f"    crf {crf}: VMAF {m:.2f} · {sum(b for _, b in vals) * 8 / 1000 / sum(t for _, t in trozos):.0f} kb/s", flush=True)
        return m

    mejor = None
    while lo <= hi:                                             # búsqueda binaria: 4 o 5 pruebas
        mid = (lo + hi) // 2
        if prueba(mid) >= a.vmaf:
            mejor = mid; lo = mid + 1
        else:
            hi = mid - 1
    if mejor is None:
        mejor = CODECS[a.codec][1]
        print(f'    ni el crf {mejor} llega al objetivo en los trozos: se usa ese, que es el más fiel de la búsqueda')
    return mejor


def main():
    p = argparse.ArgumentParser(description='Comprime un video sin pérdida visible.')
    p.add_argument('entrada'); p.add_argument('salida', nargs='?')
    p.add_argument('--crf', type=int); p.add_argument('--mb', type=float); p.add_argument('--vmaf', type=float, default=95)
    p.add_argument('--codec', choices=list(CODECS)); p.add_argument('--escala', type=int); p.add_argument('--fps', type=float)
    p.add_argument('--preset', default='slow'); p.add_argument('--audio-kbps', type=int)
    p.add_argument('--sin-audio', action='store_true'); p.add_argument('--sin-medir', action='store_true')
    a = p.parse_args()
    entrada = Path(a.entrada).resolve()
    if not entrada.exists():
        sys.exit(f'✗ No existe {entrada}')
    if a.crf is not None and a.mb:
        sys.exit('✗ --crf y --mb no van juntos: o calidad fija o tamaño máximo')
    src = sondear(entrada)
    v = src['v']
    hdr = v.get('color_transfer') in ('smpte2084', 'arib-std-b67') or '10' in v.get('pix_fmt', '')
    if hdr and a.codec == 'h264':
        sys.exit('✗ El video es HDR o de 10 bits: en H.264 de 8 bits los colores salen lavados. Usa --codec h265 (o av1).')
    a.codec = a.codec or ('h265' if hdr else 'h264')

    if a.salida:
        salida = Path(a.salida).resolve()
    else:
        salida = entrada.with_name(entrada.stem + '_liviano.mp4'); n = 2
        while salida.exists():
            salida = entrada.with_name(f'{entrada.stem}_liviano_{n}.mp4'); n += 1
    if salida == entrada:
        sys.exit('✗ La salida es el mismo archivo que el original: elige otro nombre')
    if salida.exists():
        sys.exit(f'✗ Ya existe {salida}: elige otro nombre (no se pisa nada)')
    salida.parent.mkdir(parents=True, exist_ok=True)

    vf, w, h, fps = filtros(src, a, hdr)
    akbps = a.audio_kbps or (128 if a.mb else 160)
    aa = args_audio(src, a, akbps)
    comun = ['-map', '0:v:0', '-vf', ','.join(vf), *color(src), '-map_metadata', '0', '-movflags', '+faststart']
    print(f"{entrada.name}: {src['w']}×{src['h']} · {src['fps']:.2f} fps · {src['dur']:.1f} s · {v['codec_name']} · {src['bytes'] / 1048576:.1f} MB ({src['kbps']:.0f} kb/s)"
          + (' · HDR/10 bits' if hdr else ''))
    cambios = [x for x in (f'{w}×{h}' if (w, h) != (src['w'], src['h']) else '', f'{fps:g} fps' if abs(fps - src['fps']) > 0.01 else '') if x]
    print(f"→ {a.codec.upper()} · preset {a.preset}" + (f" · {' · '.join(cambios)}" if cambios else ''))

    t0 = time.time()
    with tempfile.TemporaryDirectory(prefix='comprimir-') as tmp:
        if a.mb:
            n_aud = 0 if '-an' in aa else len(src['aud'])
            audio_kb = (sum(float(s.get('bit_rate') or akbps * 1000) for s in src['aud']) / 1000 if 'copy' in aa else akbps * n_aud)
            total_kb = a.mb * 8 * 1024 * 1024 / 1000 / src['dur']
            vk = total_kb * 0.975 - audio_kb                    # 2,5 % para el contenedor y lo que se pase el control de tasa
            if vk < 80:
                sys.exit(f'✗ {a.mb:g} MB no alcanzan para {src["dur"]:.0f} s ni con el audio a {akbps} kb/s. Sube el límite, usa --escala o --sin-audio.')
            bpp = vk * 1000 / (w * h * (fps or 30))
            if bpp < 0.035 and a.codec == 'h264':
                print(f'  aviso: a {vk:.0f} kb/s en {w}×{h} se van a notar bloques. Va mejor con --escala {720 if min(w, h) > 720 else 480} o --codec h265.')
            for intento in (1, 2):
                log = os.path.join(tmp, f'pasada{intento}')
                progreso(['ffmpeg', '-v', 'error', '-y', '-i', str(entrada), *comun, *args_video(a, kbps=vk, pasada=1, log=log), '-an', '-f', 'null', '-'], src['dur'], 'pasada 1 de 2')
                progreso(['ffmpeg', '-v', 'error', '-y', '-i', str(entrada), *comun, *args_video(a, kbps=vk, pasada=2, log=log), *aa, str(salida)], src['dur'], 'pasada 2 de 2')
                peso = os.path.getsize(salida) / 1048576
                if peso <= a.mb or intento == 2:
                    break
                vk *= a.mb / peso * 0.985                       # se pasó por poco: se repite con la tasa corregida
                print(f'  quedó en {peso:.2f} MB, por encima del límite: se repite a {vk:.0f} kb/s')
                salida.unlink()
            modo = f'{a.mb:g} MB máx. · video a {vk:.0f} kb/s'
        else:
            crf = a.crf if a.crf is not None else (buscar_crf(entrada, src, a, vf, tmp) if hay_filtro('libvmaf') else 20)
            progreso(['ffmpeg', '-v', 'error', '-y', '-i', str(entrada), *comun, *args_video(a, crf=crf), *aa, str(salida)], src['dur'], f'codificando (crf {crf})')
            modo = f'crf {crf}'

    dst = sondear(salida)
    ahorro = 100 * (1 - dst['bytes'] / src['bytes'])
    print(f"\n  antes   {src['bytes'] / 1048576:8.2f} MB  ({src['kbps']:.0f} kb/s)")
    print(f"  después {dst['bytes'] / 1048576:8.2f} MB  ({dst['kbps']:.0f} kb/s) · {modo}")
    print(f"  ahorro  {ahorro:.1f} %" + (f" · {src['bytes'] / dst['bytes']:.1f} veces más liviano" if ahorro > 0 else ''))
    dv = dst['v']
    print(f"  salida  {dv['codec_name']} {dv.get('profile', '')} · {dst['w']}×{dst['h']} · {dst['fps']:.2f} fps · {dv.get('pix_fmt')} · "
          f"color {dv.get('color_space', 'sin etiqueta')}/{dv.get('color_range', '?')} · audio {'copiado' if 'copy' in aa else ('no' if '-an' in aa else f'AAC {akbps} kb/s')}")
    if not a.sin_medir:
        nombre, media, arm, minimo = medir(entrada, salida, ','.join(vf), src['dur'], titulo='midiendo contra el original')
        if nombre == 'VMAF':
            juicio = 'no se distingue del original' if media >= 95 else 'muy buena, diferencia difícil de ver' if media >= 90 else 'buena, se nota al comparar' if media >= 80 else 'se nota la compresión'
            print(f'  VMAF    {media:.2f} de 100 (peor fotograma {minimo:.1f}) · {juicio}')
        else:
            print(f'  SSIM    {media:.4f} (peor fotograma {minimo:.4f}; 1 = idéntico)')
        if cambios:
            print('          (medido contra el original llevado al mismo tamaño y fps)')
    if ahorro < 5 and not a.mb:
        print('  El original ya estaba bien comprimido: casi no hay nada que ganar sin perder calidad. '
              'Si igual tiene que pesar menos, usa --mb N o --escala.')
    print(f"  → {salida}  ({time.time() - t0:.0f} s)")


if __name__ == '__main__':
    main()
