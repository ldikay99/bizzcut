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

## Setup on a new machine (one command, the only wait)
Requirements: Git, Python 3.10+, ffmpeg on PATH, Node.js 20+ with pnpm (for the editor).
```
git clone https://github.com/Bizzgrowth/reel-studio.git
cd reel-studio
python setup_env.py
```
`setup_env.py` does everything: Python environment, the ONNX Runtime build for this machine's GPU (DirectML on
Windows, CUDA on Linux with NVIDIA, CoreML on macOS), every model in `models.json` (resumable downloads, sha256
verified), the music library, server and editor dependencies + editor build, measures the machine
(workers / encoder / GPU speed) and runs `doctor`. Re-running it is safe and quick.
Options: `--all-models`, `--no-node`, `--no-music`, `--skip-hw`.

Check anytime: `.venv/Scripts/python -m studio doctor` (macOS/Linux: `.venv/bin/python`).

## Run
```
cd server && pnpm start          # API + editor on http://127.0.0.1:5178   (pnpm dev for live reload)
cd web && pnpm dev                # editor dev server on :5173 (proxies to the API)
reel open <video>                 # from anywhere: open/create a project, prints the editor link
```
AI clients: MCP over stdio (`reel mcp`) or HTTP (`http://127.0.0.1:5178/mcp`), or REST with
`/api/openapi.json`. See `docs/CONTRACT.md`.

## Run in Docker (a service instead of terminals)
```
scripts\up.ps1                    # Windows: build + start on http://127.0.0.1:5178 (settings in .env)
scripts/up.sh                     # Linux / VPS (--gpu for NVIDIA, --traefik behind Traefik)
```
Existing projects keep working (`REEL_PATH_MAP` translates their Windows paths). See `docs/DOCKER.md`.

## Engine quick reference
```
python -m studio analyze <video>
python -m studio cut <video> <edl.json> <cut.mp4>
python -m studio render <cut.mp4> <plan.json> <out.mp4> [--still t1,t2] [--draft]
python -m studio export <cut.mp4> <plan.json> <out> --preset reels-1080|youtube-1080|master-prores|audio-mp3...
python -m studio master <video> <out.mp4> --target loud
python -m studio voice <in> <out>                    # voice clean-up only
python -m studio music rank library/music/mixkit
python -m studio catalog                              # every effect, filter and template with its params
```

Visión del producto (manda sobre el diseño): [docs/VISION.md](docs/VISION.md). Retomar el proyecto en otra PC: [docs/HANDOFF.md](docs/HANDOFF.md). Estado y pendientes: [docs/ROADMAP.md](docs/ROADMAP.md).
