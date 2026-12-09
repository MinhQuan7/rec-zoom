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

  // Camera: sample video around (cx,cy) with scale — clamp UV so the frame never holes
  float s = max(u_cam.z, 1.0);
  vec2 camCenter = u_cam.xy;
  vec2 sampleUv = clamp(camCenter + (local - 0.5) / s, 0.0, 1.0);

  // SDF for rounded content rect in pixel space
  vec2 px = v_uv * u_res;
  vec2 boxCenter = contentCenter * u_res;
  vec2 boxHalf = contentSize * u_res * 0.5;
  // u_radius is CSS-equivalent px; never scale by box size (that made an almond mask)
  float radiusPx = min(u_radius, min(boxHalf.x, boxHalf.y));
  float d = sdRoundBox(px - boxCenter, boxHalf, radiusPx);

  // Soft shadow behind content
  float shadow = 0.0;
  if (u_shadow > 0.001) {
    float sd = sdRoundBox(px - boxCenter + vec2(0.0, 10.0 * u_shadow), boxHalf, radiusPx);
    shadow = (1.0 - smoothstep(-40.0 * u_shadow, 8.0, sd)) * 0.55 * u_shadow;
  }

  vec3 col = bg * (1.0 - shadow);

  // Only draw video inside the framed card (local in 0..1); outside stays backdrop
  bool inFrame = local.x >= 0.0 && local.x <= 1.0 && local.y >= 0.0 && local.y <= 1.0;
  vec4 vid = inFrame ? texture(u_video, sampleUv) : vec4(0.0);
  float mask = 1.0 - smoothstep(-1.0, 1.0, d);
  col = mix(col, vid.rgb, mask * vid.a);

  outColor = vec4(col, 1.0);
}`;

export const CURSOR_FRAG = `#version 300 es
precision highp float;
in vec2 v_uv;
out vec4 outColor;

uniform vec2 u_res;
uniform vec3 u_cam; // cx, cy, scale
uniform float u_padding;
uniform float u_radius;
uniform vec2 u_cursor; // normalized video-space [0..1]
uniform vec2 u_hotspot; // normalized sprite UV of pointer tip
uniform float u_cursorScale;
uniform float u_ripple; // 0..1 progress, <0 off
uniform sampler2D u_cursorTex;

float sdRoundBox(vec2 p, vec2 b, float r) {
  vec2 q = abs(p) - b + r;
  return min(max(q.x, q.y), 0.0) + length(max(q, 0.0)) - r;
}

void main() {
  // Map cursor from video space into composition canvas UV (matches FRAG camera + padding)
  float pad = u_padding;
  vec2 contentSize = vec2(1.0 - 2.0 * pad);
  float s = max(u_cam.z, 1.0);
  vec2 contentLocal = 0.5 + (u_cursor - u_cam.xy) * s;
  vec2 cursorUv = vec2(pad) + contentLocal * contentSize;

  // Resolution-independent sprite sizing (~6.8% of short canvas edge)
  float shortEdge = min(u_res.x, u_res.y);
  float size = shortEdge * 0.068 * u_cursorScale;
  vec2 px = v_uv * u_res;
  vec2 cp = cursorUv * u_res;

  // Premultiplied alpha accumulation
  vec4 col = vec4(0.0);

  // Subtle expanding click ring centered on the exact click hotspot
  if (u_ripple >= 0.0 && u_ripple <= 1.0) {
    float r = length(px - cp);
    float ease = 1.0 - pow(1.0 - u_ripple, 3.0);
    float maxR = size * 0.62;
    float radius = mix(size * 0.06, maxR, ease);
    float thickness = max(1.5, size * 0.045);
    float ring =
      smoothstep(radius + thickness, radius, r) *
      smoothstep(radius - thickness * 1.4, radius - thickness * 0.25, r);
    float fade = (1.0 - u_ripple) * (1.0 - u_ripple);
    float ringA = ring * 0.55 * fade;
    col += vec4(vec3(ringA), ringA);
  }

  // Cursor icon sprite aligned so u_hotspot lands exactly on cp
  vec2 local = (px - cp) / size + u_hotspot;
  if (local.x >= 0.0 && local.x <= 1.0 && local.y >= 0.0 && local.y <= 1.0) {
    vec4 sprite = texture(u_cursorTex, local);
    col = sprite + col * (1.0 - sprite.a);
  }

  // Clip cursor cleanly inside the rounded screen card
  vec2 boxCenter = vec2(0.5) * u_res;
  vec2 boxHalf = contentSize * u_res * 0.5;
  float radiusPx = min(u_radius, min(boxHalf.x, boxHalf.y));
  float d = sdRoundBox(px - boxCenter, boxHalf, radiusPx);
  float frameMask = 1.0 - smoothstep(-1.0, 1.0, d);

  outColor = col * frameMask;
}`;
