export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const inv = (a, b, v) => clamp((v - a) / (b - a));
export const smooth = (t) => t * t * (3 - 2 * t);
export const step = (a, b, v) => smooth(inv(a, b, v));
export const outBack = (t, s = 1.4) => 1 + (s + 1) * (t - 1) ** 3 + s * (t - 1) ** 2;
export const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));
export const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
export const coarse = matchMedia('(pointer: coarse)').matches;

// C1-continuous curve through [t, v0, v1, ...] keys, so the camera never stops dead at a key.
export function track(keys) {
  const n = keys.length, w = keys[0].length - 1;
  const m = keys.map((k, i) => {
    const a = keys[Math.max(0, i - 1)], b = keys[Math.min(n - 1, i + 1)];
    return Array.from({ length: w }, (_, j) => {
      if (i === 0 || i === n - 1) return 0;
      const l = (k[j + 1] - a[j + 1]) / (k[0] - a[0]), r = (b[j + 1] - k[j + 1]) / (b[0] - k[0]);
      return l * r <= 0 ? 0 : (2 * l * r) / (l + r); // harmonic mean: no overshoot
    });
  });
  const out = new Array(w);
  return (t) => {
    if (t <= keys[0][0]) return keys[0].slice(1);
    if (t >= keys[n - 1][0]) return keys[n - 1].slice(1);
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const A = keys[i], B = keys[i + 1], h = B[0] - A[0], u = (t - A[0]) / h, u2 = u * u, u3 = u2 * u;
    for (let j = 0; j < w; j++) {
      out[j] = (2 * u3 - 3 * u2 + 1) * A[j + 1] + (u3 - 2 * u2 + u) * h * m[i][j] + (-2 * u3 + 3 * u2) * B[j + 1] + (u3 - u2) * h * m[i + 1][j];
    }
    return out;
  };
}
