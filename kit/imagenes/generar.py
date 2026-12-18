#!/usr/bin/env python3
"""Genera una imagen con Nano Banana (gemini-2.5-flash-image, el modelo barato de Google).

  generar.py "descripción" sale.png [--aspecto 16:9] [--ref foto.jpg ...]

La clave va en ~/.config/gemini.env (GEMINI_API_KEY=...), nunca en el repo.
--aspecto: 1:1, 16:9, 9:16, 4:3, 3:4, 3:2, 2:3, 4:5, 5:4, 21:9.   --ref: imágenes de referencia (estilo, objeto, sujeto).
Escribe siempre un archivo nuevo; si ya existe, no lo pisa (usa --pisar).
"""
import argparse, base64, json, mimetypes, os, sys, urllib.request

MODELO = 'gemini-2.5-flash-image'
URL = f'https://generativelanguage.googleapis.com/v1beta/models/{MODELO}:generateContent'


def clave():
    k = os.environ.get('GEMINI_API_KEY')
    if not k:
        p = os.path.expanduser('~/.config/gemini.env')
        if os.path.exists(p):
            for linea in open(p):
                if linea.startswith('GEMINI_API_KEY='): k = linea.split('=', 1)[1].strip()
    if not k: sys.exit('Falta GEMINI_API_KEY en ~/.config/gemini.env')
    return k


def generar(texto, sale, aspecto='16:9', refs=(), intentos=3):
    partes = [{'text': texto}]
    for r in refs:
        partes.append({'inlineData': {'mimeType': mimetypes.guess_type(r)[0] or 'image/jpeg',
                                      'data': base64.b64encode(open(r, 'rb').read()).decode()}})
    cuerpo = json.dumps({'contents': [{'role': 'user', 'parts': partes}],
                         'generationConfig': {'responseModalities': ['IMAGE'], 'imageConfig': {'aspectRatio': aspecto}}}).encode()
    for i in range(intentos):
        req = urllib.request.Request(URL, cuerpo, {'Content-Type': 'application/json', 'x-goog-api-key': clave()})
        try:
            d = json.load(urllib.request.urlopen(req, timeout=180))
        except Exception as e:
            print(f'  intento {i + 1}: {e}', file=sys.stderr); continue
        for p in d.get('candidates', [{}])[0].get('content', {}).get('parts', []):
            if 'inlineData' in p:
                datos = base64.b64decode(p['inlineData']['data'])
                os.makedirs(os.path.dirname(os.path.abspath(sale)), exist_ok=True)
                open(sale, 'wb').write(datos)
                return sale
        print(f'  intento {i + 1}: sin imagen ({str(d)[:200]})', file=sys.stderr)
    sys.exit(f'No se generó {sale}')


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('texto'); ap.add_argument('sale')
    ap.add_argument('--aspecto', default='16:9'); ap.add_argument('--ref', nargs='*', default=[])
    ap.add_argument('--pisar', action='store_true')
    a = ap.parse_args()
    if os.path.exists(a.sale) and not a.pisar: sys.exit(f'{a.sale} ya existe (usa --pisar)')
    print(generar(a.texto, a.sale, a.aspecto, a.ref))
