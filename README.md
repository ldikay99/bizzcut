# Reel Studio

Video editor for talking-head reels and long-form videos: automatic analysis and cuts, person matting,
motion graphics, captions, colour, sound design, music arrangement and loud, clean audio mastering -
with a web editor (timeline, preview, undo/redo) that both people and the terminal can drive.

```
studio/   engine (Python): analyze, cut, track, render, master, music, sfx       python -m studio
server/   API + jobs + media + `reel` CLI (Node, TypeScript)
web/      editor (React, Vite, TypeScript)
docs/     CONTRACT.md - project format, engine CLI, API
```

## Setup
1. `python setup_env.py` - creates `.venv`, installs the right ONNX runtime for this machine's GPU, downloads models,
   measures the machine. Needs Python 3.10+ and ffmpeg.
2. `.venv/Scripts/python tools/fetch_music.py` - music library.
3. `python -m studio doctor` - check everything.
4. Server + editor: see `server/README.md` and `web/README.md`.

## Engine quick reference
```
python -m studio analyze <video>
python -m studio cut <video> <edl.json> <cut.mp4>
python -m studio render <cut.mp4> <plan.json> <out.mp4> [--still t1,t2] [--draft]
python -m studio master <video> <out.mp4> --target loud
python -m studio music rank library/music/mixkit
```
