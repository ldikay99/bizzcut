#!/usr/bin/env python3
"""Compositor del reel v3 "Editar con Claude" (1080x1920, 30 fps, 22,8 s).

Capas por fotograma:  toma graduada -> capa DETRÁS (texto tras ella) -> Dayanne recortada (matte RVM refinado)
                      -> movimiento de cámara -> capa FRENTE (HUD, banners, widgets; vidrio esmerilado real debajo).
Escenas propias: S1, S5, S6 (con pantalla dividida y filtros), S7 (muro), S8, S10. Las de la app (S2, S3, S4, S9) vienen
del Agente A en ../escenas_app/salida/S*.mp4; si aún no están, se dibuja un marcador.

Uso:
  python componer.py --fotos 0.9,1.6 [--sufijo x]     fotos a resolución completa + copia de control (caja de la cara)
  python componer.py --video salida.mp4               video mudo (necesita capas/frente.mov y capas/detras.mov)
Cada fotograma comprueba que la capa FRENTE no pise la caja de la cara (+15 %) y lo reporta."""
import argparse, json, math, os, subprocess, sys
import cv2, numpy as np
sys.path.insert(0, "/home/dikay/Documentos/bizzcut/motor")
os.chdir(os.path.dirname(os.path.abspath(__file__)))
import looks

W, H, FPS, FIN = 1080, 1920, 30, 22.8
N = int(round(FIN * FPS))
APP = {"S2": (1.80, 3.00), "S3": (3.00, 80 / 30 + 3.0), "S4": (80 / 30 + 3.0, 7.10), "S9": (17.40, 20.70)}
APP_DIR = "../escenas_app/salida"
TOMAS = json.load(open("tomas/tomas.json"))
PUSH = -340                       # S5: la toma sube para dejar sitio al dock AUTO-EDIT
# (id, inicio, fin, look)
PLANOS = [("s1a", 0.0, 1.00, "dia"), ("s1b", 1.00, 1.80, "dia"), ("s5a", 7.10, 8.05, "dia"), ("s5b", 8.05, 9.00, "dia"), ("s5c", 9.00, 9.55, "noche"),
          ("s5d1", 9.55, 9.90, "noche"), ("s5d2", 9.90, 10.30, "dia"), ("s6a", 10.30, 11.30, "noche"), ("s6b", 11.30, 12.34, "noche"),
          ("split", 12.34, 13.40, None), ("muro", 13.40, 15.14, None), ("s8a", 15.14, 15.90, "bn"), ("s8b", 15.90, 16.65, "bn"),
          ("s8c", 16.65, 17.40, "bn"), ("s10", 20.70, 22.80, "dia")]


def ease_out(u, p=3): u = min(1, max(0, u)); return 1 - (1 - u) ** p
def ease_in(u, p=3): u = min(1, max(0, u)); return u ** p
def ease_io(u): u = min(1, max(0, u)); return u * u * (3 - 2 * u)


# ------------------------------------------------------------------ lectura de tomas, matte y caras
class Toma:
    cache = {}

    def __init__(self, i):
        self.i = i; self.pre = TOMAS[i]["pre"]; self.path = f"tomas/{i}.mp4"
        c = json.load(open(f"tomas/{i}.caras.json")); self.caras = c["caras"]
        self.frames = None; self.store = None

    @classmethod
    def get(cls, i):
        if i not in cls.cache:
            if len(cls.cache) > 3: cls.cache.pop(next(iter(cls.cache)))
            cls.cache[i] = Toma(i)
        return cls.cache[i]

    def n(self): return len(self.caras)

    def idx(self, t, t0): return int(min(self.n() - 1, max(0, round((t - t0 + self.pre) * FPS))))

    def frame(self, k):
        if self.frames is None and MODO_VIDEO:
            raw = subprocess.run(["ffmpeg", "-v", "error", "-i", self.path, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
            self.frames = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
        if self.frames is not None: return self.frames[min(k, len(self.frames) - 1)].copy()
        raw = subprocess.run(["ffmpeg", "-v", "error", "-i", self.path, "-vf", f"select=eq(n\\,{k})", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
        return np.frombuffer(raw, np.uint8).reshape(H, W, 3).copy()

    def matte(self, k, rgb):
        if self.store is None:
            from studio.track import hi_store
            self.store = hi_store(self.path)
        from studio.matting import refine
        m = refine(rgb, self.store.hi(k))
        return np.clip(m, 0, 1).astype(np.float32)

    def cara(self, k):
        cx, cy, w, h = self.caras[min(k, len(self.caras) - 1)]
        return cx, cy, w * 1.15, h * 1.15          # caja + 15 %


def grade(img, look, t=0.0):
    if look == "dia": return looks.dia(img)
    if look == "noche": return looks.noche(img)
    if look == "bn": return looks.bn(looks.noche(img), 7, seed=int(t * 30))
    if look in looks.FILTROS: return looks.FILTROS[look](img)
    return img


# ------------------------------------------------------------------ cámara por plano
def camara(pid, t, t0, t1, cara):
    """-> dict(s, c=(cx,cy), d=(dx,dy), rot, mblur, radial)"""
    cx, cy = cara[0], cara[1]
    c = dict(s=1.0, c=(cx, cy), d=(0.0, 0.0), rot=0.0, mblur=0, radial=0.0)
    u = t - t0
    if pid == "s1a":
        c["s"] = 1.0 + 0.02 * u
    elif pid == "s1b":
        c["s"] = 1.0 + 0.08 * ease_out(u / 0.30) + 0.02 * u
        if t > 1.70:   # whip de salida hacia la app
            v = (t - 1.70) / 0.10; c["d"] = (-900 * v * v, 0); c["mblur"] = int(40 + 160 * v)
    elif pid in ("s5a", "s5b", "s5c", "s5d1", "s5d2"):
        c["d"] = (0.0, PUSH - (70 if pid == "s5b" else 0) + (30 if pid == "s5d1" else 0))
        if pid == "s5a":   # empalma con el último cuadro de S4 (mismo recorte) y se abre al encuadre del S5
            c["s"] = 1.0 + 0.02 * u; k = 1080 / 608; s0 = 608 / 486
            c["M0"] = np.array([[s0, 0, -s0 * (649 - 588) * k], [0, s0, -s0 * 216 * k]], np.float32); c["mix"] = ease_io(u / 0.32)
        if pid == "s5b": c["s"] = 1.03 + 0.03 * u
        if pid == "s5c":
            z = ease_out((t - 9.04) / 0.10, 2)
            c["s"] = 1.0 + 0.30 * z + 0.04 * max(0, t - 9.14)
            if 9.03 <= t <= 9.16: c["radial"] = 0.10 * (1 - abs((t - 9.08) / 0.07))
        if pid == "s5d1":
            c["s"] = 1.02 + 0.03 * u
            if t > 9.80:
                v = (t - 9.80) / 0.10; c["d"] = (-1000 * v * v, PUSH + 30); c["mblur"] = int(60 + 180 * v)
        if pid == "s5d2":
            if t < 10.00:
                v = 1 - (t - 9.90) / 0.10; c["d"] = (1000 * v * v, PUSH); c["mblur"] = int(60 + 180 * v)
            c["s"] = 1.02 + 0.02 * u
    elif pid in ("s6a", "s6b"):
        c["s"] = 1.0 + 0.025 * u
        if pid == "s6a": c["s"] += 0.12 * (1 - ease_out(u / 0.18))          # zoom-in de entrada al S6
    elif pid in ("s8a", "s8b", "s8c"):
        c["s"] = 1.02 + 0.035 * u
        if pid != "s8a": c["s"] += 0.08 * (1 - ease_out(u / 0.12))
    elif pid == "s10":
        c["s"] = 1.0 + 0.03 * u + 0.10 * (1 - ease_out(u / 0.25))
    return c


def matriz(c):
    s, (cx, cy), (dx, dy), r = c["s"], c["c"], c["d"], math.radians(c["rot"])
    a, b = s * math.cos(r), s * math.sin(r)
    M = np.array([[a, -b, cx - a * cx + b * cy + dx], [b, a, cy - b * cx - a * cy + dy]], np.float32)
    if "M0" in c and c["mix"] < 1: M = c["M0"] * (1 - c["mix"]) + M * c["mix"]
    return M


def aplicar(img, c):
    M = matriz(c)
    out = cv2.warpAffine(img, M, (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
    if c["radial"] > 0:
        acc = out.astype(np.float32)
        for j in range(1, 6):
            cc = dict(c); cc["s"] = c["s"] * (1 - c["radial"] * j / 5); acc += cv2.warpAffine(img, matriz(cc), (W, H), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_REFLECT)
        out = (acc / 6).astype(np.uint8)
    if c["mblur"] > 1: out = cv2.blur(out, (c["mblur"], 1))
    return out


def caja_tr(caja, c):
    cx, cy, w, h = caja; M = matriz(c)
    x, y = M[0, 0] * cx + M[0, 1] * cy + M[0, 2], M[1, 0] * cx + M[1, 1] * cy + M[1, 2]
    sc = math.hypot(M[0, 0], M[1, 0])
    return x, y, w * sc, h * sc


# ------------------------------------------------------------------ escenas especiales
def over(dst, rgba):
    a = rgba[..., 3:4].astype(np.float32) / 255
    return (dst.astype(np.float32) * (1 - a) + rgba[..., :3].astype(np.float32) * a).astype(np.uint8)


def split(t):
    """S6: arriba la referencia (duotono), abajo su toma con filtros que cambian y barrido final. -> img, [cajas]"""
    out = np.zeros((H, W, 3), np.uint8); cajas = []
    yb = 967
    # abajo: s6c
    tb = Toma.get("s6c"); k = tb.idx(t, 12.34); f = looks.noche(tb.frame(k))
    lk = None
    if t >= 12.48: lk = "moody"
    if t >= 12.62: lk = "bn"
    if t >= 12.76: lk = "cine"
    g = looks.FILTROS[lk](f) if lk else f
    if t >= 12.94:
        duo = looks.duotono(f)
        v = ease_io((t - 12.94) / 0.18); xe = int(-120 + v * (W + 240))
        if v >= 1: g = duo
        else:
            m = np.zeros((H, W), np.float32); m[:, :max(0, xe)] = 1
            m = cv2.GaussianBlur(m, (0, 0), 18)[..., None]
            g = (duo * m + g * (1 - m)).astype(np.float32)
            band = np.exp(-((np.arange(W) - xe) / 40.0) ** 2).astype(np.float32)[None, :, None]   # luz del barrido
            g = np.clip(g + band * 120, 0, 255).astype(np.uint8)
    cy = tb.caras[k][1]; dy = (yb + 470) - cy
    cb = dict(s=1.0, c=(540, cy), d=(0, dy), rot=0, mblur=0, radial=0)
    bot = aplicar(g, cb); out[:] = bot      # mientras entra el panel de arriba, debajo sigue su toma (nada de negro)
    cajas.append(caja_tr(tb.cara(k), cb))
    # arriba: s6r con duotono, entra deslizando
    tr = Toma.get("s6r"); k2 = tr.idx(t, 12.34); f2 = looks.duotono(looks.dia(tr.frame(k2)))
    cy2 = tr.caras[k2][1]; off = -953 * (1 - ease_out((t - 12.34) / 0.13))
    ca = dict(s=1.0, c=(540, cy2), d=(0, 470 - cy2 + off), rot=0, mblur=0, radial=0)
    top = aplicar(f2, ca)
    hb = int(max(0, min(953, 953 + off)))
    if hb > 0: out[:hb] = top[:hb]
    if off < -4: out[:hb] = cv2.blur(out[:hb], (1, 31))
    if hb > 200: cajas.append(caja_tr(tr.cara(k2), ca))
    return out, cajas


class Muro:
    COLS, ROWS, TW, TH, GAP = 8, 10, 170, 302, 12

    def __init__(self):
        meta = json.load(open("muro/muro.json")); self.n = len(meta)
        self.tejas = [np.load(f"muro/teja_{k:02d}.npy") for k in range(self.n)]
        self.nombres = [m["efecto"] for m in meta]
        from PIL import Image, ImageDraw, ImageFont
        fnt = ImageFont.truetype("capas/fonts/montserrat-var.ttf", 19)
        try: fnt.set_variation_by_name("Black")
        except Exception: fnt.set_variation_by_axes([900])
        self.etq = []
        for nm in self.nombres:     # etiqueta del efecto (RGBA del tamaño de la teja)
            im = Image.new("RGBA", (216, 384), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
            tw = d.textlength(nm, font=fnt); d.rounded_rectangle((10, 340, 10 + tw + 20, 372), 10, fill=(255, 255, 255, 235))
            d.text((20, 344), nm, font=fnt, fill=(21, 18, 15, 255)); self.etq.append(np.array(im))
        r = 22; m = np.zeros((384, 216), np.float32); cv2.rectangle(m, (r, 0), (216 - r, 384), 1, -1); cv2.rectangle(m, (0, r), (216, 384 - r), 1, -1)
        for x, y in [(r, r), (216 - r, r), (r, 384 - r), (216 - r, 384 - r)]: cv2.circle(m, (x, y), r, 1, -1, cv2.LINE_AA)
        self.mask = m
        self.px, self.py = self.TW + self.GAP, self.TH + self.GAP
        self.heroe = (3, 4); self.dest = (4, 5)           # teja inicial (s7h) y teja a la que entra (s8a)
        # la teja 0 (DUOTONO) es la inicial y la 1 (B/N) la de entrada al S8; el resto, del centro hacia fuera, sin repetir
        C = (self.COLS * self.px / 2 + 14, self.ROWS * self.py / 2 + 40)
        libres = sorted([(cc, rr) for rr in range(self.ROWS) for cc in range(self.COLS) if (cc, rr) not in (self.heroe, self.dest)],
                        key=lambda q: math.hypot(self.centro(*q)[0] - C[0], (self.centro(*q)[1] - C[1]) * 0.62))
        self.asign = {self.heroe: 0, self.dest: 1}
        for j, q in enumerate(libres): self.asign[q] = 2 + j % (self.n - 2)

    def centro(self, cc, rr): return (cc * self.px + self.TW / 2, rr * self.py + self.TH / 2)

    def cam(self, t):
        hz = 1080 / self.TW
        A = self.centro(*self.heroe); C = (self.COLS * self.px / 2 - 6 + 20, self.ROWS * self.py / 2 + 40); D = self.centro(*self.dest)
        if t < 14.95:
            u = ease_out((t - 13.40) / 0.85, 4)
            z = math.exp(math.log(hz) * (1 - u)); P = (A[0] + (C[0] - A[0]) * u, A[1] + (C[1] - A[1]) * u); rot = -5 * u
            z *= 1 + 0.03 * max(0, min(1, (t - 14.25) / 0.7))
            if t >= 14.22: z *= 1 + 0.05 * math.exp(-(t - 14.22) / 0.08)
        else:
            u = ease_in((t - 14.95) / 0.19, 3); z0 = 1.03
            z = math.exp(math.log(z0) + (math.log(hz) - math.log(z0)) * u); P = (C[0] + (D[0] - C[0]) * ease_io(min(1, u * 1.6)), C[1] + (D[1] - C[1]) * ease_io(min(1, u * 1.6))); rot = -5 * (1 - u)
        return z, P, rot

    def frame(self, t):
        z, P, rot = self.cam(t)
        out = np.empty((H, W, 3), np.uint8); out[:] = (246, 243, 236)
        r = math.radians(rot); co, si = math.cos(r) * z, math.sin(r) * z
        k = int((t - 13.40) * 15) % 30
        for (cc, rr), ti in self.asign.items():
            X, Y = self.centro(cc, rr); sx = co * (X - P[0]) - si * (Y - P[1]) + W / 2; sy = si * (X - P[0]) + co * (Y - P[1]) + H / 2
            rad = z * math.hypot(self.TW, self.TH) / 2
            if sx + rad < 0 or sx - rad > W or sy + rad < 0 or sy - rad > H: continue
            hi = z * self.TW > 300
            if (cc, rr) == self.heroe and hi:
                tm = Toma.get("s7h"); src = looks.duotono(looks.noche(tm.frame(tm.idx(t, 13.40)))); lab = None
            elif (cc, rr) == self.dest and hi:
                tm = Toma.get("s8a"); src = grade(tm.frame(tm.idx(t, 15.14)), "bn", t); lab = None
            else:
                src = self.tejas[ti][k]; lab = self.etq[ti]
                if (cc, rr) == self.heroe: src = cv2.resize(looks.duotono(looks.noche(Toma.get("s7h").frame(Toma.get("s7h").idx(t, 13.40)))), (216, 384), interpolation=cv2.INTER_AREA)
                if (cc, rr) == self.dest: src = cv2.resize(grade(Toma.get("s8a").frame(Toma.get("s8a").idx(t, 15.14)), "bn", t), (216, 384), interpolation=cv2.INTER_AREA)
            sh, sw = src.shape[:2]; f = self.TW / sw
            # teja (sw x sh) -> pantalla
            a, b = co * f, si * f
            M = np.array([[a, -b, sx - a * sw / 2 + b * sh / 2], [b, a, sy - b * sw / 2 - a * sh / 2]], np.float32)
            x0, y0 = int(max(0, sx - rad)), int(max(0, sy - rad)); x1, y1 = int(min(W, sx + rad + 1)), int(min(H, sy + rad + 1))
            if x1 <= x0 or y1 <= y0: continue
            Mr = M.copy(); Mr[0, 2] -= x0; Mr[1, 2] -= y0
            img = cv2.warpAffine(src, Mr, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
            msk = self.mask if (sw, sh) == (216, 384) else cv2.resize(self.mask, (sw, sh))
            al = cv2.warpAffine(msk, Mr, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)[..., None]
            if lab is not None and z < 2.2:
                la = cv2.warpAffine(lab, Mr, (x1 - x0, y1 - y0), flags=cv2.INTER_LINEAR, borderMode=cv2.BORDER_CONSTANT)
                img = over(img, la)
            roi = out[y0:y1, x0:x1]
            out[y0:y1, x0:x1] = (roi * (1 - al) + img * al).astype(np.uint8)
        return out


MURO = None


def app_frame(name, t, cache={}):
    a, b = APP[name]; k = int(round((t - a) * FPS)); p = f"{APP_DIR}/{name}.mp4"
    if os.path.exists(p):
        if name not in cache:
            if MODO_VIDEO:
                raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
                cache.clear(); cache[name] = np.frombuffer(raw, np.uint8).reshape(-1, H, W, 3)
            else:
                raw = subprocess.run(["ffmpeg", "-v", "error", "-i", p, "-vf", f"select=eq(n\\,{k})", "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], capture_output=True).stdout
                return np.frombuffer(raw, np.uint8).reshape(H, W, 3).copy()
        fr = cache[name]; return fr[min(k, len(fr) - 1)].copy()
    img = np.empty((H, W, 3), np.uint8); img[:] = (246, 243, 236)
    cv2.rectangle(img, (90, 640), (990, 1280), (217, 119, 87), 6)
    cv2.putText(img, name + " - app de Claude", (150, 920), cv2.FONT_HERSHEY_DUPLEX, 2.0, (21, 18, 15), 3, cv2.LINE_AA)
    cv2.putText(img, "(escena del Agente A)", (200, 1030), cv2.FONT_HERSHEY_DUPLEX, 1.6, (120, 110, 100), 2, cv2.LINE_AA)
    return img


def escena(t):
    for n, (a, b) in APP.items():
        if a <= t < b: return ("app", n, a, b, None)
    for pid, a, b, lk in PLANOS:
        if a <= t < b: return ("plano", pid, a, b, lk)
    return ("app", "S9", *APP["S9"], None)


def glass(world, front):
    """Vidrio esmerilado: bajo las zonas translúcidas de la capa FRENTE se ve el fondo desenfocado."""
    a = front[..., 3].astype(np.float32) / 255
    m = np.clip((a - 0.06) / 0.12, 0, 1) * np.clip((0.97 - a) / 0.04, 0, 1)
    if m.max() < 0.01: return world
    small = cv2.resize(world, (W // 4, H // 4), interpolation=cv2.INTER_AREA)
    bl = cv2.resize(cv2.GaussianBlur(small, (0, 0), 7), (W, H), interpolation=cv2.INTER_LINEAR)
    m = cv2.GaussianBlur(m, (0, 0), 2)[..., None]
    return (world * (1 - m) + bl * m).astype(np.uint8)


def componer(f, detras, frente):
    """-> (rgb, cajas de cara en pantalla, tipo)"""
    global MURO
    t = f / FPS
    tipo, pid, a, b, lk = escena(t)
    cajas = []
    if tipo == "app":
        world = app_frame(pid, t)
    elif pid == "split":
        world, cajas = split(t)
    elif pid == "muro":
        if MURO is None: MURO = Muro()
        world = MURO.frame(t)
    else:
        tm = Toma.get(pid); k = tm.idx(t, a)
        raw = tm.frame(k); g = grade(raw, lk, t)
        if pid == "s5a" and t < a + 0.34:   # el cuadro de S4 viene sin gradación: se entra en la gradación sin salto
            w = ease_io((t - a) / 0.34); g = (raw.astype(np.float32) * (1 - w) + g.astype(np.float32) * w).astype(np.uint8)
        if detras is not None and detras[..., 3].max() > 8:
            m = tm.matte(k, raw)[..., None]
            back = over(g, detras)
            g = (back * (1 - m) + g * m).astype(np.uint8)
        cam = camara(pid, t, a, b, tm.caras[k])
        world = aplicar(g, cam)
        cajas = [caja_tr(tm.cara(k), cam)]
    if frente is not None:
        world = over(glass(world, frente), frente)
    return world, cajas, (tipo, pid)


def pisa_cara(frente, cajas):
    peor = 0.0
    if frente is None: return 0.0
    for cx, cy, w, h in cajas:
        x0, x1, y0, y1 = int(max(0, cx - w / 2)), int(min(W, cx + w / 2)), int(max(0, cy - h / 2)), int(min(H, cy + h / 2))
        if x1 <= x0 or y1 <= y0: continue
        peor = max(peor, float((frente[y0:y1, x0:x1, 3] > 64).mean()))
    return peor


def control(img, cajas):
    c = img.copy()
    for cx, cy, w, h in cajas:
        cv2.rectangle(c, (int(cx - w / 2), int(cy - h / 2)), (int(cx + w / 2), int(cy + h / 2)), (255, 40, 40), 5)
    for y in (270, 1440): cv2.line(c, (0, y), (W, y), (40, 220, 255), 3)
    cv2.line(c, (940, 1440), (940, H), (40, 220, 255), 3)
    return c


def leer_png(p):
    if not os.path.exists(p): return None
    im = cv2.imread(p, cv2.IMREAD_UNCHANGED)
    return cv2.cvtColor(im, cv2.COLOR_BGRA2RGBA)


MODO_VIDEO = False


def main():
    global MODO_VIDEO
    ap = argparse.ArgumentParser()
    ap.add_argument("--fotos"); ap.add_argument("--video"); ap.add_argument("--dest", default="../salida/storyboard_v3")
    ap.add_argument("--nombres", help="nombres por foto, separados por coma")
    ap.add_argument("--frames", help="a-b (video parcial)")
    a = ap.parse_args()
    if a.fotos:
        ts = [round(float(x) * FPS) / FPS for x in a.fotos.split(",")]; noms = a.nombres.split(",") if a.nombres else [None] * len(ts)
        subprocess.run(["node", "fotos_capas.js", "frente.html", "fotos/capas", ",".join(f"{t:.3f}" for t in ts)], check=True)
        subprocess.run(["node", "fotos_capas.js", "detras.html", "fotos/capas", ",".join(f"{t:.3f}" for t in ts)], check=True)
        os.makedirs(a.dest, exist_ok=True)
        for t, nm in zip(ts, noms):
            f = int(round(t * FPS)); t = f / FPS
            fr = leer_png(f"fotos/capas/frente_{t:.3f}.png"); de = leer_png(f"fotos/capas/detras_{t:.3f}.png")
            img, cajas, (tipo, pid) = componer(f, de, fr)
            nm = nm or f"{pid}_{t:.2f}"
            cv2.imwrite(f"{a.dest}/{nm}.png", cv2.cvtColor(img, cv2.COLOR_RGB2BGR))
            cv2.imwrite(f"{a.dest}/{nm}_control.png", cv2.cvtColor(control(img, cajas), cv2.COLOR_RGB2BGR))
            p = pisa_cara(fr, cajas)
            print(f"{nm}: t={t:.2f} {tipo}/{pid}  cara pisada {p * 100:.1f} %{'  <-- REVISAR' if p > 0.001 else ''}")
        return
    MODO_VIDEO = True
    fa, fb = (map(int, a.frames.split("-")) if a.frames else (0, N))
    rd = lambda p: subprocess.Popen(["ffmpeg", "-v", "error", "-i", p, "-vf", f"trim=start_frame={fa}:end_frame={fb},setpts=PTS-STARTPTS", "-f", "rawvideo", "-pix_fmt", "rgba", "-"], stdout=subprocess.PIPE)
    pf, pd = rd("capas/frente.mov"), rd("capas/detras.mov")
    enc = subprocess.Popen(["ffmpeg", "-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", f"{W}x{H}", "-r", str(FPS), "-i", "-",
                            "-vf", "scale=out_color_matrix=bt709:out_range=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv",
                            "-c:v", "libx264", "-profile:v", "high", "-level:v", "4.0", "-preset", "medium", "-crf", "15", "-pix_fmt", "yuv420p",
                            "-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709", "-color_range", "tv", "-movflags", "+faststart", a.video], stdin=subprocess.PIPE)
    sz = W * H * 4; malos = []
    for f in range(fa, fb):
        fr = np.frombuffer(pf.stdout.read(sz), np.uint8).reshape(H, W, 4); de = np.frombuffer(pd.stdout.read(sz), np.uint8).reshape(H, W, 4)
        img, cajas, (tipo, pid) = componer(f, de, fr)
        p = pisa_cara(fr, cajas)
        if p > 0.001: malos.append((f, pid, round(p * 100, 2)))
        enc.stdin.write(img.tobytes())
        if f % 30 == 0: print(f"  {f}/{fb}  {pid}", flush=True)
    enc.stdin.close(); enc.wait()
    json.dump({"cara_pisada": malos}, open(a.video + ".control.json", "w"))
    print("fotogramas con la cara pisada:", len(malos), malos[:20])


if __name__ == "__main__":
    main()
