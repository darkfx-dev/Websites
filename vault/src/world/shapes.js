import * as THREE from 'three';
import { RoundedBoxGeometry as Box } from 'three/addons/geometries/RoundedBoxGeometry.js';

// Phones get the same shapes with fewer facets.
let k = 1;
export const setDetail = (v) => { k = v; };
const few = (n, least) => Math.max(least, Math.round(n * k));
export class RoundedBoxGeometry extends Box { constructor(w, h, d, s, r) { super(w, h, d, few(s, 2), r); } }

// Rounds the corners of an open polyline, so lathes and sweeps get soft clay edges.
export function roundPoly(pts, r = 0.05, n = 5) {
  const out = [];
  pts.forEach((p, i) => {
    const P = new THREE.Vector2(p[0], p[1]);
    if (i === 0 || i === pts.length - 1) { out.push(P); return; }
    const A = new THREE.Vector2(...pts[i - 1]), B = new THREE.Vector2(...pts[i + 1]);
    const rr = Math.min(p[2] ?? r, P.distanceTo(A) * 0.49, P.distanceTo(B) * 0.49);
    const a = P.clone().add(A.sub(P).setLength(rr)), b = P.clone().add(B.sub(P).setLength(rr));
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      out.push(new THREE.Vector2().addScaledVector(a, (1 - t) ** 2).addScaledVector(P, 2 * t * (1 - t)).addScaledVector(b, t * t));
    }
  });
  return out;
}

// Lathe whose axis is +z. Points are [radius, z].
export function turned(pts, { r = 0.05, seg = 96, n = 5 } = {}) {
  seg = few(seg, Math.min(seg, 28)); n = few(n, 2);
  // make sure the surface faces outwards whichever way round the profile was written
  let area = 0;
  pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; area += p[0] * q[1] - q[0] * p[1]; });
  const g = new THREE.LatheGeometry(roundPoly(area < 0 ? [...pts].reverse() : pts, r, n), seg);
  g.rotateX(Math.PI / 2);
  return g;
}

export function gearShape(teeth, r0, r1, hole = 0) {
  const s = new THREE.Shape(), w = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a = i * w;
    for (const [k, rad] of [[0, r0], [0.22, r0], [0.34, r1], [0.66, r1], [0.78, r0]]) {
      const x = Math.cos(a + k * w) * rad, y = Math.sin(a + k * w) * rad;
      i === 0 && k === 0 ? s.moveTo(x, y) : s.lineTo(x, y);
    }
  }
  s.closePath();
  if (hole) s.holes.push(new THREE.Path().absarc(0, 0, hole, 0, Math.PI * 2, true));
  return s;
}

export function roundRect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r); s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h); s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r); s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
}

export const puffy = (shape, depth, bevel, o = {}) => {
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: o.size ?? bevel, bevelOffset: o.offset ?? 0, bevelSegments: few(o.seg ?? 6, 2), curveSegments: few(o.curve ?? 24, 12) });
  return g;
};

export function tint(geo, color) {
  const c = new THREE.Color(color), n = geo.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}
export const flat = (g) => { const o = g.index ? g.toNonIndexed() : g; o.deleteAttribute('uv'); return o; };
export const shadow = (o, cast = true, receive = true) => { o.traverse((m) => { if (m.isMesh) { m.castShadow = cast; m.receiveShadow = receive; } }); return o; };
