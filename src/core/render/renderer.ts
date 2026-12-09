import type { ProjectStyle } from "../project/schema";
import { CURSOR_FRAG, FRAG, VERT } from "./shaders";

export type CameraState = { cx: number; cy: number; scale: number };

export type CursorState = {
  x: number;
  y: number;
  scale: number;
  shape: string;
  ripple: number; // -1 off, 0..1
};

const GRADIENTS: Record<string, [string, string]> = {
  aurora: ["#5b8def", "#b26bff"],
  sunset: ["#ff7a59", "#7c5cff"],
  mint: ["#3dcfb0", "#5b8def"],
  mono: ["#1a1a1e", "#2a2a32"],
};

function compile(gl: WebGL2RenderingContext, type: number, src: string): WebGLShader {
  const sh = gl.createShader(type)!;
  gl.shaderSource(sh, src);
  gl.compileShader(sh);
  if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
    const info = gl.getShaderInfoLog(sh);
    gl.deleteShader(sh);
    throw new Error(`shader: ${info}`);
  }
  return sh;
}

function program(gl: WebGL2RenderingContext, vs: string, fs: string): WebGLProgram {
  const p = gl.createProgram()!;
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs));
  gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    throw new Error(`program: ${gl.getProgramInfoLog(p)}`);
  }
  return p;
}

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  const n = parseInt(h.length === 3 ? h.split("").map((c) => c + c).join("") : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export type Renderer = {
  setVideoElement: (video: HTMLVideoElement | null) => void;
  setVideoFrame: (frame: VideoFrame | null) => void;
  setCamera: (cam: CameraState) => void;
  setStyle: (style: ProjectStyle) => void;
  setCursor: (cursor: CursorState | null) => void;
  resize: (w: number, h: number) => void;
  draw: () => void;
  destroy: () => void;
  canvas: HTMLCanvasElement | OffscreenCanvas;
};

export function createRenderer(canvas: HTMLCanvasElement | OffscreenCanvas): Renderer {
  const gl = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    preserveDrawingBuffer: true,
  }) as WebGL2RenderingContext | null;
  if (!gl) throw new Error("WebGL2 unavailable");

  const mainProg = program(gl, VERT, FRAG);
  const cursorProg = program(gl, VERT, CURSOR_FRAG);

  const buf = gl.createBuffer()!;
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

  const videoTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, videoTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

  const cursorTex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, cursorTex);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  // Default white arrow-like cursor (simple pixel triangle)
  const cw = 32;
  const ch = 32;
  const pixels = new Uint8Array(cw * ch * 4);
  for (let y = 0; y < ch; y++) {
    for (let x = 0; x < cw; x++) {
      const i = (y * cw + x) * 4;
      const on = x <= y * 0.45 + 2 && x >= 0 && y < 28 && x < 14 - y * 0.1;
      pixels[i] = 255;
      pixels[i + 1] = 255;
      pixels[i + 2] = 255;
      pixels[i + 3] = on ? 230 : 0;
    }
  }
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cw, ch, 0, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  let videoEl: HTMLVideoElement | null = null;
  let videoFrame: VideoFrame | null = null;
  let cam: CameraState = { cx: 0.5, cy: 0.5, scale: 1 };
  let style: ProjectStyle = {
    background: { type: "gradient", id: "aurora" },
    padding: 0.08,
    radius: 24,
    shadow: 0.6,
    cursorScale: 1,
  };
  let cursor: CursorState | null = null;
  let width = 1280;
  let height = 720;

  const bindQuad = (prog: WebGLProgram) => {
    gl.useProgram(prog);
    const loc = gl.getAttribLocation(prog, "a_pos");
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  };

  const uploadVideo = () => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, videoTex);
    if (videoFrame) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoFrame);
    } else if (videoEl && videoEl.readyState >= 2) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl);
    }
  };

  return {
    canvas,
    setVideoElement: (v) => {
      videoEl = v;
      videoFrame = null;
    },
    setVideoFrame: (f) => {
      videoFrame = f;
      videoEl = null;
    },
    setCamera: (c) => {
      cam = c;
    },
    setStyle: (s) => {
      style = s;
    },
    setCursor: (c) => {
      cursor = c;
    },
    resize: (w, h) => {
      width = Math.max(2, Math.floor(w));
      height = Math.max(2, Math.floor(h));
      if ("width" in canvas) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
    },
    draw: () => {
      uploadVideo();
      bindQuad(mainProg);
      gl.uniform2f(gl.getUniformLocation(mainProg, "u_res"), width, height);
      gl.uniform1i(gl.getUniformLocation(mainProg, "u_video"), 0);
      gl.uniform3f(gl.getUniformLocation(mainProg, "u_cam"), cam.cx, cam.cy, cam.scale);
      gl.uniform1f(gl.getUniformLocation(mainProg, "u_padding"), style.padding);
      gl.uniform1f(gl.getUniformLocation(mainProg, "u_radius"), style.radius);
      gl.uniform1f(gl.getUniformLocation(mainProg, "u_shadow"), style.shadow);

      if (style.background.type === "solid") {
        const [r, g, b] = hexToRgb(style.background.color);
        gl.uniform1i(gl.getUniformLocation(mainProg, "u_bgMode"), 0);
        gl.uniform3f(gl.getUniformLocation(mainProg, "u_bgColor"), r, g, b);
      } else {
        const id = style.background.type === "gradient" ? style.background.id : "aurora";
        const [c1, c2] = GRADIENTS[id] ?? GRADIENTS.aurora!;
        const a = hexToRgb(c1);
        const b = hexToRgb(c2);
        gl.uniform1i(gl.getUniformLocation(mainProg, "u_bgMode"), 1);
        gl.uniform3f(gl.getUniformLocation(mainProg, "u_bgColor"), a[0], a[1], a[2]);
        gl.uniform3f(gl.getUniformLocation(mainProg, "u_bgColor2"), b[0], b[1], b[2]);
      }

      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (cursor) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        bindQuad(cursorProg);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, cursorTex);
        gl.uniform2f(gl.getUniformLocation(cursorProg, "u_res"), width, height);
        gl.uniform2f(gl.getUniformLocation(cursorProg, "u_cursor"), cursor.x, cursor.y);
        gl.uniform1f(
          gl.getUniformLocation(cursorProg, "u_cursorScale"),
          cursor.scale * style.cursorScale,
        );
        gl.uniform1f(gl.getUniformLocation(cursorProg, "u_ripple"), cursor.ripple);
        gl.uniform1i(gl.getUniformLocation(cursorProg, "u_cursorTex"), 1);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      }
    },
    destroy: () => {
      gl.deleteTexture(videoTex);
      gl.deleteTexture(cursorTex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(mainProg);
      gl.deleteProgram(cursorProg);
    },
  };
}
