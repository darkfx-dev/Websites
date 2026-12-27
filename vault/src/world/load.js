import * as THREE from 'three';
import { models } from '../content.js';

const TEXTURED = new Set(['sneaker', 'mountain', 'phone']);

function decode(text) {
  const raw = atob(text), b = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  const h = new Uint32Array(b.buffer, 0, 4), f = new Float32Array(b.buffer, 16, 6), [nv, ni, nl, uv] = h;
  let o = 40;
  const q = new Uint16Array(b.buffer, o, nv * 3); o += nv * 6;
  const pos = new Float32Array(nv * 3);
  for (let i = 0; i < pos.length; i++) pos[i] = f[i % 3] + (q[i] / 65535) * f[3 + (i % 3)];
  const nor = new Int8Array(b.buffer, o, nv * 4); o += nv * 4;
  const shared = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(nor, 4), 3, 0, true) };
  if (uv) { shared.uv = new THREE.BufferAttribute(new Uint16Array(b.buffer, o, nv * 2), 2, true); o += nv * 4; }
  const make = (idx) => {
    const g = new THREE.BufferGeometry();
    for (const k in shared) g.setAttribute(k, shared[k]);
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    return g;
  };
  const full = make(new Uint16Array(b.buffer, o, ni)); o += ni * 2;
  return { full, lite: make(new Uint16Array(b.buffer, o, nl)) };
}

export async function loadModels(renderer, onProgress) {
  const base = import.meta.env.BASE_URL + 'models/';
  const got = {}, size = 430e3;
  const report = () => onProgress(Math.min(1, Object.values(got).reduce((a, v) => a + v, 0) / (models.length * size)));
  const out = {};
  await Promise.all(models.map(async (n) => {
    got[n] = 0;
    const res = await fetch(`${base}${n}.txt`);
    if (!res.ok) throw new Error(`${n}: ${res.status}`);
    let text = '';
    if (res.body?.getReader) {
      const rd = res.body.getReader(), dec = new TextDecoder();
      for (;;) { const { done, value } = await rd.read(); if (done) break; text += dec.decode(value, { stream: true }); got[n] = Math.min(size, got[n] + value.length); report(); }
    } else text = await res.text();
    got[n] = size; report();
    out[n] = decode(text.trim());
    if (TEXTURED.has(n)) {
      const t = await new THREE.TextureLoader().loadAsync(`${base}${n}.webp`);
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      out[n].map = t;
    }
  }));
  return out;
}
