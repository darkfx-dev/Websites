// Pixel measurements used by the loop. Everything here reads real rendered pixels.
// Bending uses a debug backdrop that encodes its own coordinates, so the measured shift is
// exactly where each screen pixel sampled from. Fringe, halo and highlight use the real image.

import type { GlassScene, Shape } from './scene';

export interface Img {
  w: number;
  h: number;
  dpr: number;
  data: Uint8Array;
}

/** Sampled CSS coordinate per device pixel (NaN outside glass / on AA edge). */
function decode(img: Img): Float32Array {
  const out = new Float32Array(img.w * img.h);
  const d = img.data;
  for (let i = 0; i < out.length; i++) {
    const r = d[i * 4];
    const g = d[i * 4 + 1];
    const b = d[i * 4 + 2];
    out[i] = b > 250 ? r * 16 + (g / 255) * 16 - 8 : NaN;
  }
  return out;
}

export function sdRoundBox(px: number, py: number, s: Shape): number {
  const hw = s.w / 2;
  const hh = s.h / 2;
  const r = Math.min(s.r, hw, hh);
  const wx = Math.abs(px - s.x) - (hw - r);
  const wy = Math.abs(py - s.y) - (hh - r);
  const g = Math.max(wx, wy);
  const qx = Math.max(wx, 0);
  const qy = Math.max(wy, 0);
  return (g > 0 ? Math.hypot(qx, qy) : g) - r;
}

export interface BendReport {
  rimShiftMax: number;
  rimShiftAt2px: number;
  middleWarpMax: number;
  middleRawMax: number;
  fringeGeomRim: number;
  fringeGeomMiddle: number;
}

/** Geometric bending + dispersion from the debug coordinate passes. */
export function measureBend(scene: GlassScene, s: Shape, others: Shape[] = []): BendReport {
  const fx = decode(scene.read({ debug: 1 }));
  const fy = decode(scene.read({ debug: 2 }));
  const fr = decode(scene.read({ debug: 3 }));
  const fb = decode(scene.read({ debug: 4 }));
  const w = scene.canvas.width;
  const h = scene.canvas.height;
  const dpr = scene.dpr;
  const rim = Math.min(s.rim, s.r, s.w / 2, s.h / 2);
  let rimMax = 0;
  let at2 = 0;
  let at2n = 0;
  let midWarp = 0;
  let midRaw = 0;
  let frRim = 0;
  let frMid = 0;
  for (let j = 0; j < h; j += 1) {
    for (let i = 0; i < w; i += 1) {
      const k = j * w + i;
      if (isNaN(fx[k]) || isNaN(fy[k])) continue;
      const px = (i + 0.5) / dpr;
      const py = (j + 0.5) / dpr;
      const d = sdRoundBox(px, py, s);
      const t = -d;
      if (t < 1 / dpr) continue; // skip AA boundary pixel
      if (others.some((o) => sdRoundBox(px, py, o) < 3)) continue; // another shape draws here
      const dx = fx[k] - px;
      const dy = fy[k] - py;
      const shift = Math.hypot(dx, dy);
      if (t <= rim) {
        rimMax = Math.max(rimMax, shift);
        if (Math.abs(t - 2) < 0.5 / dpr + 0.01) {
          at2 += shift;
          at2n++;
        }
        if (!isNaN(fr[k]) && !isNaN(fb[k])) frRim = Math.max(frRim, Math.abs(fr[k] - fb[k]));
      } else if (t > rim * 1.25) {
        const ex = s.x + (px - s.x) / s.mag - px;
        const ey = s.y + (py - s.y) / s.mag - py;
        midWarp = Math.max(midWarp, Math.hypot(dx - ex, dy - ey));
        midRaw = Math.max(midRaw, shift);
        if (!isNaN(fr[k]) && !isNaN(fb[k])) frMid = Math.max(frMid, Math.abs(fr[k] - fb[k]));
      }
    }
  }
  return {
    rimShiftMax: rimMax,
    rimShiftAt2px: at2n ? at2 / at2n : 0,
    middleWarpMax: midWarp,
    middleRawMax: midRaw,
    fringeGeomRim: frRim,
    fringeGeomMiddle: frMid,
  };
}

/**
 * Image-space fringe: width of the coloured bands (red-leading and blue-leading) that a
 * high-contrast edge produces, along scanlines, inside the rim vs in the middle. A band pixel has
 * |R - B| > 48 (out of 255). Width = run length in CSS px; reported as the 90th percentile.
 */
export function measureFringeImage(on: Img, s: Shape, rows: number[], cols: number[] = [], ref?: Img): { rim: number; middle: number; samples: number } {
  const rim = Math.min(s.rim, s.r, s.w / 2, s.h / 2);
  const dpr = on.dpr;
  const rimRuns: number[] = [];
  const midRuns: number[] = [];
  // A run is only a fringe *width* when the scan crosses the rim, not when it runs along it,
  // so rows count where the rim normal is mostly horizontal and columns where it is vertical.
  const scan = (fixed: number, horizontal: boolean) => {
    const n = horizontal ? on.w : on.h;
    const f = Math.round(fixed * dpr);
    if (f < 0 || f >= (horizontal ? on.h : on.w)) return;
    let run = 0;
    let runT = 0;
    let across = true;
    for (let i = 0; i < n; i++) {
      const k = (horizontal ? f * on.w + i : i * on.w + f) * 4;
      const v = (i + 0.5) / dpr;
      const px = horizontal ? v : fixed;
      const py = horizontal ? fixed : v;
      const t = -sdRoundBox(px, py, s);
      // With a no-dispersion reference, only colour the split itself adds counts, so a blue
      // backdrop seen through the glass is not mistaken for a rainbow band.
      const split = ref ? (on.data[k] - on.data[k + 2]) - (ref.data[k] - ref.data[k + 2]) : on.data[k] - on.data[k + 2];
      const col = t > 0.75 && Math.abs(split) > 48;
      if (col) {
        if (run === 0) {
          const gx = sdRoundBox(px + 0.5, py, s) - sdRoundBox(px - 0.5, py, s);
          const gy = sdRoundBox(px, py + 0.5, s) - sdRoundBox(px, py - 0.5, s);
          const g = Math.hypot(gx, gy) || 1;
          across = Math.abs(horizontal ? gx : gy) / g > 0.7;
        }
        run++;
        runT = t;
      }
      if ((!col || i === n - 1) && run > 0) {
        const wpx = run / dpr;
        if (runT <= rim + 1) {
          if (across) rimRuns.push(wpx);
        } else if (runT > rim * 1.25) midRuns.push(wpx);
        run = 0;
      }
    }
  };
  for (const yy of rows) scan(yy, true);
  for (const xx of cols) scan(xx, false);
  const pct = (a: number[], q: number) => (a.length ? [...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * q))] : 0);
  return { rim: pct(rimRuns, 0.9), middle: pct(midRuns, 0.9), samples: rimRuns.length };
}

/** Brightening outside the boundary that is not there without glass = halo / ghost edge. */
export function measureHalo(on: Img, off: Img, s: Shape, others: Shape[] = []): { maxBrighten: number; maxDarken: number } {
  let maxB = 0;
  let maxD = 0;
  for (let j = 0; j < on.h; j++) {
    for (let i = 0; i < on.w; i++) {
      const px = (i + 0.5) / on.dpr;
      const py = (j + 0.5) / on.dpr;
      const d = sdRoundBox(px, py, s);
      if (d < 1.5 || d > 14) continue;
      // Pixels on or next to a neighbouring piece of glass belong to that glass, not this halo.
      if (others.some((o) => sdRoundBox(px, py, o) < 3)) continue;
      const k = (j * on.w + i) * 4;
      const lo = 0.2126 * on.data[k] + 0.7152 * on.data[k + 1] + 0.0722 * on.data[k + 2];
      const lf = 0.2126 * off.data[k] + 0.7152 * off.data[k + 1] + 0.0722 * off.data[k + 2];
      maxB = Math.max(maxB, lo - lf);
      maxD = Math.max(maxD, lf - lo);
    }
  }
  return { maxBrighten: maxB, maxDarken: maxD };
}

/** Mean rim luminance in the arc facing a direction vs the opposite arc. */
export function measureHighlight(on: Img, s: Shape, dir: [number, number]): { lit: number; opposite: number } {
  let lit = 0;
  let ln = 0;
  let opp = 0;
  let on2 = 0;
  const L = Math.hypot(dir[0], dir[1]);
  const lx = dir[0] / L;
  const ly = dir[1] / L;
  for (let j = 0; j < on.h; j++) {
    for (let i = 0; i < on.w; i++) {
      const px = (i + 0.5) / on.dpr;
      const py = (j + 0.5) / on.dpr;
      const t = -sdRoundBox(px, py, s);
      if (t < 0.6 / on.dpr || t > 2.5) continue;
      const vx = px - s.x;
      const vy = py - s.y;
      const vl = Math.hypot(vx, vy) || 1;
      const f = (vx * lx + vy * ly) / vl;
      const k = (j * on.w + i) * 4;
      const l = 0.2126 * on.data[k] + 0.7152 * on.data[k + 1] + 0.0722 * on.data[k + 2];
      if (f > 0.85) {
        lit += l;
        ln++;
      } else if (f < -0.85) {
        opp += l;
        on2++;
      }
    }
  }
  return { lit: ln ? lit / ln : 0, opposite: on2 ? opp / on2 : 0 };
}

export function lumaAt(img: Img, x: number, y: number, r = 2): number {
  let s = 0;
  let n = 0;
  const cx = Math.round(x * img.dpr);
  const cy = Math.round(y * img.dpr);
  const rr = Math.round(r * img.dpr);
  for (let j = cy - rr; j <= cy + rr; j++)
    for (let i = cx - rr; i <= cx + rr; i++) {
      if (i < 0 || j < 0 || i >= img.w || j >= img.h) continue;
      const k = (j * img.w + i) * 4;
      s += 0.2126 * img.data[k] + 0.7152 * img.data[k + 1] + 0.0722 * img.data[k + 2];
      n++;
    }
  return n ? s / n : 0;
}

/** Relative luminance contrast ratio (WCAG) between two sRGB colours (0..255). */
export function contrast(a: number[], b: number[]): number {
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  const L = (c: number[]) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
  const la = L(a);
  const lb = L(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Palette audit: count saturated pixels whose hue is outside the blue..green family. */
export function paletteAudit(img: Img, exclude?: (x: number, y: number) => boolean): { bad: number; total: number; worst: number[] | null } {
  let bad = 0;
  let total = 0;
  let worst: number[] | null = null;
  let worstSat = 0;
  for (let j = 0; j < img.h; j += 2) {
    for (let i = 0; i < img.w; i += 2) {
      if (exclude && exclude(i / img.dpr, j / img.dpr)) continue;
      const k = (j * img.w + i) * 4;
      const r = img.data[k] / 255;
      const g = img.data[k + 1] / 255;
      const b = img.data[k + 2] / 255;
      const mx = Math.max(r, g, b);
      const mn = Math.min(r, g, b);
      total++;
      const sat = mx - mn;
      if (sat < 0.12 || mx < 0.08) continue;
      let hue: number;
      if (mx === r) hue = (60 * ((g - b) / sat) + 360) % 360;
      else if (mx === g) hue = 60 * ((b - r) / sat) + 120;
      else hue = 60 * ((r - g) / sat) + 240;
      if (hue < 95 || hue > 235) {
        bad++;
        if (sat > worstSat) {
          worstSat = sat;
          worst = [i / img.dpr, j / img.dpr, img.data[k], img.data[k + 1], img.data[k + 2]];
        }
      }
    }
  }
  return { bad, total, worst };
}
