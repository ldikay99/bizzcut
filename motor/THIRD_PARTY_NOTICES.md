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
| SAM 2.1 Hiera-Tiny (Segment Anything in Images and Videos), (c) Meta Platforms, Inc.; ONNX export at 512 px split into four graphs by Extreme-Media (weights unchanged) | `vendor/models/sam21_tiny_512/`, downloaded on first object track (models.json group `objects`), not committed; its `LICENSE` and `NOTICE` are downloaded next to it | Apache License 2.0 (https://github.com/facebookresearch/sam2, checkpoint `sam2.1_hiera_tiny.pt`) |
| Depth Anything V2 Small, ONNX conversion (onnx-community/depth-anything-v2-small) | `vendor/models/depth_v2_small/`, downloaded on first depth use (models.json group `depth`), not committed | Apache License 2.0 (only the Small model; Base / Large / Giant are CC-BY-NC-4.0 and are not used) |
| Robust Video Matting (mobilenetv3) | downloaded by `setup_env.py`, not committed | GPL-3.0 - internal use only; replace before distributing the software |
| Music (Mixkit) | downloaded by `tools/fetch_music.py`, not committed | Mixkit Stock Music Free License - see `library/music/mixkit/LICENSE.md` |
| Python packages (numpy, opencv-python, pillow, mediapipe, faster-whisper, onnxruntime) | installed by `setup_env.py` | BSD / Apache-2.0 / MIT (see each package) |
| FriBiDi (Windows only: `fribidi-0.dll`, the conda-forge build, loaded at run time by Pillow's text shaping) | downloaded by `setup_env.py` into the venv, not committed | LGPL-2.1-or-later (dynamically loaded, unmodified) |
| Optional transcription packages: openvino-genai (x86-64), mlx-whisper (Apple silicon) | installed by `setup_env.py` | Apache-2.0 / MIT |
| Whisper speech models (faster-whisper CTranslate2 conversions; OpenVINO `OpenVINO/whisper-*-int8-ov`; `mlx-community/whisper-*-mlx`) | downloaded on first use to the Hugging Face cache, not committed | MIT (OpenAI Whisper) / Apache-2.0 (conversions) |
| Liquid-glass rendering approach in `vendor/fx.py` (`glass()`), adapted from liquid-glass-js and React Bits GlassSurface | bundled (adapted code) | MIT |
| Server: fastify, @fastify/websocket (ws), @modelcontextprotocol/sdk, zod, chokidar | `server/` (installed by pnpm) | MIT - see `server/README.md` |
| Server: terser (minifies the scenes build_scene assembles) | `server/` (installed by pnpm) | BSD-2-Clause; its dependencies MIT / BSD-3-Clause |
| GSAP 3.14 (GreenSock animation platform), `scenes/kit/gsap.min.js` | bundled, inlined into every built scene with its own licence header | GSAP Standard "No Charge" License (free for commercial use, https://gsap.com/standard-license); the notice in the file is kept |
| Scene renderer CLI: puppeteer-core and its dependencies | `tools/scene-render/` (installed by npm on the client machine, not shipped in the image) | Apache-2.0 (puppeteer-core, chromium-bidi, @puppeteer/browsers), MIT, ISC, BSD-3-Clause (devtools-protocol) |
| Web editor: react, react-dom, scheduler, zustand | `web/` bundle | MIT |
| Web editor: lucide-react icons | `web/` bundle | ISC |
| Retake, false-start and alternate-hook detection (`server/src/services/retakes.ts`) and the one-format check of style references (`server/src/services/styles.ts`), adapted | bundled (adapted code) | MIT, Copyright (c) 2026 NextWork - text below |
| Listening and sound-synthesis code: measurement, event detection, beat grid and sync matching (`studio/sound/hear.py`, `hear_timeline.py`, `hear_critique.py`), the synthesis toolkit and designs (`studio/sound/forge.py`, `designs.py`) and placement rules (`studio/sound/kit.py`), adapted | bundled (adapted code) | MIT - notice below |
| Interface sound set (864 one-shot sounds, unmodified) | `studio/sound/cc0ui/` | CC0 1.0 Universal public-domain dedication: no notice required; licence record and sha256 of every file in `studio/sound/cc0ui/LICENCES.json` |

## MIT License (adapted retake detection and style checks)

Copyright (c) 2026 NextWork

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.

## MIT notice (adapted listening and sound-synthesis code)

Copyright (c) 2026 Leon Lin

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
