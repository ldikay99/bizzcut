# Third-party notices

Reel Studio bundles or downloads the components below. Their licences require these notices to be kept with
copies of the software; they are not shown in the product.

| Component | Where | Licence |
|---|---|---|
| Base effects library (`vendor/fx.py`), modified | bundled | MIT - full text in `vendor/LICENSE` |
| Fonts: Anton, Archivo Black, Instrument Serif, Inter, Montserrat, Playfair Display, Space Mono | `vendor/fonts/` | SIL Open Font License 1.1 - texts in `vendor/fonts/OFL-*.txt` |
| Font: Permanent Marker | `vendor/fonts/` | Apache License 2.0 - `vendor/fonts/LICENSE-PermanentMarker.txt` |
| YuNet face detector | `vendor/models/yunet.onnx` | MIT (OpenCV Zoo) |
| Selfie segmenter | `vendor/models/selfie_segmenter.tflite` | Apache License 2.0 |
| DeepFilterNet3 speech enhancement model, (c) 2021 Hendrik Schröter | downloaded by `setup_env.py` / on first use, not committed | MIT or Apache-2.0 |
| ormbg person segmentation (ONNX) | downloaded by `setup_env.py`, not committed | Apache-2.0 |
| Robust Video Matting (mobilenetv3) | downloaded by `setup_env.py`, not committed | GPL-3.0 - internal use only; replace before distributing the software |
| Music (Mixkit) | downloaded by `tools/fetch_music.py`, not committed | Mixkit Stock Music Free License - see `library/music/mixkit/LICENSE.md` |
| Python packages (numpy, opencv-python, pillow, mediapipe, faster-whisper, onnxruntime) | installed by `setup_env.py` | BSD / Apache-2.0 / MIT (see each package) |
| Liquid-glass rendering approach in `vendor/fx.py` (`glass()`), adapted from liquid-glass-js and React Bits GlassSurface | bundled (adapted code) | MIT |
| Server: fastify, @fastify/websocket (ws), @modelcontextprotocol/sdk, zod, chokidar | `server/` (installed by pnpm) | MIT - see `server/README.md` |
| Web editor: react, react-dom, scheduler, zustand | `web/` bundle | MIT |
| Web editor: lucide-react icons | `web/` bundle | ISC |
