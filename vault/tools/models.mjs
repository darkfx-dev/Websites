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
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';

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
  // Compact binary, written as base64 text because some hosts refuse to serve .glb/.bin files.
  // header: u32 vertices, indices, liteIndices, hasUV, then f32 min xyz, size xyz
  await doc.transform(prune({ keepAttributes: false }));
  const P = prim.getAttribute('POSITION').getArray(), N = prim.getAttribute('NORMAL').getArray(), U = prim.getAttribute('TEXCOORD_0')?.getArray();
  const I = new Uint32Array(prim.getIndices().getArray()), nv = P.length / 3;
  await MeshoptSimplifier.ready;
  const [lite] = MeshoptSimplifier.simplify(I, new Float32Array(P), 3, 6000 * 3, 0.03, []);
  const lo = [0, 1, 2].map((k) => { let m = 9; for (let i = k; i < P.length; i += 3) m = Math.min(m, P[i]); return m; });
  const size = [0, 1, 2].map((k) => { let m = -9; for (let i = k; i < P.length; i += 3) m = Math.max(m, P[i]); return m - lo[k]; });
  const buf = Buffer.alloc(40 + nv * 6 + nv * 4 + (U ? nv * 4 : 0) + (I.length + lite.length) * 2);
  [nv, I.length, lite.length, U ? 1 : 0].forEach((v, i) => buf.writeUInt32LE(v, i * 4));
  [...lo, ...size].forEach((v, i) => buf.writeFloatLE(v, 16 + i * 4));
  let o = 40;
  for (let i = 0; i < P.length; i++, o += 2) buf.writeUInt16LE(Math.round(((P[i] - lo[i % 3]) / size[i % 3]) * 65535), o);
  for (let i = 0; i < nv; i++, o += 4) for (let k = 0; k < 3; k++) buf.writeInt8(Math.max(-127, Math.min(127, Math.round(N[i * 3 + k] * 127))), o + k);
  if (U) for (let i = 0; i < U.length; i++, o += 2) buf.writeUInt16LE(Math.round(Math.min(1, Math.max(0, U[i])) * 65535), o);
  for (const v of I) { buf.writeUInt16LE(v, o); o += 2; }
  for (const v of lite) { buf.writeUInt16LE(v, o); o += 2; }
  writeFileSync(`public/models/${n}.txt`, buf.toString('base64'));
  if (base) await sharp(Buffer.from(base.getImage())).resize(1024, 1024).webp({ quality: 84 }).toFile(`public/models/${n}.webp`);
  if (nv > 65535) throw new Error('too many vertices for 16-bit indices');
  console.log(n, nv, 'verts', I.length / 3, 'tris', lite.length / 3, 'lite', (statSync(`public/models/${n}.txt`).size / 1024).toFixed(0) + 'KB');
}
writeFileSync(file, JSON.stringify(colliders));
