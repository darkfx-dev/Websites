import * as THREE from 'three';
import { inflateSync } from 'three/addons/libs/fflate.module.js';

const TEXTURED = new Set(['sneaker', 'mountain', 'phone']);

// Undoes tools/models.mjs: inflate, join the byte planes, add the differences back up.
function decode(text) {
  const raw = atob(text), b = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  const d = inflateSync(b).slice(), [nv, ni, uv] = new Uint32Array(d.buffer, 0, 3), f = new Float32Array(d.buffer, 12, 6);
  let o = 36;
  const plane = (n) => { const lo = o, hi = o + n; o += n * 2; return (i) => d[lo + i] | (d[hi + i] << 8); };
  const chan = () => { const get = plane(nv), out = new Uint16Array(nv); let v = 0; for (let i = 0; i < nv; i++) { const z = get(i); v = (v + ((z >> 1) ^ -(z & 1))) & 0xffff; out[i] = v; } return out; };
  const p = [chan(), chan(), chan()], n = [chan(), chan()], t = uv ? [chan(), chan()] : null;
  const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), tex = t && new Uint16Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = f[k] + (p[k][i] / 16383) * f[3 + k];
    let x = (n[0][i] / 1023) * 2 - 1, y = (n[1][i] / 1023) * 2 - 1; const z = 1 - Math.abs(x) - Math.abs(y), q = Math.max(-z, 0);
    x += x >= 0 ? -q : q; y += y >= 0 ? -q : q; const l = 127 / Math.hypot(x, y, z);
    nor[i * 4] = Math.round(x * l); nor[i * 4 + 1] = Math.round(y * l); nor[i * 4 + 2] = Math.round(z * l);
    if (tex) { tex[i * 2] = (t[0][i] * 65535) / 4095; tex[i * 2 + 1] = (t[1][i] * 65535) / 4095; }
  }
  const back = plane(ni), idx = new Uint16Array(ni); let top = 0;
  for (let i = 0; i < ni; i++) { const v = top - back(i); if (v === top) top++; idx[i] = v; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true));
  if (tex) g.setAttribute('uv', new THREE.BufferAttribute(tex, 2, true));
  g.setIndex(new THREE.BufferAttribute(idx, 1)); g.computeBoundingSphere();
  return g;
}

// Models arrive one at a time. index.html starts the first few downloads before any of this code exists.
export function createAssets(renderer, low) {
  const tag = low ? '.s' : '', boot = window.vaultBoot, out = {}, jobs = {};
  const grab = async (f, kind) => { const early = await boot?.files[f]?.catch(() => null); if (early) return early; const r = await fetch(`./models/${f}`); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r[kind](); };
  const texture = async (n) => {
    const blob = await grab(`${n}${tag}.webp`, 'blob'), url = URL.createObjectURL(blob), t = await new THREE.TextureLoader().loadAsync(url); URL.revokeObjectURL(url);
    t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(low ? 2 : 8, renderer.capabilities.getMaxAnisotropy()); return t;
  };
  const load = (n) => (jobs[n] ??= Promise.all([grab(`${n}${tag}.txt`, 'text').then((s) => decode(s.trim())), TEXTURED.has(n) ? texture(n) : null]).then(([geo, map]) => { out[n] = { geo, map }; }));
  return { out, need: (...names) => Promise.all(names.map(load)) };
}
