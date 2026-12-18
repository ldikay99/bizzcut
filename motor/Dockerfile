# syntax=docker/dockerfile:1.7
#
# Reel Studio: the API + MCP server (Node), the web editor (served by the same server) and the Python engine
# (run per job) in one image. Models, music, media and state are volumes (docker-compose.yml, docs/DOCKER.md).
#
#   docker build -t reel-studio .                         CPU image (works everywhere)
#   docker build -t reel-studio:cuda --build-arg VARIANT=cuda .   NVIDIA (CUDA ONNX Runtime + cuBLAS/cuDNN for whisper)
#   docker build --target test .                          path-map tests on Linux (server + engine)

ARG NODE_VERSION=24.19.0
ARG PYTHON_VERSION=3.13
ARG DEBIAN=trixie
ARG PNPM_VERSION=11.18.0

# ---------- node toolchain ----------
FROM node:${NODE_VERSION}-${DEBIAN}-slim AS node
ARG PNPM_VERSION
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN npm install -g --no-fund --no-audit pnpm@${PNPM_VERSION}

# ---------- web editor build (only re-run when web/ changes) ----------
FROM node AS web-build
WORKDIR /src/web
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY web/ ./
RUN pnpm build && find dist -name '*.map' -delete

# ---------- server build ----------
FROM node AS server-build
WORKDIR /src/server
COPY server/package.json server/pnpm-lock.yaml server/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --store-dir /pnpm/store
COPY server/tsconfig.json server/tsconfig.build.json ./
COPY server/src ./src
RUN pnpm build

# ---------- server production dependencies (pure JS: no native modules) ----------
FROM node AS server-deps
WORKDIR /src/server
COPY server/package.json server/pnpm-lock.yaml server/pnpm-workspace.yaml ./
RUN --mount=type=cache,id=pnpm-store,target=/pnpm/store pnpm install --frozen-lockfile --prod --store-dir /pnpm/store \
    --config.node-linker=hoisted

# ---------- python engine environment ----------
FROM python:${PYTHON_VERSION}-slim-${DEBIAN} AS py-build
ARG VARIANT=cpu
ARG WITH_OPENVINO=1
ENV PIP_DISABLE_PIP_VERSION_CHECK=1
COPY requirements.txt /tmp/requirements.txt
COPY docker/constraints.txt /tmp/constraints.txt
RUN --mount=type=cache,id=pip,target=/root/.cache/pip set -eux; \
    python -m venv /opt/venv; P=/opt/venv/bin/pip; C="-c /tmp/constraints.txt"; \
    $P install $C -r /tmp/requirements.txt; \
    # yt-dlp (public domain, Unlicense): the chat imports a video the user links on a video platform, only when asked
    $P install $C yt-dlp; \
    # one ONNX Runtime build only (they share the module folder): CPU, or CUDA for VARIANT=cuda. With cuda the
    # CUDA 12 / cuDNN 9 libraries come as pip wheels chosen by onnxruntime-gpu's own extras; faster-whisper's
    # CTranslate2 uses the same cuBLAS / cuDNN (LD_LIBRARY_PATH is set by the entrypoint)
    if [ "$VARIANT" = cuda ]; then ORT=onnxruntime-gpu; SPEC='onnxruntime-gpu[cuda,cudnn]'; else ORT=onnxruntime; SPEC=onnxruntime; fi; \
    $P uninstall -y onnxruntime onnxruntime-gpu onnxruntime-directml || true; \
    $P install $C "$SPEC"; \
    $P install $C --force-reinstall --no-deps "$ORT"; \
    # the same cv2 (with contrib) without the X11 / Qt dependencies of the desktop wheels
    $P uninstall -y opencv-python opencv-contrib-python || true; \
    $P install $C --force-reinstall --no-deps opencv-contrib-python-headless; \
    # optional transcription backend (Intel GPU / NPU / CPU through OpenVINO); hw.py measures whether it wins
    if [ "$WITH_OPENVINO" = 1 ]; then $P install $C openvino-genai; fi; \
    /opt/venv/bin/python -c "import cv2, numpy, onnxruntime, faster_whisper, mediapipe, PIL; print('cv2', cv2.__version__, hasattr(cv2, 'ximgproc'), 'ort', onnxruntime.__version__, onnxruntime.get_available_providers())"

# ---------- runtime (re-exported by the last stage) ----------
FROM python:${PYTHON_VERSION}-slim-${DEBIAN} AS app
ARG VARIANT=cpu
# headless Chromium for the scene lint (lint_scene, and the check at the end of build_scene): CPU raster, no GPU;
# --build-arg WITH_CHROMIUM=0 leaves it out (the lint then answers "no browser on this server")
ARG WITH_CHROMIUM=1
ARG UID=1000
ARG GID=1000
LABEL org.opencontainers.image.title="Reel Studio" \
      org.opencontainers.image.description="Video editor for talking-head reels: API, MCP, web editor and engine" \
      org.opencontainers.image.source="https://github.com/Bizzgrowth/reel-studio"
# ffmpeg (encoders measured at start: libx264 everywhere, h264_nvenc with an NVIDIA GPU, VAAPI / QSV on Intel),
# tini as PID 1 (the engine spawns process pools: signals and zombies are handled)
RUN set -eux; apt-get update; \
    # libfribidi0: Pillow's bundled libraqm shapes Arabic, Hebrew, Indic and Thai text with it (right-to-left needs it);
    # libegl1 / libgles2: the body and hand landmarkers (studio/body.py) link them even on CPU (no GL context is made)
    apt-get install -y --no-install-recommends ffmpeg tini ca-certificates libfribidi0 libegl1 libgles2; \
    if [ "$WITH_CHROMIUM" = 1 ]; then apt-get install -y --no-install-recommends chromium; chromium --version; fi; \
    # Mesa's software OpenGL (LLVM + Gallium, ~195 MB) comes in through ffplay's SDL / GLX: neither ffmpeg nor the
    # engine loads it (only libGLX_mesa links it); NVENC, VAAPI and QSV do not need it either, nor Chromium with
    # --disable-gpu (the scene lint, measured in a trixie container with it removed)
    dpkg -r --force-depends libllvm19 mesa-libgallium libz3-4; \
    ffmpeg -hide_banner -v error -f lavfi -i testsrc2=s=64x64:d=0.2 -c:v libx264 -f null -; \
    rm -rf /var/lib/apt/lists/*; \
    groupadd -g ${GID} reel; useradd -u ${UID} -g ${GID} -m -d /home/reel -s /usr/sbin/nologin reel
COPY --from=node /usr/local/bin/node /usr/local/bin/node
COPY --from=py-build /opt/venv /opt/venv

WORKDIR /app
# engine sources (the server runs `python -m studio ...` from here)
COPY --chown=reel:reel models.json requirements.txt setup_env.py ./
COPY --chown=reel:reel studio ./studio
COPY --chown=reel:reel vendor ./vendor
COPY --chown=reel:reel tools ./tools
COPY --chown=reel:reel library ./library
# scene kit and templates: read by the server to assemble build_scene output (never served as files); ~190 KB
COPY --chown=reel:reel scenes ./scenes
# server and editor
COPY --chown=reel:reel server/package.json ./server/package.json
COPY --chown=reel:reel server/bin ./server/bin
COPY --from=server-deps --chown=reel:reel /src/server/node_modules ./server/node_modules
COPY --from=server-build --chown=reel:reel /src/server/dist ./server/dist
COPY --from=web-build --chown=reel:reel /src/web/dist ./web/dist
COPY --chown=reel:reel docker/entrypoint.sh /usr/local/bin/reel-entrypoint
RUN set -eux; sed -i 's/\r$//' /usr/local/bin/reel-entrypoint; chmod 0755 /usr/local/bin/reel-entrypoint; \
    mkdir -p /media /home/reel/.reel-studio /home/reel/.cache /app/library/music; \
    chown reel:reel /media /home/reel/.reel-studio /home/reel/.cache /app/library/music /app/vendor/models; \
    ln -s /app/server/bin/reel.js /usr/local/bin/reel; chmod 0755 /app/server/bin/reel.js; \
    /opt/venv/bin/python -m compileall -q /app/studio /app/vendor/fx.py /app/vendor/textlayout.py /app/vendor/fontfetch.py >/dev/null || true
# fonts for every script: the fallback fonts (Noto, OFL, with their licences; ~33 MB) fetched once into the image, and
# shaping checked; other catalogue fonts download on first use into the state volume (REEL_STATE_DIR/fonts)
RUN set -eux; /opt/venv/bin/python -m studio.fonts setup --dest /app/vendor/fonts/cache; \
    /opt/venv/bin/python -c "from PIL import features; assert features.check('raqm'), 'Pillow cannot shape text (libraqm / fribidi)'"; \
    chown -R reel:reel /app/vendor/fonts/cache

ENV PATH=/opt/venv/bin:$PATH \
    REEL_VARIANT=${VARIANT} \
    REEL_ROOT=/app \
    REEL_PYTHON=/opt/venv/bin/python \
    REEL_WEB_DIST=/app/web/dist \
    REEL_STATE_DIR=/home/reel/.reel-studio \
    REEL_CHROME=/usr/bin/chromium \
    MEDIA_ROOTS=/media \
    HOST=0.0.0.0 \
    PORT=5178 \
    HF_HOME=/home/reel/.cache/huggingface \
    PYTHONUNBUFFERED=1 PYTHONUTF8=1 PYTHONDONTWRITEBYTECODE=1 \
    NODE_ENV=production
# NVIDIA: the container toolkit mounts the driver (compute for ONNX / whisper, video for NVENC)
ENV NVIDIA_DRIVER_CAPABILITIES=compute,video,utility

USER reel
EXPOSE 5178
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
    CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||5178)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
ENTRYPOINT ["/usr/bin/tini", "--", "/usr/local/bin/reel-entrypoint"]
CMD ["node", "/app/server/dist/main.js"]

# ---------- tests on Linux (docker build --target test .) ----------
FROM app AS test
USER root
COPY --from=server-build /src/server/node_modules /tmp/server/node_modules
COPY server/package.json server/vitest.config.ts server/tsconfig.json /tmp/server/
COPY server/src /tmp/server/src
COPY server/test /tmp/server/test
COPY tests /app/tests
RUN cd /app && python -m unittest tests.test_pathmap \
    && cd /tmp/server && node node_modules/vitest/vitest.mjs run test/pathmap.test.ts test/proxy.test.ts

# ---------- the image: the last stage is what `docker build .` produces ----------
FROM app AS runtime
