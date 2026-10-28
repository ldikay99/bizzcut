// WebGL2 primitives for the compositor. Conventions:
//   * geometry is given in ENGINE pixels (W x H, y down); targets are drawn "top row first" (engine y = 0 is texel
//     row 0), so uploaded images, render targets and the engine all share v = y / H. Only the final blit to the
//     canvas flips.
//   * colours are premultiplied; blending is ONE, ONE_MINUS_SRC_ALPHA (the engine's straight-alpha "over" maths).

export type Mat3 = [number, number, number, number, number, number]; // a b c / d e f : x' = a x + b y + c, y' = d x + e y + f

export const I3: Mat3 = [1, 0, 0, 0, 1, 0];
export function mul(A: Mat3, B: Mat3): Mat3 {
  // A after B
  return [
    A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2],
    A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5],
  ];
}
export function inv(M: Mat3): Mat3 {
  const [a, b, c, d, e, f] = M;
  const det = a * e - b * d || 1e-12;
  return [e / det, -b / det, (b * f - c * e) / det, -d / det, a / det, (c * d - a * f) / det];
}
export function apply(M: Mat3, x: number, y: number): [number, number] {
  return [M[0] * x + M[1] * y + M[2], M[3] * x + M[4] * y + M[5]];
}
/** column-major mat3 for GLSL */
function glm(M: Mat3): Float32Array {
  return new Float32Array([M[0], M[3], 0, M[1], M[4], 0, M[2], M[5], 1]);
}

export interface Target {
  tex: WebGLTexture;
  fbo: WebGLFramebuffer;
  w: number;
  h: number;
  fmt: 'rgba8' | 'r8';
}

const VS = `#version 300 es
in vec2 a_pos;
uniform mat3 u_M;
uniform mat3 u_UV;
uniform vec2 u_eng;
uniform float u_flip;
out vec2 v_uv;
out vec2 v_px;
out vec2 v_q;
void main() {
  vec3 p = u_M * vec3(a_pos, 1.0);
  v_px = p.xy;
  v_uv = (u_UV * vec3(a_pos, 1.0)).xy;
  v_q = a_pos;
  vec2 n = p.xy / u_eng * 2.0 - 1.0;
  gl_Position = vec4(n.x, n.y * u_flip, 0.0, 1.0);
}`;

const COMMON = `#version 300 es
precision highp float;
in vec2 v_uv;
in vec2 v_px;
in vec2 v_q;
out vec4 o;
uniform vec2 u_eng;
// person matte: texture in frame-start engine space, current px -> that space, optional clip rect, gain, wrap
uniform sampler2D u_matte;
uniform mat3 u_mM;
uniform vec4 u_mRect;
uniform float u_mGain;
uniform vec2 u_mWrap;
float matteAt(vec2 px) {
  if (u_mGain <= 0.0) return 0.0;
  if (px.x < u_mRect.x || px.y < u_mRect.y || px.x >= u_mRect.z || px.y >= u_mRect.w) return 0.0;
  vec2 q = (u_mM * vec3(px, 1.0)).xy;
  if (u_mWrap.x > 0.5) q.x = mod(q.x, u_eng.x);
  if (u_mWrap.y > 0.5) q.y = mod(q.y, u_eng.y);
  if (q.x < 0.0 || q.y < 0.0 || q.x > u_eng.x || q.y > u_eng.y) return 0.0;
  return texture(u_matte, q / u_eng).r * u_mGain;
}
float sdRR(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - (b - r);
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
}
vec2 reflectPx(vec2 q) {
  // cv2 BORDER_REFLECT on a continuous coordinate
  vec2 W = u_eng;
  q = mod(q, 2.0 * W);
  q = mix(q, 2.0 * W - q, step(W, q));
  return clamp(q, vec2(0.0), W);
}
`;

const FS_QUAD = `${COMMON}
uniform sampler2D u_tex;
uniform int u_useTex;
uniform vec4 u_color;
uniform vec4 u_rr;     // rounded-rect mask in quad pixels: w, h, r (<0 = off), feather
uniform int u_mode;    // 0 normal, 1 behind (hidden where the person is), 2 guard (hidden over the face)
uniform vec3 u_face;
uniform vec4 u_clipUV; // texture window (outside -> transparent)
void main() {
  vec4 c = vec4(1.0);
  if (u_useTex == 1) {
    if (v_uv.x < u_clipUV.x || v_uv.y < u_clipUV.y || v_uv.x > u_clipUV.z || v_uv.y > u_clipUV.w) discard;
    c = texture(u_tex, v_uv);
  }
  c *= u_color;
  if (u_rr.z >= 0.0) {
    vec2 p = v_q * u_rr.xy - u_rr.xy * 0.5;
    float d = sdRR(p, u_rr.xy * 0.5, u_rr.z);
    c *= clamp(0.5 - d / max(u_rr.w, 1e-3), 0.0, 1.0);
  }
  if (u_mode == 1) {
    c *= 1.0 - matteAt(v_px);
  } else if (u_mode == 2) {
    vec2 d = (v_px - u_face.xy) / vec2(u_face.z * 0.95, u_face.z * 1.35);
    float e = dot(d, d);
    c *= 1.0 - clamp((1.2 - e) / 0.3, 0.0, 1.0) * matteAt(v_px);
  }
  o = c;
}`;

// base camera frame: graded native video -> engine space through the camera transform (bicubic, reflect border)
const FS_BASE = `${COMMON}
uniform sampler2D u_src;
uniform vec2 u_srcSize;
uniform mat3 u_inv;
uniform float u_cubic;
vec4 cubicW(float t) {
  float a = -0.5;
  float t2 = t * t, t3 = t2 * t;
  return vec4(a * t3 - 2.0 * a * t2 + a * t,
              (a + 2.0) * t3 - (a + 3.0) * t2 + 1.0,
              -(a + 2.0) * t3 + (2.0 * a + 3.0) * t2 - a * t,
              -a * t3 + a * t2);
}
vec4 bicubic(vec2 sp) {
  vec2 p = sp - 0.5;
  vec2 f = fract(p);
  vec2 i = floor(p);
  vec4 wx = cubicW(f.x), wy = cubicW(f.y);
  vec4 acc = vec4(0.0);
  for (int y = 0; y < 4; y++) {
    vec4 row = vec4(0.0);
    for (int x = 0; x < 4; x++) {
      vec2 c = clamp(i + vec2(float(x) - 1.0, float(y) - 1.0), vec2(0.0), u_srcSize - 1.0) + 0.5;
      row += texture(u_src, c / u_srcSize) * wx[x];
    }
    acc += row * wy[y];
  }
  return clamp(acc, 0.0, 1.0);
}
uniform int u_bmode;     // outside the picture: 0 reflect, 1 replicate, 3 wrap (np.roll)
void main() {
  vec2 q = (u_inv * vec3(v_px, 1.0)).xy;
  q = u_bmode == 3 ? mod(q, u_eng) : u_bmode == 1 ? clamp(q, vec2(0.0), u_eng) : reflectPx(q);
  vec2 sp = q / u_eng * u_srcSize;
  o = u_cubic > 0.5 ? bicubic(sp) : texture(u_src, sp / u_srcSize);
  o.a = 1.0;
}`;

// plan grade (studio.grade.apply): per-channel 1-D LUT of the shot, then saturation around cv2 grey
const FS_GRADE = `${COMMON}
uniform sampler2D u_src;
uniform sampler2D u_lut;
uniform int u_row;
uniform float u_sat;
uniform int u_on;
void main() {
  vec3 c = texture(u_src, v_uv).rgb;
  if (u_on == 1) {
    ivec3 k = ivec3(floor(c * 255.0 + 0.5));
    c = vec3(texelFetch(u_lut, ivec2(k.r, u_row), 0).r, texelFetch(u_lut, ivec2(k.g, u_row + 1), 0).r, texelFetch(u_lut, ivec2(k.b, u_row + 2), 0).r);
    if (abs(u_sat - 1.0) > 0.01) {
      float g = floor(dot(c, vec3(0.299, 0.587, 0.114)) * 255.0 + 0.5) / 255.0;
      c = clamp(c * u_sat + g * (1.0 - u_sat), 0.0, 1.0);
    }
  }
  o = vec4(c, 1.0);
}`;

// affine warp of the whole frame (camera moves after other layers, shake, zoom passes), reflect border
const FS_WARP = `${COMMON}
uniform sampler2D u_src;
uniform mat3 u_inv;
uniform int u_border; // 0 reflect, 1 replicate, 2 transparent, 3 wrap (np.roll)
void main() {
  vec2 q = (u_inv * vec3(v_px, 1.0)).xy;
  if (u_border == 3) { o = texture(u_src, mod(q, u_eng) / u_eng); return; }
  if (u_border == 2 && (q.x < 0.0 || q.y < 0.0 || q.x > u_eng.x || q.y > u_eng.y)) { o = vec4(0.0); return; }
  q = u_border == 0 ? reflectPx(q) : clamp(q, vec2(0.0), u_eng);
  o = texture(u_src, q / u_eng);
}`;

const FS_MIX = `${COMMON}
uniform sampler2D u_a;
uniform sampler2D u_b;
uniform float u_k;
void main() { o = mix(texture(u_a, v_uv), texture(u_b, v_uv), u_k); }`;

const FS_LUT3 = `${COMMON}
uniform sampler2D u_src;
uniform highp sampler3D u_lut;
uniform float u_n;
uniform float u_k;
void main() {
  vec4 s = texture(u_src, v_uv);
  vec3 c = clamp(s.rgb, 0.0, 1.0);
  vec3 p = (c * (u_n - 1.0) + 0.5) / u_n;
  vec3 t = texture(u_lut, p).rgb;
  o = vec4(mix(c, t, u_k), s.a);
}`;

// separable gaussian (sigma in target pixels), up to 64 taps each side
const FS_BLUR = `${COMMON}
uniform sampler2D u_src;
uniform vec2 u_dir;     // texel step (1/w, 0) or (0, 1/h)
uniform float u_sigma;
void main() {
  if (u_sigma < 0.3) { o = texture(u_src, v_uv); return; }
  int r = int(min(64.0, ceil(u_sigma * 3.0)));
  vec4 acc = vec4(0.0); float ws = 0.0;
  for (int i = -64; i <= 64; i++) {
    if (i < -r || i > r) continue;
    float w = exp(-float(i * i) / (2.0 * u_sigma * u_sigma));
    acc += texture(u_src, v_uv + u_dir * float(i)) * w; ws += w;
  }
  o = acc / ws;
}`;

// box motion blur along one axis (cv2.blur (k,1)), k in target pixels
const FS_BOX = `${COMMON}
uniform sampler2D u_src;
uniform vec2 u_dir;
uniform float u_k;
void main() {
  int k = int(u_k);
  if (k < 2) { o = texture(u_src, v_uv); return; }
  float step_ = max(1.0, float(k) / 48.0);
  int n = int(float(k) / step_);
  vec4 acc = vec4(0.0);
  for (int i = 0; i < 64; i++) {
    if (i >= n) break;
    float off = (float(i) + 0.5) * step_ - float(k) * 0.5;
    acc += texture(u_src, v_uv + u_dir * off);
  }
  o = acc / float(max(n, 1));
}`;

// person matte: low-res model confidence (atlas frame) upsampled with a joint bilateral filter guided by the graded
// frame's grey, then the renderer's contrast step ((m - .5) * gain + .5)
const FS_MATTE = `${COMMON}
uniform sampler2D u_atlas;
uniform vec4 u_cell;    // atlas uv rect of this frame: x, y, w, h
uniform vec2 u_lowSize; // matte frame size in pixels
uniform sampler2D u_guide;
uniform float u_gain;
float lum(vec2 uv) { return dot(texture(u_guide, uv).rgb, vec3(0.299, 0.587, 0.114)); }
void main() {
  vec2 uv = v_uv;                         // 0..1 over the frame
  vec2 lp = uv * u_lowSize - 0.5;
  vec2 b = floor(lp);
  float g0 = lum(uv);
  float acc = 0.0, ws = 0.0;
  for (int y = -1; y <= 2; y++) for (int x = -1; x <= 2; x++) {
    vec2 c = b + vec2(float(x), float(y));
    vec2 cuv = (clamp(c, vec2(0.0), u_lowSize - 1.0) + 0.5) / u_lowSize;
    float m = texture(u_atlas, u_cell.xy + cuv * u_cell.zw).r;
    vec2 d = lp - c;
    float ws_ = exp(-dot(d, d) / 1.2);
    float dl = lum(cuv) - g0;
    float w = ws_ * exp(-dl * dl / (2.0 * 0.06 * 0.06)) + 1e-4 * ws_;
    acc += m * w; ws += w;
  }
  float m = acc / ws;
  o = vec4(clamp((m - 0.5) * u_gain + 0.5, 0.0, 1.0), 0.0, 0.0, 1.0);
}`;

export interface Programs {
  quad: WebGLProgram;
  base: WebGLProgram;
  grade: WebGLProgram;
  warp: WebGLProgram;
  mix: WebGLProgram;
  lut3: WebGLProgram;
  blur: WebGLProgram;
  box: WebGLProgram;
  matte: WebGLProgram;
}

/** integer uniforms (everything else numeric is a float); effect shaders name theirs i_* */
const INTS = new Set(['u_useTex', 'u_mode', 'u_row', 'u_on', 'u_border', 'u_bmode']);

export type U = number | boolean | number[] | Float32Array | Mat3 | WebGLTexture | null | { tex3: WebGLTexture };

export class GL {
  readonly gl: WebGL2RenderingContext;
  readonly p: Programs;
  private vao: WebGLVertexArrayObject;
  private locs = new Map<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private custom = new Map<string, WebGLProgram>();
  /** engine size (geometry space) */
  W = 1080;
  H = 1920;
  private black: WebGLTexture;
  private pool: Target[] = [];
  lost = false;

  constructor(readonly canvas: HTMLCanvasElement | OffscreenCanvas) {
    const gl = canvas.getContext('webgl2', {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    }) as WebGL2RenderingContext | null;
    if (!gl) throw new Error('WebGL2 is not available');
    this.gl = gl;
    (canvas as HTMLCanvasElement).addEventListener?.('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
    });
    this.p = {
      quad: this.program(VS, FS_QUAD),
      base: this.program(VS, FS_BASE),
      grade: this.program(VS, FS_GRADE),
      warp: this.program(VS, FS_WARP),
      mix: this.program(VS, FS_MIX),
      lut3: this.program(VS, FS_LUT3),
      blur: this.program(VS, FS_BLUR),
      box: this.program(VS, FS_BOX),
      matte: this.program(VS, FS_MATTE),
    };
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    for (const prog of Object.values(this.p)) {
      const loc = gl.getAttribLocation(prog, 'a_pos');
      if (loc >= 0) {
        gl.enableVertexAttribArray(loc);
        gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      }
    }
    this.vao = vao;
    this.black = this.texFromPixels(1, 1, new Uint8Array([0, 0, 0, 0]));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  }

  program(vs: string, fs: string): WebGLProgram {
    const gl = this.gl;
    const sh = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`shader: ${gl.getShaderInfoLog(s)}\n${src.split('\n').map((l, i) => `${i + 1} ${l}`).join('\n')}`);
      return s;
    };
    const p = gl.createProgram()!;
    gl.attachShader(p, sh(gl.VERTEX_SHADER, vs));
    gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'a_pos');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`link: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  /** an effect-specific full-frame program (fragment body appended to the common header), compiled once */
  fx(name: string, body: string): WebGLProgram {
    let p = this.custom.get(name);
    if (!p) {
      p = this.program(VS, `${COMMON}\n${body}`);
      this.custom.set(name, p);
    }
    return p;
  }

  private loc(p: WebGLProgram, name: string) {
    let m = this.locs.get(p);
    if (!m) this.locs.set(p, (m = new Map()));
    if (!m.has(name)) m.set(name, this.gl.getUniformLocation(p, name));
    return m.get(name)!;
  }

  // ---------- textures & targets ----------
  texFromPixels(w: number, h: number, data: Uint8Array, fmt: 'rgba8' | 'r8' = 'rgba8'): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (fmt === 'r8') gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    this.params(gl.LINEAR, gl.LINEAR);
    return t;
  }

  private params(min: number, mag: number) {
    const gl = this.gl;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  /** upload an image/canvas/video/bitmap into `tex` (created when null); premultiply for graphics, not for video */
  upload(tex: WebGLTexture | null, src: TexImageSource, opts: { premultiply?: boolean; mips?: boolean; r8?: boolean; size?: [number, number] } = {}): WebGLTexture {
    const gl = this.gl;
    const t = tex ?? gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, !!opts.premultiply);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false);
    if (opts.r8) gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, src);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, src);
    if (opts.mips) {
      gl.generateMipmap(gl.TEXTURE_2D);
      this.params(gl.LINEAR_MIPMAP_LINEAR, gl.LINEAR);
    } else this.params(gl.LINEAR, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return t;
  }

  tex3D(n: number, data: Float32Array | Uint16Array): WebGLTexture {
    const gl = this.gl;
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_3D, t);
    if (data instanceof Float32Array) gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.FLOAT, data);
    else gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA16F, n, n, n, 0, gl.RGBA, gl.HALF_FLOAT, data);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    for (const w of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, w, gl.CLAMP_TO_EDGE);
    return t;
  }

  deleteTex(t: WebGLTexture | null) {
    if (t) this.gl.deleteTexture(t);
  }

  target(w: number, h: number, fmt: 'rgba8' | 'r8' = 'rgba8'): Target {
    w = Math.max(1, Math.round(w));
    h = Math.max(1, Math.round(h));
    const i = this.pool.findIndex((t) => t.w === w && t.h === h && t.fmt === fmt);
    if (i >= 0) return this.pool.splice(i, 1)[0];
    const gl = this.gl;
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    if (fmt === 'r8') gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, null);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    this.params(gl.LINEAR, gl.LINEAR);
    const fbo = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h, fmt };
  }

  release(t: Target | null) {
    if (!t) return;
    this.pool.push(t);
    // keep the pool small: drop the oldest beyond 14 targets
    while (this.pool.length > 14) {
      const x = this.pool.shift()!;
      this.gl.deleteTexture(x.tex);
      this.gl.deleteFramebuffer(x.fbo);
    }
  }

  freeAll() {
    for (const x of this.pool) {
      this.gl.deleteTexture(x.tex);
      this.gl.deleteFramebuffer(x.fbo);
    }
    this.pool = [];
  }

  // ---------- drawing ----------
  bindTarget(t: Target | null, flip = false) {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null);
    if (t) gl.viewport(0, 0, t.w, t.h);
    else gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    this.flip = flip ? -1 : 1;
  }
  private flip = 1;

  clear(r = 0, g = 0, b = 0, a = 0) {
    const gl = this.gl;
    gl.clearColor(r, g, b, a);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }

  /** run `prog` over the quad M (unit quad -> engine px), uniforms by name; blend: 'over' | 'none' */
  draw(prog: WebGLProgram, u: Record<string, U>, M: Mat3 = [this.W, 0, 0, 0, this.H, 0], UV: Mat3 = I3, blend: 'over' | 'none' | 'add' = 'none') {
    const gl = this.gl;
    gl.useProgram(prog);
    gl.bindVertexArray(this.vao);
    gl.uniformMatrix3fv(this.loc(prog, 'u_M'), false, glm(M));
    gl.uniformMatrix3fv(this.loc(prog, 'u_UV'), false, glm(UV));
    gl.uniform2f(this.loc(prog, 'u_eng'), this.W, this.H);
    gl.uniform1f(this.loc(prog, 'u_flip'), this.flip);
    let unit = 0;
    for (const [k, v] of Object.entries(u)) {
      const l = this.loc(prog, k);
      if (l === null) continue;
      if (v === null || v instanceof WebGLTexture) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, (v as WebGLTexture | null) ?? this.black);
        gl.uniform1i(l, unit++);
      } else if (typeof v === 'object' && v && 'tex3' in v) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_3D, v.tex3);
        gl.uniform1i(l, unit++);
      } else if (typeof v === 'number') {
        if (INTS.has(k) || k.startsWith('i_')) gl.uniform1i(l, v);
        else gl.uniform1f(l, v);
      } else if (typeof v === 'boolean') gl.uniform1i(l, v ? 1 : 0);
      else {
        const a = v as number[];
        if (a.length === 6) gl.uniformMatrix3fv(l, false, glm(a as Mat3));
        else if (a.length === 2) gl.uniform2f(l, a[0], a[1]);
        else if (a.length === 3) gl.uniform3f(l, a[0], a[1], a[2]);
        else if (a.length === 4) gl.uniform4f(l, a[0], a[1], a[2], a[3]);
        else if (a.length === 1) gl.uniform1f(l, a[0]);
      }
    }
    if (blend === 'none') gl.disable(gl.BLEND);
    else {
      gl.enable(gl.BLEND);
      if (blend === 'over') gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      else gl.blendFunc(gl.ONE, gl.ONE);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  read(t: Target): Uint8Array {
    const gl = this.gl;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    const out = new Uint8Array(t.w * t.h * 4);
    gl.readPixels(0, 0, t.w, t.h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  }
}
