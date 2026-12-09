export const VERT = `#version 300 es
in vec2 a_pos;
out vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  v_uv.y = 1.0 - v_uv.y;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}`;

export const FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_res;
uniform sampler2D u_video;
uniform vec3 u_cam; // cx, cy, scale
uniform float u_padding;
uniform float u_radius;
uniform float u_shadow;
uniform int u_bgMode; // 0 solid, 1 gradient
uniform vec3 u_bgColor;
uniform vec3 u_bgColor2;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

vec3 gradientBg(vec2 uv) {
  vec2 p = uv * 2.0 - 1.0;
  float a = 0.5 + 0.5 * sin(p.x * 1.2 + p.y * 0.8);
  float b = 0.5 + 0.5 * cos(p.x * 0.7 - p.y * 1.1);
  return mix(u_bgColor, u_bgColor2, a * 0.6 + b * 0.4);
}

void main() {
  vec3 bg = u_bgMode == 0 ? u_bgColor : gradientBg(v_uv);

  // Content rect inside padding
  float pad = u_padding;
  vec2 contentMin = vec2(pad);
  vec2 contentMax = vec2(1.0 - pad);
  vec2 contentSize = contentMax - contentMin;
  vec2 contentCenter = (contentMin + contentMax) * 0.5;

  // Map UV into content space 0..1
  vec2 local = (v_uv - contentMin) / contentSize;

  // Camera: sample video around (cx,cy) with scale
  float s = max(u_cam.z, 1.0);
  vec2 camCenter = u_cam.xy;
  vec2 sampleUv = camCenter + (local - 0.5) / s;

  // SDF for rounded content rect in pixel space
  vec2 px = v_uv * u_res;
  vec2 boxCenter = contentCenter * u_res;
  vec2 boxHalf = contentSize * u_res * 0.5;
  float radiusPx = u_radius * min(boxHalf.x, boxHalf.y) * 0.08 + u_radius;
  float d = sdRoundBox(px - boxCenter, boxHalf, radiusPx);

  // Soft shadow behind content
  float shadow = 0.0;
  if (u_shadow > 0.001) {
    float sd = sdRoundBox(px - boxCenter + vec2(0.0, 10.0 * u_shadow), boxHalf, radiusPx);
    shadow = (1.0 - smoothstep(-40.0 * u_shadow, 8.0, sd)) * 0.55 * u_shadow;
  }

  vec3 col = bg * (1.0 - shadow);

  bool insideVideo = sampleUv.x >= 0.0 && sampleUv.x <= 1.0 && sampleUv.y >= 0.0 && sampleUv.y <= 1.0;
  vec4 vid = insideVideo ? texture(u_video, sampleUv) : vec4(0.0);
  float mask = 1.0 - smoothstep(-1.0, 1.0, d);
  col = mix(col, vid.rgb, mask * vid.a);

  outColor = vec4(col, 1.0);
}`;

export const CURSOR_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;
uniform vec2 u_res;
uniform vec2 u_cursor; // normalized
uniform float u_cursorScale;
uniform float u_ripple; // 0..1 progress, <0 off
uniform sampler2D u_cursorTex;

void main() {
  vec4 col = vec4(0.0);
  // Ripple
  if (u_ripple >= 0.0) {
    vec2 p = (v_uv - u_cursor) * u_res;
    float r = length(p);
    float radius = u_ripple * 48.0 * u_cursorScale;
    float ring = smoothstep(radius + 3.0, radius, r) * smoothstep(radius - 6.0, radius - 2.0, r);
    col += vec4(1.0, 1.0, 1.0, 0.35 * (1.0 - u_ripple)) * ring;
  }
  // Cursor sprite ~24px
  float size = 24.0 * u_cursorScale;
  vec2 cp = u_cursor * u_res;
  // Hotspot top-left-ish
  vec2 local = (v_uv * u_res - cp) / size;
  if (local.x >= 0.0 && local.x <= 1.0 && local.y >= 0.0 && local.y <= 1.0) {
    vec4 c = texture(u_cursorTex, local);
    col = mix(col, c, c.a);
  }
  outColor = col;
}`;
