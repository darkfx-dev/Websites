import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { C, clay, metal } from './materials.js';
import { RoundedBoxGeometry, gearShape, puffy, roundRect, shadow, turned } from './shapes.js';

const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };

// Instances sorted into bundles by `key`, so a bundle that is off screen costs nothing.
export function bundles(geo, mat, items, key, place, grow = 0) {
  const by = new Map(), g = new THREE.Group();
  items.forEach((it, i) => { const k = key(it); by.has(k) || by.set(k, []); by.get(k).push([it, i]); });
  for (const set of by.values()) { const m = new THREE.InstancedMesh(geo, mat, set.length); set.forEach(([it, i], j) => place(m, j, it, i)); m.computeBoundingSphere(); m.boundingSphere.radius += grow; g.add(m); }
  return g;
}

// A model from Meshy, dressed in the site's clay. Longest side = size.
export function model(ctx, name, { env, size = 1, color = '#ffffff', envI = 1 } = {}) {
  const a = ctx.assets[name];
  const m = mesh(a.geo, clay(a.map ? '#ffffff' : color, { env, envI, map: a.map, rim: 0.12, coat: 0.3 }));
  m.scale.setScalar(size);
  const g = new THREE.Group();
  g.add(m);
  return shadow(g);
}

// Ghost: one swept surface with a wavy hem, so it reads as a single squashed lump of clay.
export function ghost(env, size = 1) {
  const nu = 72, nv = 48, pos = [], idx = [];
  const prof = (v) => (v < 0.45 ? Math.sin((v / 0.45) * Math.PI * 0.5) ** 0.62 * 0.36 : 0.36 + (v - 0.45) * 0.13 + Math.max(0, v - 0.8) * 0.18);
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const v = j / nv, a = (i / nu) * Math.PI * 2, hem = Math.max(0, (v - 0.55) / 0.45) ** 2;
    const r = Math.max(0.0001, prof(v) * (1 + hem * 0.13 * Math.cos(a * 6)));
    pos.push(Math.cos(a) * r, 0.5 - v * 0.98 + hem * 0.055 * Math.cos(a * 6 + 0.4), Math.sin(a) * r * 0.86);
  }
  const under = pos.length / 3;
  pos.push(0, -0.36, 0);
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
    const a = j * (nu + 1) + i, b = a + nu + 1;
    idx.push(a, a + 1, b, b, a + 1, b + 1);
  }
  for (let i = 0; i < nu; i++) { const a = nv * (nu + 1) + i; idx.push(a, a + 1, under); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx); g.computeVertexNormals();
  const n = g.attributes.normal; // weld the seam's shading
  for (let j = 0; j <= nv; j++) { const a = j * (nu + 1), b = a + nu; const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize(); n.setXYZ(a, v.x, v.y, v.z); n.setXYZ(b, v.x, v.y, v.z); }
  const o = new THREE.Group(), white = clay(C.white, { env, dent: 0.5, scale: 5, rim: 0.2 }), ink = clay('#0d0e14', { env, coat: 1, roughness: 0.3 }), blue = clay(C.cobalt, { env });
  const s = new THREE.SphereGeometry(1, 24, 18);
  o.add(mesh(g, white));
  for (const k of [-1, 1]) {
    const eye = mesh(s, ink, k * 0.125, 0.2, 0.262); eye.scale.set(0.052, 0.078, 0.04); eye.rotation.y = k * 0.35; o.add(eye);
    const cheek = mesh(s, blue, k * 0.225, 0.075, 0.262); cheek.scale.set(0.045, 0.03, 0.02); cheek.rotation.y = k * 0.75; o.add(cheek);
    const arm = mesh(new THREE.CapsuleGeometry(0.075, 0.13, 8, 20), white, k * 0.385, -0.02, 0.11); arm.rotation.set(0.7, 0, k * 0.85); o.add(arm);
  }
  const mouth = mesh(s, ink, 0, 0.06, 0.298); mouth.scale.set(0.045, 0.055, 0.03); o.add(mouth);
  o.scale.setScalar(size);
  const w = new THREE.Group(); w.add(o);
  return shadow(w);
}

export function cursor(env, size = 1, fill = C.white, edge = C.cobalt) {
  const P = [[-0.3, 0.5], [-0.3, -0.36], [-0.1, -0.18], [0.03, -0.5], [0.17, -0.44], [0.045, -0.125], [0.33, -0.125]];
  const s = new THREE.Shape(P.map((p) => new THREE.Vector2(...p)));
  const o = new THREE.Group();
  const back = mesh(puffy(s, 0.13, 0.07, { size: 0.1, seg: 8 }), clay(edge, { env, dent: 0.4, scale: 5 }), 0, 0, -0.09);
  const front = mesh(puffy(s, 0.12, 0.055, { size: 0.035, offset: -0.015, seg: 8 }), clay(fill, { env, dent: 0.4, scale: 5, rim: 0.1 }), 0, 0, 0.04);
  o.add(back, front); o.scale.setScalar(size * 0.95);
  const w = new THREE.Group(); w.add(o);
  return shadow(w);
}

// A slab of liquid glass with coloured clay behind it, so the bend is obvious as it turns.
export function glassPiece(ctx, env, size = 1) {
  const o = new THREE.Group();
  const real = !ctx.low;
  const glass = new THREE.MeshPhysicalMaterial(real
    ? { color: '#ffffff', roughness: 0.04, metalness: 0, transmission: 1, thickness: 0.55, ior: 1.42, dispersion: 4, attenuationColor: '#8fb0ff', attenuationDistance: 2.6, envMap: env, envMapIntensity: 1.1, clearcoat: 1, clearcoatRoughness: 0.03 }
    : { color: '#e4ecff', roughness: 0.04, metalness: 0, transparent: true, opacity: 0.2, envMap: env, envMapIntensity: 1.7, clearcoat: 1, clearcoatRoughness: 0.03 });
  // phones: no refraction pass, so let the edges turn solid and bright the way thick glass does
  if (!real) glass.onBeforeCompile = (s) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'float fr=pow(1.-saturate(dot(normal,normalize(vViewPosition))),1.7); outgoingLight+=vec3(.55,.7,1.)*fr*.75; diffuseColor.a=mix(.13,.96,fr);\n#include <opaque_fragment>'); };
  const slab = mesh(puffy(roundRect(0.92, 0.5, 0.249), 0.05, 0.1, { size: 0.09, offset: -0.09, seg: 14, curve: 40 }), glass, 0, 0, 0.12);
  slab.geometry.computeVertexNormals();
  const drop = mesh(new THREE.SphereGeometry(0.17, 48, 32), glass, 0.36, 0.33, 0.2); drop.scale.z = 0.7;
  const ball = mesh(new THREE.SphereGeometry(0.19, 40, 28), clay(C.cobalt, { env }), -0.2, 0.04, -0.2);
  const ring = mesh(new THREE.TorusGeometry(0.15, 0.06, 20, 48), clay(C.white, { env }), 0.19, -0.03, -0.2); ring.rotation.set(0.4, 0.5, 0);
  const bar = mesh(new RoundedBoxGeometry(0.62, 0.09, 0.09, 5, 0.045), clay('#0f1118', { env, coat: 1 }), 0.02, -0.26, -0.22);
  o.add(ball, ring, bar, slab, drop);
  shadow(o); slab.castShadow = drop.castShadow = false;
  o.scale.setScalar(size);
  const w = new THREE.Group(); w.add(o);
  return w;
}

export const prims = {
  cube: (env, c = C.white) => mesh(new RoundedBoxGeometry(0.8, 0.8, 0.8, 7, 0.17), clay(c, { env, dent: 0.7, scale: 3 })),
  ball: (env, c = C.cobalt) => mesh(new THREE.SphereGeometry(0.45, 48, 32), clay(c, { env, dent: 0.7, scale: 3 })),
  donut: (env, c = C.white) => mesh(new THREE.TorusGeometry(0.33, 0.17, 28, 64), clay(c, { env, dent: 0.6, scale: 4 })),
  pill: (env, c = C.cobalt) => mesh(new THREE.CapsuleGeometry(0.24, 0.5, 14, 36), clay(c, { env, dent: 0.6, scale: 4 })),
  cone: (env, c = C.sky) => mesh(turned([[0, -0.4], [0.42, -0.4, 0.1], [0.06, 0.42, 0.06], [0, 0.44]], { seg: 56, n: 8 }).rotateX(-Math.PI / 2), clay(c, { env, dent: 0.6, scale: 4 })),
  gear: (env, c = C.cobalt) => mesh(puffy(gearShape(9, 0.3, 0.42, 0.13), 0.14, 0.05, { size: 0.045, seg: 5 }).translate(0, 0, -0.07), clay(c, { env, dent: 0.4, scale: 4 })),
};

export function star(env, c = C.white, size = 1) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 + Math.PI / 2, r = i % 2 ? 0.24 : 0.44; s[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r); }
  s.closePath();
  return mesh(puffy(s, 0.1, 0.1, { size: 0.07, seg: 8 }).translate(0, 0, -0.05).scale(size, size, size), clay(c, { env, dent: 0.5, scale: 4 }));
}

// One small sculpture per process step.
export function token(id, env) {
  const o = new THREE.Group(), add = (m, x, y, z, s = 1, r) => { m.position.set(x, y, z); m.scale.multiplyScalar(s); if (r) m.rotation.set(...r); o.add(m); return m; };
  if (id === 'shape') {
    add(prims.cube(env, C.white), -0.42, -0.3, 0, 0.95, [0, 0.5, 0]);
    add(prims.ball(env, C.sky), 0.45, -0.28, 0.12, 0.95);
    o.userData.live = add(prims.cone(env, C.cobalt), 0.02, 0.5, 0.05, 1.05);
  }
  if (id === 'light') {
    const bulb = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#dfe8ff', emissiveIntensity: 0.6, roughness: 0.4 });
    add(mesh(turned([[0, -0.36], [0.2, -0.36, 0.05], [0.24, -0.1, 0.16], [0.55, 0.32, 0.36], [0.36, 0.86, 0.3], [0, 0.88]], { seg: 64, n: 14 }).rotateX(-Math.PI / 2), bulb), 0, 0, 0);
    for (let i = 0; i < 3; i++) add(mesh(new THREE.TorusGeometry(0.19 - i * 0.012, 0.055, 16, 40), clay(i % 2 ? C.white : C.sky, { env })), 0, -0.42 - i * 0.1, 0, 1, [Math.PI / 2, 0.08, 0]);
    add(prims.ball(env, '#0d0e14'), 0, -0.74, 0, 0.26);
    o.userData.bulb = bulb;
  }
  if (id === 'move') {
    class Coil extends THREE.Curve { getPoint(t, v = new THREE.Vector3()) { const a = t * Math.PI * 2 * 4.5; return v.set(Math.cos(a) * 0.36, (t - 0.5) * 1.1, Math.sin(a) * 0.36); } }
    const spring = mesh(new THREE.TubeGeometry(new Coil(), 190, 0.085, 16), clay(C.sky, { env })); spring.position.y = -0.15;
    const top = prims.ball(env, C.white), base = mesh(turned([[0, -0.08], [0.55, -0.08], [0.55, 0.08], [0, 0.08]], { r: 0.07, seg: 64 }).rotateX(-Math.PI / 2), clay('#0f1118', { env, coat: 1 }));
    base.position.y = -0.76;
    o.add(spring, top, base); o.userData.spring = spring; o.userData.top = top;
  }
  if (id === 'build') {
    const br = (k) => {
      const g = new THREE.Group(), m = clay(C.white, { env, dent: 0.4, scale: 4 });
      for (const s of [-1, 1]) { const c = mesh(new THREE.CapsuleGeometry(0.115, 0.5, 10, 24), m, 0, s * 0.235, 0); c.rotation.z = s * k * 0.62; g.add(c); }
      g.position.x = k * 0.66; return g;
    };
    const slash = mesh(new THREE.CapsuleGeometry(0.115, 0.86, 10, 24), clay(C.sky, { env }), 0, 0, 0); slash.rotation.z = -0.3;
    const g1 = prims.gear(env, '#0f1118'); g1.position.set(0.55, -0.55, -0.35); g1.scale.setScalar(1.1);
    o.add(br(1), br(-1), slash, g1); o.userData.gear = g1;
  }
  return shadow(o);
}

export function marbleMesh(env) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256;
  const x = c.getContext('2d');
  x.fillStyle = '#1746f5'; x.fillRect(0, 0, 512, 256);
  for (const [col, w, a, ph] of [['#ffffff', 26, 34, 0], ['#9dbbff', 9, 34, 0.55], ['#0a1450', 14, 26, 2.4]]) {
    x.strokeStyle = col; x.lineWidth = w; x.beginPath();
    for (let i = -10; i <= 522; i += 4) x.lineTo(i, 128 + Math.sin((i / 512) * Math.PI * 4 + ph) * a + (ph ? 30 : 0));
    x.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  const m = mesh(new THREE.SphereGeometry(1, 48, 32), new THREE.MeshPhysicalMaterial({ map: t, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, envMap: env }));
  m.castShadow = true;
  return m;
}
export { mergeGeometries, metal, mesh };
