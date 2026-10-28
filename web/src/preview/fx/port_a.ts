// Group A ports: vendor/fx.py fx_moody (fx.grade + fx.vignette), studio/motion.py fx_glitch, vendor/fx.py
// fx_dot_reveal. The colour filters (adjust, curves, split-tone, ...) live in grade.ts.
import type { Fx } from '../anim';
import { clamp } from '../anim';
import type { Frame } from '../frame';
import { register } from '../frame';

const ramp = (C: Frame, e: Fx, tIn: number, tOut: number) => clamp(C.lt / tIn) * (tOut ? clamp((e.d - C.lt) / tOut) : 1);


// ---------- moody: fx.grade(kind) mixed by ramp(0.35), then fx.vignette(0.4 k) ----------
const GRADE_KINDS: Record<string, number> = { moody: 0, bw: 1, warm: 2, cool: 3, pop: 4 };

const MOODY = `
uniform sampler2D u_src;
uniform float u_k, u_vig;
uniform int i_kind;
vec3 grade(vec3 c) {
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  if (i_kind == 1) return vec3(clamp((l - 0.5) * 1.25 + 0.5, 0.0, 1.0));
  if (i_kind == 2) return clamp(c * vec3(1.08, 1.0, 0.86) + 0.02, 0.0, 1.0);
  if (i_kind == 3) return clamp(c * vec3(0.9, 1.0, 1.1), 0.0, 1.0);
  if (i_kind == 4) { vec3 p = l + (c - l) * 1.35; return clamp((p - 0.5) * 1.12 + 0.5, 0.0, 1.0); }
  vec3 m = l + (c - l) * 0.6;
  m = pow(clamp(m, 0.0, 1.0), vec3(1.3)) * 0.88;
  m = m + (1.0 - l) * vec3(-0.03, 0.035, 0.065) + l * vec3(0.05, 0.015, -0.04);
  return clamp((m - 0.42) * 1.12 + 0.42, 0.0, 1.0);
}
void main() {
  vec4 s = texture(u_src, v_uv);
  vec3 c = s.rgb * (1.0 - u_k) + grade(s.rgb) * u_k;
  vec2 p = floor(v_px);
  float dx = (p.x - u_eng.x / 2.0) / (u_eng.x * 0.75), dy = (p.y - u_eng.y / 2.0) / (u_eng.y * 0.7);
  c *= 1.0 - u_vig * clamp(dx * dx + dy * dy, 0.0, 1.0);
  o = vec4(c, s.a);
}`;

register({
  name: 'moody',
  draw(C, e) {
    const k = ramp(C, e, 0.35, 0);
    if (k <= 0.002) return;
    C.filter(C.gl.fx('moody', MOODY), { u_k: k, u_vig: 0.4 * k, i_kind: GRADE_KINDS[String(e.o.grade ?? 'moody')] ?? 0 });
  },
});

