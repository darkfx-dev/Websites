// Texture clean-up: paints out lettering the generator invented, and pulls every blue onto one cobalt.
import sharp from 'sharp';

// Regions are spheres in the normalised model (longest side = 1).
// keep(r,g,b,lum) says which texels inside the region are left alone; the rest become `fill`.
const FIX = {
  phone: [
    { c: [0.055, -0.022, 0.225], r: 0.086, fill: [246, 247, 250], keep: () => false },
    { c: [-0.072, -0.013, 0.158], r: 0.03, fill: [236, 238, 243], keep: (r, g, b, l) => l > 0.8 },
    { c: [0.11, -0.139, 0.219], r: 0.03, fill: [236, 238, 243], keep: (r, g, b, l) => l > 0.8 },
  ],
  sneaker: [
    { c: [0.385, 0.158, 0.017], r: 0.075, fill: [18, 19, 23], keep: (r, g, b) => b - r > 60 },
    { c: [0.355, 0.15, 0.085], r: 0.045, fill: [18, 19, 23], keep: (r, g, b) => b - r > 60 },
    { c: [0.355, 0.153, -0.062], r: 0.045, fill: [18, 19, 23], keep: (r, g, b) => b - r > 60 },
    { c: [0.024, 0.223, 0.072], r: 0.05, fill: [30, 66, 200], keep: (r, g, b) => b - r > 90 },
  ],
};

function rgb2hsv(r, g, b) {
  const M = Math.max(r, g, b), m = Math.min(r, g, b), d = M - m;
  let h = 0;
  if (d) h = M === r ? ((g - b) / d) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, M ? d / M : 0, M / 255];
}
function hsv2rgb(h, s, v) {
  const f = (n) => { const k = (n + h / 60) % 6; return 255 * (v - v * s * Math.max(0, Math.min(k, 4 - k, 1))); };
  return [f(5), f(3), f(1)];
}

export async function retouch(name, prim, texture) {
  const { data, info } = await sharp(Buffer.from(texture.getImage())).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H } = info;
  const P = prim.getAttribute('POSITION'), U = prim.getAttribute('TEXCOORD_0'), I = prim.getIndices();
  const p = [], uv = [];
  let painted = 0;
  for (const fix of FIX[name] ?? []) {
    for (let t = 0; t < I.getCount(); t += 3) {
      for (let k = 0; k < 3; k++) { const i = I.getScalar(t + k); p[k] = P.getElement(i, []); uv[k] = U.getElement(i, []); }
      const near = p.some((q) => Math.hypot(q[0] - fix.c[0], q[1] - fix.c[1], q[2] - fix.c[2]) < fix.r + 0.02);
      if (!near) continue;
      const a = uv.map(([u, v]) => [u * W, v * H]);
      const x0 = Math.floor(Math.min(...a.map((q) => q[0]))) - 1, x1 = Math.ceil(Math.max(...a.map((q) => q[0]))) + 1;
      const y0 = Math.floor(Math.min(...a.map((q) => q[1]))) - 1, y1 = Math.ceil(Math.max(...a.map((q) => q[1]))) + 1;
      const det = (a[1][1] - a[2][1]) * (a[0][0] - a[2][0]) + (a[2][0] - a[1][0]) * (a[0][1] - a[2][1]);
      if (!det) continue;
      for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
        const px = x + 0.5, py = y + 0.5;
        const l0 = ((a[1][1] - a[2][1]) * (px - a[2][0]) + (a[2][0] - a[1][0]) * (py - a[2][1])) / det;
        const l1 = ((a[2][1] - a[0][1]) * (px - a[2][0]) + (a[0][0] - a[2][0]) * (py - a[2][1])) / det;
        const l2 = 1 - l0 - l1;
        if (l0 < -0.12 || l1 < -0.12 || l2 < -0.12) continue;
        const q = [0, 1, 2].map((k) => p[0][k] * l0 + p[1][k] * l1 + p[2][k] * l2);
        if (Math.hypot(q[0] - fix.c[0], q[1] - fix.c[1], q[2] - fix.c[2]) > fix.r) continue;
        const o = (y * W + x) * 3, r = data[o], g = data[o + 1], b = data[o + 2];
        if (fix.keep(r, g, b, (r * 0.3 + g * 0.59 + b * 0.11) / 255)) continue;
        data[o] = fix.fill[0]; data[o + 1] = fix.fill[1]; data[o + 2] = fix.fill[2]; painted++;
      }
    }
  }
  for (let o = 0; o < data.length; o += 3) {
    const [h, s, v] = rgb2hsv(data[o], data[o + 1], data[o + 2]);
    if (h < 185 || h > 250 || s < 0.18) continue;
    const k = Math.min(1, (s - 0.18) / 0.25);
    const light = v > 0.72 && s < 0.68; // lake and pale panels stay pale
    const c = hsv2rgb(h + ((light ? 216 : 225) - h) * k, Math.min(0.92, s * (1 + (light ? 0.05 : 0.3) * k)), Math.min(1, v * (1 + 0.16 * k)));
    data[o] = c[0]; data[o + 1] = c[1]; data[o + 2] = c[2];
  }
  texture.setImage(await sharp(data, { raw: { width: W, height: H, channels: 3 } }).png().toBuffer()).setMimeType('image/png');
  return painted;
}
