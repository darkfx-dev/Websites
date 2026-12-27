// Turns raw Meshy GLBs into small web GLBs and works out physics colliders.
// usage: node tools/models.mjs <folder with hand.glb, sneaker.glb, ...>
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { weld, dedup, prune, normals, center, transformMesh } from '@gltf-transform/functions';
import sharp from 'sharp';
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';
import { retouch } from './retouch.mjs';
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { deflateRawSync } from 'node:zlib';

const src = process.argv[2];
const only = process.argv[3];
const names = ['hand', 'sneaker', 'artichoke', 'mountain', 'phone'].filter((n) => !only || only === n);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const file = 'src/data/colliders.json';
const colliders = existsSync(file) ? JSON.parse(readFileSync(file)) : {};

// Largest spheres that fit inside the mesh, picked greedily. Cheap and stable for a pile of objects.
function packSpheres(pos, idx, count = 9) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.computeBoundingBox();
  const bvh = new MeshBVH(g);
  const b = g.boundingBox, s = b.getSize(new THREE.Vector3());
  const ray = new THREE.Ray(), dir = new THREE.Vector3(0.36, 0.84, 0.41).normalize();
  const cand = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 9000; i++) {
    const p = new THREE.Vector3(b.min.x + rnd() * s.x, b.min.y + rnd() * s.y, b.min.z + rnd() * s.z);
    ray.origin.copy(p); ray.direction.copy(dir);
    const hits = bvh.raycast(ray, THREE.DoubleSide);
    if (hits.length % 2 === 0) continue;
    cand.push([p, bvh.closestPointToPoint(p).distance]);
  }
  cand.sort((a, c) => c[1] - a[1]);
  const out = [];
  for (const [p, r] of cand) {
    if (out.length >= count) break;
    if (out.every(([q, qr]) => p.distanceTo(q) > qr * 0.75 + r * 0.35)) out.push([p, r]);
  }
  return out.map(([p, r]) => [p.x, p.y, p.z, r].map((v) => +v.toFixed(4)));
}

const FULL = { hand: 13000, sneaker: 15000, artichoke: 13000, mountain: 13000, phone: 15000 };

// Compact mesh: vertices in the order triangles first use them, every channel stored as the
// difference to the one before, bytes split into planes, then deflated and written as base64
// text (some hosts refuse to serve .glb or .bin). src/world/load.js reverses it.
function pack(P, N, U, I) {
  const map = new Map(), order = [];
  const idx = Array.from(I, (v) => { let k = map.get(v); if (k === undefined) { k = order.length; map.set(v, k); order.push(v); } return k; });
  const nv = order.length, zig = (v) => { v = (v << 16) >> 16; return ((v << 1) ^ (v >> 15)) & 0xffff; };
  if (nv > 65535) throw new Error('too many vertices for 16-bit indices');
  const lo = [0, 1, 2].map((k) => Math.min(...order.map((v) => P[v * 3 + k]))), size = [0, 1, 2].map((k) => Math.max(...order.map((v) => P[v * 3 + k])) - lo[k]);
  const chans = [0, 1, 2].map((k) => order.map((v) => Math.round(((P[v * 3 + k] - lo[k]) / size[k]) * 16383)));
  const oct = order.map((v) => { let [x, y, z] = [N[v * 3], N[v * 3 + 1], N[v * 3 + 2]]; const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; x /= l; y /= l; if (z < 0) [x, y] = [(1 - Math.abs(y)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (y < 0 ? -1 : 1)]; return [x, y].map((q) => Math.round((q * 0.5 + 0.5) * 1023)); });
  chans.push(oct.map((q) => q[0]), oct.map((q) => q[1]));
  if (U) for (const k of [0, 1]) chans.push(order.map((v) => Math.round(Math.min(1, Math.max(0, U[v * 2 + k])) * 4095)));
  // indices as the distance back from the newest vertex: mostly tiny numbers
  let top = 0; const back = idx.map((v) => { const d = top - v; if (v === top) top++; return d; });
  const planes = [...chans.map((c) => c.map((v, i) => zig(v - (i ? c[i - 1] : 0)))), back].flatMap((c) => [Uint8Array.from(c, (v) => v & 255), Uint8Array.from(c, (v) => v >> 8)]);
  const head = Buffer.alloc(36); [nv, idx.length, U ? 1 : 0].forEach((v, i) => head.writeUInt32LE(v, i * 4)); [...lo, ...size].forEach((v, i) => head.writeFloatLE(v, 12 + i * 4));
  return deflateRawSync(Buffer.concat([head, ...planes]), { level: 9 }).toString('base64');
}

for (const n of names) {
  const f = `${src}/${n}.glb`;
  if (!existsSync(f)) { console.log('skip', n); continue; }
  const doc = await io.read(f);
  await doc.transform(dedup(), weld(), center({ pivot: 'center' }));
  const root = doc.getRoot();
  // bake node transforms, then scale the longest side to 1
  let max = 0;
  for (const node of root.listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    transformMesh(mesh, node.getWorldMatrix());
    node.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    for (let p = node.getParentNode(); p; p = p.getParentNode()) p.setMatrix([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
    for (const prim of mesh.listPrimitives()) {
      const a = prim.getAttribute('POSITION'), lo = a.getMin([]), hi = a.getMax([]);
      max = Math.max(max, ...hi.map((v, i) => v - lo[i]));
    }
  }
  const k = 1 / max;
  for (const mesh of root.listMeshes()) transformMesh(mesh, [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0, 0, 0, 0, 1]);
  if (root.listMeshes().some((m) => m.listPrimitives().some((p) => !p.getAttribute('NORMAL')))) await doc.transform(normals(), weld());
  const prim = root.listMeshes()[0].listPrimitives()[0];
  colliders[n] = packSpheres(new Float32Array(prim.getAttribute('POSITION').getArray()), new Uint32Array(prim.getIndices().getArray()));
  // keep base colour only; roughness and light response come from the site's clay material
  for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) p.setAttribute('TANGENT', null);
  for (const m of root.listMaterials()) m.setNormalTexture(null).setMetallicRoughnessTexture(null).setOcclusionTexture(null).setEmissiveTexture(null);
  if (!root.listTextures().length || !root.listMaterials().some((m) => m.getBaseColorTexture()))
    for (const mesh of root.listMeshes()) for (const p of mesh.listPrimitives()) { p.setAttribute('TEXCOORD_0', null); p.setMaterial(null); }
  const base = root.listMaterials()[0]?.getBaseColorTexture();
  if (base) console.log(n, 'retouched texels', await retouch(n, prim, base));
  await doc.transform(prune({ keepAttributes: false }));
  const P = new Float32Array(prim.getAttribute('POSITION').getArray()), N = new Float32Array(prim.getAttribute('NORMAL').getArray()), U = prim.getAttribute('TEXCOORD_0') && new Float32Array(prim.getAttribute('TEXCOORD_0').getArray());
  const I = new Uint32Array(prim.getIndices().getArray());
  await MeshoptSimplifier.ready;
  // full for desktop, small for phones
  const note = [['', FULL[n] ?? 12000, 76, 1024], ['.s', 5200, 72, 512]].map(([tag, tris]) => {
    const w = U ? 5 : 3, A = new Float32Array((P.length / 3) * w);
    for (let i = 0; i < P.length / 3; i++) { for (let k = 0; k < 3; k++) A[i * w + k] = N[i * 3 + k]; if (U) { A[i * w + 3] = U[i * 2]; A[i * w + 4] = U[i * 2 + 1]; } }
    const [idx] = MeshoptSimplifier.simplifyWithAttributes(I, P, 3, A, w, U ? [0.35, 0.35, 0.35, 1.5, 1.5] : [0.35, 0.35, 0.35], null, tris * 3, 0.05, []);
    const text = pack(P, N, U, idx); writeFileSync(`public/models/${n}${tag}.txt`, text);
    return `${idx.length / 3} tris ${(text.length / 1024).toFixed(0)}KB`;
  });
  if (base) for (const [tag, size, q] of [['', 1024, 74], ['.s', 512, 72]]) await sharp(Buffer.from(base.getImage())).resize(size, size).webp({ quality: q, effort: 6 }).toFile(`public/models/${n}${tag}.webp`);
  console.log(n, note.join(' | '));
}
writeFileSync(file, JSON.stringify(colliders));
