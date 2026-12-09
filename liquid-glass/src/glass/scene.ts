// GlassScene: one canvas, one WebGL context, one shader built from the shared glass core
// plus the scene's own content functions. Components mutate `shapes` every frame and call
// invalidate(); heavy work (texture rasterisation, program build) happens only on resize.

import { buildFragment, VERT } from './shader';

export interface Shape {
  x: number; // centre, CSS px
  y: number;
  w: number; // full width
  h: number; // full height
  r: number; // corner radius (capsule: >= h/2)
  angle: number; // stretch direction (radians)
  stretch: number; // 0 = none; 0.1 = 10% longer along angle, shorter across
  level: number; // 1 or 2
  lift: number; // 0..1, spreads the drop shadow
  depth: number; // refraction travel depth (px): bending strength
  ior: number; // 1.3 .. 1.6
  rim: number; // bevel width (px): where the bending lives
  mag: number; // 1.0 .. 1.15
  frost: number; // blur radius px, 0 .. 2
  disp: number; // chromatic dispersion strength 0 .. 1.5
  hl: number; // rim highlight strength
  glow: number; // inner light 0 .. 1
  tint: [number, number, number];
  tintAmt: number;
  shadow: number;
  focus: number; // focus ring 0..1
  hlOff: number; // highlight angle offset (radians)
  fill: number; // body fill toward near-white
  alpha: number;
  tag: number; // lets a scene pick inner content per shape
}

export const PALETTE = {
  black: [0, 0, 0] as [number, number, number],
  raised: [0.0431, 0.0431, 0.0549] as [number, number, number],
  blue: [0.0392, 0.5176, 1.0] as [number, number, number],
  dblue: [0.0, 0.251, 0.8667] as [number, number, number],
  green: [0.1882, 0.8196, 0.3451] as [number, number, number],
  dgreen: [0.1412, 0.5412, 0.2392] as [number, number, number],
  white: [0.9608, 0.9608, 0.9686] as [number, number, number],
};

const BASE: Shape = {
  x: 0, y: 0, w: 100, h: 100, r: 50, angle: 0, stretch: 0, level: 1, lift: 0,
  depth: 14, ior: 1.5, rim: 12, mag: 1.0, frost: 0, disp: 0.6, hl: 1, glow: 0,
  tint: [0, 0, 0], tintAmt: 0, shadow: 0.35, focus: 0, hlOff: 0, fill: 0, alpha: 1, tag: 0,
};

/** Two variants, as in the HIG: clear (over rich content) and regular (carries text/icons). */
export const VARIANT = {
  clear: { frost: 0.15, fill: 0.0, mag: 1.04, disp: 0.7 },
  regular: { frost: 1.6, fill: 0.045, mag: 1.0, disp: 0.45 },
} satisfies Record<string, Partial<Shape>>;

export function makeShape(variant: keyof typeof VARIANT, o: Partial<Shape> = {}): Shape {
  return { ...BASE, ...VARIANT[variant], ...o, tint: (o.tint ?? BASE.tint).slice() as Shape['tint'] };
}

export interface Blob {
  x: number;
  y: number;
  r: number;
  c: number; // 0 blue .. 1 green
}

type GL = WebGLRenderingContext | WebGL2RenderingContext;

export interface SceneOptions {
  maxShapes: number;
  levels?: 1 | 2;
  dprCap?: number;
}

export class GlassScene {
  readonly canvas: HTMLCanvasElement;
  readonly gl: GL;
  readonly webgl2: boolean;
  readonly maxShapes: number;
  shapes: Shape[] = [];
  merges: [number, number, number][] = [
    [-1, -1, 0],
    [-1, -1, 0],
  ];
  blobs: Blob[] = [];
  world = { blob: 0.08, grid: 32, gridAlpha: 0.1, text: 1 };
  gridOff: [number, number] = [0, 0];
  light = { x: -0.55, y: -0.83, strength: 1 };
  params = new Float32Array(32);
  levels: number;
  glassOn = true;
  dispersion = true;
  debug = 0;
  cssW = 0;
  cssH = 0;
  dpr = 1;
  dprCap: number;
  dirty = true;
  ready = false;
  lost = false;
  private prog: WebGLProgram | null = null;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private arr: Float32Array[];
  private blobArr = new Float32Array(16);
  private tex: (WebGLTexture | null)[] = [null, null];
  private frag: string;
  private parallel: { COMPLETION_STATUS_KHR: number } | null = null;
  private vs: WebGLShader | null = null;
  private fs: WebGLShader | null = null;

  constructor(canvas: HTMLCanvasElement, sceneGLSL: string, opts: SceneOptions) {
    this.canvas = canvas;
    this.maxShapes = opts.maxShapes;
    this.levels = opts.levels ?? 1;
    this.dprCap = opts.dprCap ?? 2;
    const attrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      premultipliedAlpha: true,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    };
    const forceGL1 = new URLSearchParams(location.search).get('gl') === '1';
    let gl: GL | null = forceGL1 ? null : (canvas.getContext('webgl2', attrs) as WebGL2RenderingContext | null);
    this.webgl2 = !!gl;
    if (!gl) gl = canvas.getContext('webgl', attrs) as WebGLRenderingContext | null;
    if (!gl) throw new Error('WebGL unavailable');
    this.gl = gl;
    this.arr = Array.from({ length: 7 }, () => new Float32Array(4 * this.maxShapes));
    this.frag = buildFragment(sceneGLSL, this.maxShapes);
    this.parallel = gl.getExtension('KHR_parallel_shader_compile');
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      this.lost = true;
      this.ready = false;
    });
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false;
      this.build();
      this.dirty = true;
    });
    this.build();
  }

  private build(): void {
    const gl = this.gl;
    const mk = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return s;
    };
    this.vs = mk(gl.VERTEX_SHADER, VERT);
    this.fs = mk(gl.FRAGMENT_SHADER, this.frag);
    const p = gl.createProgram()!;
    gl.attachShader(p, this.vs);
    gl.attachShader(p, this.fs);
    gl.bindAttribLocation(p, 0, 'aPos');
    gl.linkProgram(p);
    this.prog = p;
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    for (let i = 0; i < 2; i++) {
      const t = gl.createTexture();
      gl.activeTexture(gl.TEXTURE0 + i);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      this.tex[i] = t;
    }
    if (!this.parallel) this.finishLink();
  }

  /** True once the program is linked. With KHR_parallel_shader_compile this never blocks. */
  poll(): boolean {
    if (this.ready) return true;
    if (this.lost || !this.prog) return false;
    const gl = this.gl;
    if (this.parallel && !gl.getProgramParameter(this.prog, this.parallel.COMPLETION_STATUS_KHR)) return false;
    this.finishLink();
    return this.ready;
  }

  private finishLink(): void {
    const gl = this.gl;
    const p = this.prog!;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getShaderInfoLog(this.fs!) || gl.getProgramInfoLog(p);
      console.error('Glass shader failed:', log);
      throw new Error('Glass shader failed: ' + log);
    }
    gl.useProgram(p);
    const names = [
      'uRes', 'uDpr', 'uTime', 'uCount', 'uLevels', 'uA', 'uB', 'uC', 'uD', 'uE', 'uF', 'uG',
      'uMerge', 'uLight', 'uQual', 'uBlobs', 'uWorld', 'uGridOff', 'uTex0', 'uTex1', 'uS',
    ];
    for (const n of names) this.loc[n] = gl.getUniformLocation(p, n);
    gl.uniform1i(this.loc.uTex0, 0);
    gl.uniform1i(this.loc.uTex1, 1);
    this.ready = true;
  }

  resize(cssW: number, cssH: number, dpr = window.devicePixelRatio || 1): void {
    const d = Math.min(dpr, this.dprCap);
    const w = Math.max(1, Math.round(cssW * d));
    const h = Math.max(1, Math.round(cssH * d));
    this.cssW = cssW;
    this.cssH = cssH;
    this.dpr = d;
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.dirty = true;
  }

  /** Last source uploaded per unit (lets the harness blank a layer and put it back). */
  texSrc: (TexImageSource | null)[] = [null, null];

  setTexture(unit: 0 | 1, source: TexImageSource | null): void {
    this.texSrc[unit] = source;
    const gl = this.gl;
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, this.tex[unit]);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (source) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    this.dirty = true;
  }

  invalidate(): void {
    this.dirty = true;
  }

  render(time = 0): boolean {
    if (!this.poll()) return false;
    const gl = this.gl;
    const L = this.loc;
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(this.prog);
    gl.uniform2f(L.uRes, this.cssW, this.cssH);
    gl.uniform1f(L.uDpr, this.dpr);
    gl.uniform1f(L.uTime, time / 1000);
    const n = Math.min(this.shapes.length, this.maxShapes);
    gl.uniform1f(L.uCount, n);
    gl.uniform1f(L.uLevels, this.levels);
    const [a, b, c, d, e, f, g] = this.arr;
    for (let i = 0; i < n; i++) {
      const s = this.shapes[i];
      const k = i * 4;
      const r = Math.min(s.r, s.w / 2, s.h / 2);
      a[k] = s.x; a[k + 1] = s.y; a[k + 2] = s.w / 2; a[k + 3] = s.h / 2;
      b[k] = r; b[k + 1] = s.angle; b[k + 2] = s.level; b[k + 3] = s.lift;
      c[k] = s.depth; c[k + 1] = s.ior; c[k + 2] = Math.min(s.rim, r); c[k + 3] = s.mag;
      d[k] = s.frost; d[k + 1] = s.disp; d[k + 2] = s.hl; d[k + 3] = s.glow;
      e[k] = s.tint[0]; e[k + 1] = s.tint[1]; e[k + 2] = s.tint[2]; e[k + 3] = s.tintAmt;
      f[k] = s.shadow; f[k + 1] = s.focus; f[k + 2] = s.hlOff; f[k + 3] = s.fill;
      g[k] = s.alpha; g[k + 1] = s.stretch; g[k + 2] = s.tag; g[k + 3] = 0;
    }
    gl.uniform4fv(L.uA, a);
    gl.uniform4fv(L.uB, b);
    gl.uniform4fv(L.uC, c);
    gl.uniform4fv(L.uD, d);
    gl.uniform4fv(L.uE, e);
    gl.uniform4fv(L.uF, f);
    gl.uniform4fv(L.uG, g);
    const m = this.merges;
    gl.uniform4fv(L.uMerge, new Float32Array([m[0][0], m[0][1], m[0][2], 0, m[1][0], m[1][1], m[1][2], 0]));
    gl.uniform4f(L.uLight, this.light.x, this.light.y, 0, this.light.strength);
    gl.uniform4f(L.uQual, this.dispersion ? 1 : 0, this.glassOn ? 1 : 0, 0, this.debug);
    const ba = this.blobArr;
    ba.fill(0);
    for (let i = 0; i < Math.min(4, this.blobs.length); i++) {
      const bl = this.blobs[i];
      ba[i * 4] = bl.x; ba[i * 4 + 1] = bl.y; ba[i * 4 + 2] = bl.r; ba[i * 4 + 3] = bl.c;
    }
    gl.uniform4fv(L.uBlobs, ba);
    gl.uniform4f(L.uWorld, this.world.blob, this.world.grid, this.world.gridAlpha, this.world.text);
    gl.uniform4f(L.uGridOff, this.gridOff[0], this.gridOff[1], 0, 0);
    gl.uniform4fv(L.uS, this.params);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    this.dirty = false;
    return true;
  }

  /** Render and read back device pixels (RGBA, top row first). Test harness only. */
  /**
   * Read the rendered frame back (harness only). With `rect` (CSS px) only that region is read;
   * the result is then a w × h image whose origin is the rect's corner, reported in `ox, oy`.
   */
  read(opts: { glass?: boolean; debug?: number; disp?: boolean; rect?: { x: number; y: number; w: number; h: number } } = {}): { w: number; h: number; dpr: number; data: Uint8Array; ox: number; oy: number } {
    const prevG = this.glassOn;
    const prevD = this.debug;
    const prevX = this.dispersion;
    if (opts.glass !== undefined) this.glassOn = opts.glass;
    if (opts.debug !== undefined) this.debug = opts.debug;
    if (opts.disp !== undefined) this.dispersion = opts.disp;
    this.render();
    const gl = this.gl;
    const W = this.canvas.width;
    const H = this.canvas.height;
    let x0 = 0;
    let y0 = 0;
    let w = W;
    let h = H;
    if (opts.rect) {
      x0 = Math.max(0, Math.floor(opts.rect.x * this.dpr));
      y0 = Math.max(0, Math.floor(opts.rect.y * this.dpr));
      w = Math.max(1, Math.min(W - x0, Math.ceil(opts.rect.w * this.dpr)));
      h = Math.max(1, Math.min(H - y0, Math.ceil(opts.rect.h * this.dpr)));
    }
    const raw = new Uint8Array(w * h * 4);
    gl.readPixels(x0, H - y0 - h, w, h, gl.RGBA, gl.UNSIGNED_BYTE, raw);
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) data.set(raw.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4);
    this.glassOn = prevG;
    this.debug = prevD;
    this.dispersion = prevX;
    this.render();
    return { w, h, dpr: this.dpr, data, ox: x0 / this.dpr, oy: y0 / this.dpr };
  }

  dispose(): void {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
}
