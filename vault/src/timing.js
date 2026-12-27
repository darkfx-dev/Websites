import { clamp, lerp } from './util.js';

// Where things sit on the timeline. Kept free of three.js so the page can build its text
// before the 3D code has arrived.
export const BAYS = 6, bayX = (i) => 6 + i * 7.6, bayT = (i) => 1.15 + i * 0.143;
export const stationT = (i) => 2.24 + i * 0.187;

// Scroll position <-> timeline. A smooth curve through the section starts, so the world never
// changes speed at a join even though the sections have different lengths.
export function timeline(tops) {
  const n = tops.length, rate = [];
  for (let i = 0; i < n - 1; i++) rate.push(1 / Math.max(1, tops[i + 1] - tops[i]));
  const m = tops.map((_, i) => (i === 0 ? rate[0] : i === n - 1 ? rate[n - 2] : (2 * rate[i - 1] * rate[i]) / (rate[i - 1] + rate[i])));
  const yToT = (y) => {
    if (y <= tops[0]) return 0; if (y >= tops[n - 1]) return n - 1;
    let i = 0; while (y >= tops[i + 1]) i++;
    const h = tops[i + 1] - tops[i], u = (y - tops[i]) / h, v = u * u, w = v * u;
    return i + (w - 2 * v + u) * h * m[i] + (3 * v - 2 * w) + (w - v) * h * m[i + 1];
  };
  const tToY = (t) => {
    const k = clamp(t, 0, n - 1), i = Math.min(n - 2, Math.floor(k)); let a = tops[i], b = tops[i + 1];
    for (let j = 0; j < 40 && b - a > 0.01; j++) { const c = (a + b) / 2; if (yToT(c) < k) a = c; else b = c; }
    return lerp(a, b, 0.5);
  };
  return { yToT, tToY };
}
