import type { ProjectStyle } from "../project/schema";
import { resolveGradientStops } from "./backgrounds";
import { createCursorSprite, type CursorIconShape, type CursorSprite } from "./cursorSprites";
import { CURSOR_FRAG, FRAG, VERT } from "./shaders";

export type CameraState = { cx: number; cy: number; scale: number };

export type CursorState = {
  x: number;
  y: number;
  scale: number;
  shape: string;
  ripple: number; // -1 off, 0..1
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

  const uploadCursorTexture = (sprite: CursorSprite): WebGLTexture => {
    const tex = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (sprite.source instanceof Uint8Array) {
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        sprite.width,
        sprite.height,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        sprite.source,
      );
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sprite.source);
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    return tex;
  };

  const arrowSprite = createCursorSprite("arrow");
  const handSprite = createCursorSprite("hand");
  const cursorAssets: Record<CursorIconShape, { tex: WebGLTexture; hotspot: [number, number] }> = {
    arrow: { tex: uploadCursorTexture(arrowSprite), hotspot: arrowSprite.hotspot },
    hand: { tex: uploadCursorTexture(handSprite), hotspot: handSprite.hotspot },
  };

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
    try {
      if (videoFrame) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoFrame);
      } else if (videoEl && videoEl.readyState >= 2 && videoEl.videoWidth > 0) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, videoEl);
      }
    } catch {
      // Video not ready / zero-sized — skip this frame instead of blacking out GL.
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
      if (w < 2 || h < 2) return;
      width = Math.floor(w);
      height = Math.floor(h);
      if ("width" in canvas) {
        canvas.width = width;
        canvas.height = height;
      }
      gl.viewport(0, 0, width, height);
    },
    draw: () => {
      if (width < 2 || height < 2) return;
      if (gl.isContextLost()) return;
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
        const id = style.background.type === "gradient" ? style.background.id : "cobalt";
        const [c1, c2] = resolveGradientStops(id);
        const a = hexToRgb(c1);
        const b = hexToRgb(c2);
        gl.uniform1i(gl.getUniformLocation(mainProg, "u_bgMode"), 1);
        gl.uniform3f(gl.getUniformLocation(mainProg, "u_bgColor"), a[0], a[1], a[2]);
        gl.uniform3f(gl.getUniformLocation(mainProg, "u_bgColor2"), b[0], b[1], b[2]);
      }

      gl.disable(gl.BLEND);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

      if (cursor) {
        const asset = cursor.shape === "hand" ? cursorAssets.hand : cursorAssets.arrow;
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        bindQuad(cursorProg);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, asset.tex);
        gl.uniform2f(gl.getUniformLocation(cursorProg, "u_res"), width, height);
        gl.uniform3f(gl.getUniformLocation(cursorProg, "u_cam"), cam.cx, cam.cy, cam.scale);
        gl.uniform1f(gl.getUniformLocation(cursorProg, "u_padding"), style.padding);
        gl.uniform1f(gl.getUniformLocation(cursorProg, "u_radius"), style.radius);
        gl.uniform2f(gl.getUniformLocation(cursorProg, "u_cursor"), cursor.x, cursor.y);
        gl.uniform2f(
          gl.getUniformLocation(cursorProg, "u_hotspot"),
          asset.hotspot[0],
          asset.hotspot[1],
        );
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
      gl.deleteTexture(cursorAssets.arrow.tex);
      gl.deleteTexture(cursorAssets.hand.tex);
      gl.deleteBuffer(buf);
      gl.deleteProgram(mainProg);
      gl.deleteProgram(cursorProg);
    },
  };
}
