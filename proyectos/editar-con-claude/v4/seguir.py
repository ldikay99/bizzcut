#!/usr/bin/env python3
"""Matte de persona + caja de cara por fotograma de cada toma (motor de reel-studio, RVM). Guarda tomas/<id>.caras.json
con [cx, cy, w, h] en px de 1080x1920 (suavizado)."""
import json, os, sys
sys.path.insert(0, "/home/dikay/Documentos/bizzcut/motor")
os.chdir(os.path.dirname(os.path.abspath(__file__)))
from studio.track import track
def main():
  ids = sys.argv[1:] or [f[:-4] for f in sorted(os.listdir("tomas")) if f.endswith(".mp4")]
  for i in ids:
      r = track(f"tomas/{i}.mp4", log=lambda *a: print(*a))
      fc = r["face"]
      out = [[round(float(x) * 1080, 1), round(float(y) * 1920, 1), round(float(w) * 1080, 1), round(float(w) * 1080 * 1.3, 1)] for x, y, w in fc]
      json.dump({"caras": out, "tiene": [bool(b) for b in r["has_face"]]}, open(f"tomas/{i}.caras.json", "w"))
      print(i, len(out), "cara media", [round(sum(c[k] for c in out) / len(out)) for k in range(4)])

if __name__ == "__main__":
  main()
