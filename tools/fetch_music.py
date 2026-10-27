"""Download the music library (not committed: the licence forbids redistributing the files on their own).
    python tools/fetch_music.py
"""
import urllib.request
from pathlib import Path

MIXKIT = {452: 'playboi', 318: 'thunder', 301: 'never-going-broke', 349: 'basketball-training', 369: 'need-for-speed',
          876: 'like-a-loop-machine', 400: 'cbpd'}
folder = Path(__file__).resolve().parent.parent / 'library' / 'music' / 'mixkit'; folder.mkdir(parents=True, exist_ok=True)
for i, name in MIXKIT.items():
    f = folder / f'{i}-{name}.mp3'
    if f.exists(): continue
    try:
        req = urllib.request.Request(f'https://assets.mixkit.co/music/{i}/{i}.mp3', headers={'User-Agent': 'Mozilla/5.0'})
        f.write_bytes(urllib.request.urlopen(req, timeout=60).read()); print('got', f.name)
    except Exception as ex:
        print('failed', f.name, ex)
