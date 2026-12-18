#!/usr/bin/env python3
"""Música de la réplica: arreglo propio con los stems de Synthwave Flashback 3, Kit 03 (A#, 105 BPM; librería con licencia
del usuario, no va al repo). Entra por capas con la historia: acordes y arpegio desde el inicio, bombo y bajo en el compás 2,
percusión en el 3 y la melodía cuando se dice «music» (12,48 s). Sale salida/musica.wav (48 kHz, estéreo)."""
import numpy as np, soundfile as sf
from scipy.signal import resample_poly

K = '/media/dikay/Archivos/Samples & Pressets/Synthwave_Flashback_3/Kits/Kit 03 A# 105 BPM/'
SR, DUR, COMPAS = 48000, 15.6, 4 * 60 / 105
CAPAS = [  # archivo, entra (s), dB, fundido de entrada (s)
    ('Wet/Kit 03 Chord 105 A# Wet.wav', 0.0, -9, .25),
    ('Wet/Kit 03 Arp Filter Up 105 A# Wet.wav', 0.0, -14, .4),
    ('Drums/Kit 03 Kick Compressed 105 A#.wav', COMPAS, -8, 0),
    ('Wet/Kit 03 Bass 105 A# Wet.wav', COMPAS, -10, 0),
    ('Drums/Kit 03 Percussion a 105 A#.wav', 2 * COMPAS, -15, 0),
    ('Wet/Kit 03 Lead 105 A# Wet.wav', 12.48, -13, .05),
]
n = int(DUR * SR); mezcla = np.zeros((n, 2), np.float32)
for f, t0, db, fi in CAPAS:
    x, sr = sf.read(K + f, dtype='float32', always_2d=True)
    if x.shape[1] == 1: x = np.repeat(x, 2, 1)
    if sr != SR: x = resample_poly(x, SR, sr, axis=0).astype(np.float32)
    i0 = int(t0 * SR); x = x[i0:i0 + n - i0] * 10 ** (db / 20)   # la capa suena en su lugar del compás, como en la canción
    if fi: x[:int(fi * SR)] *= np.linspace(0, 1, int(fi * SR))[:, None]
    mezcla[i0:i0 + len(x)] += x
fo = int(.6 * SR); mezcla[-fo:] *= np.linspace(1, 0, fo)[:, None] ** 2
mezcla *= 0.89 / max(1e-6, np.abs(mezcla).max())
sf.write('salida/musica.wav', mezcla, SR)
print('salida/musica.wav', round(20 * np.log10(np.sqrt((mezcla ** 2).mean())), 1), 'dB RMS')
