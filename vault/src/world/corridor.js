import * as THREE from 'three';
import { C, clay, glow, metal } from './materials.js';
import { RoundedBoxGeometry, puffy, roundRect, shadow, turned } from './shapes.js';
import { bundles, cursor, ghost, glassPiece, mesh, model } from './objects.js';
import { BAYS, BAY_Y, END_X, WALL_Z, bayT, bayX, railCurve } from '../layout.js';
import { projects } from '../content.js';
import { clamp, damp, inv, lerp, outBack, smooth, step } from '../util.js';

const mulberry = (a) => () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

function numberPlate(n) {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = '#e9edf5'; x.fillRect(0, 0, 128, 128);
  x.fillStyle = '#0a0b10'; x.font = '700 84px "Host Grotesk", sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(n, 64, 70);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

// Rooms are generators: every `yield` lets the page draw a frame before the next piece is built.
export function* createCorridor(ctx) {
  const { env, low } = ctx, g = new THREE.Group(), D = env.dark, rnd = mulberry(11);
  const chrome = metal('#dfe5f0', 0.18, D, 1.1), steel = metal('#4a5164', 0.3, D, 1.35), dark = metal('#2b303d', 0.36, D, 1.35);
  const back = new THREE.MeshStandardMaterial({ color: '#07080c', roughness: 0.9 });
  const floorM = new THREE.MeshStandardMaterial({ color: '#0c0e15', roughness: 0.3, metalness: 0.55, envMap: D, envMapIntensity: 0.9 });
  const X0 = -9, W = END_X - X0;
  g.add(mesh(new THREE.PlaneGeometry(W, 11.4).rotateX(-Math.PI / 2), floorM, X0 + W / 2, 0, WALL_Z + 3.3));
  g.add(mesh(new THREE.PlaneGeometry(W, 11.4).rotateX(Math.PI / 2), back, X0 + W / 2, 7.4, WALL_Z + 3.3));
  g.add(mesh(new THREE.PlaneGeometry(W, 9), back, X0 + W / 2, 4, WALL_Z - 2.4));

  // Deposit boxes: a grid of rounded drawers, with gaps left for the six that open.
  const cw = 0.95, ch = 0.62, cells = [];
  for (let x = X0 + cw / 2; x < END_X - 0.4; x += cw) for (let y = 0.32; y < 6.8; y += ch) {
    let free = true;
    for (let i = 0; i < BAYS; i++) if (Math.abs(x - bayX(i)) < 2.05 && Math.abs(y - BAY_Y) < 1.95) free = false;
    if (free) cells.push([x, y]);
  }
  const M = new THREE.Matrix4(), Cc = new THREE.Color(), pal = ['#272b38', '#2f3443', '#212530', '#353b4c'];
  cells.forEach((c) => { const k = rnd(); c.push(k > 0.93 ? 0.2 : k > 0.85 ? 0.08 : 0, k > 0.955 ? C.cobalt : k < 0.02 ? '#dfe4ee' : pal[(rnd() * 4) | 0]); });
  const stretch = ([x]) => Math.floor(x / 3.8);
  g.add(
    bundles(new RoundedBoxGeometry(cw - 0.05, ch - 0.05, 0.36, low ? 2 : 3, 0.045), new THREE.MeshStandardMaterial({ roughness: 0.36, metalness: 0.55, envMap: D, envMapIntensity: 1.5 }), cells, stretch, (m, i, [x, y, out, col]) => { m.setMatrixAt(i, M.makeTranslation(x, y, WALL_Z - 0.18 + out)); m.setColorAt(i, Cc.set(col)); }),
    bundles(new THREE.CylinderGeometry(0.052, 0.076, 0.05, low ? 10 : 18).rotateX(Math.PI / 2), chrome, cells, stretch, (m, i, [x, y, out]) => m.setMatrixAt(i, M.makeTranslation(x + 0.27, y, WALL_Z + 0.025 + out))),
    bundles(new THREE.PlaneGeometry(0.26, 0.09), new THREE.MeshStandardMaterial({ color: '#cfd6e4', roughness: 0.6 }), cells, stretch, (m, i, [x, y, out]) => m.setMatrixAt(i, M.makeTranslation(x - 0.16, y + 0.05, WALL_Z + 0.008 + out))),
  );

  yield;

  // The six that open.
  const maker = {
    sneaker: (e) => model(ctx, 'sneaker', { env: e, size: 2.35 }), mountain: (e) => model(ctx, 'mountain', { env: e, size: 2.25 }),
    glass: (e) => glassPiece(ctx, e, 1.95), cursor: (e) => cursor(e, 1.75, C.white, C.cobalt), ghost: (e) => ghost(e, 1.85),
    artichoke: (e) => model(ctx, 'artichoke', { env: e, size: 1.85, color: '#3558ff' }),
  };
  const frameG = (() => { const s = roundRect(3.7, 3.7, 0.42); s.holes.push(roundRect(3.1, 3.1, 0.3)); return puffy(s, 0.16, 0.05, { seg: 4 }); })();
  const doorG = puffy(roundRect(2.98, 2.98, 0.27), 0.14, 0.05, { size: 0.03, seg: 4 }), insetG = puffy(roundRect(2.3, 2.3, 0.2), 0.03, 0.03, { seg: 3 });
  yield;
  const bays = [];
  for (const [i, p] of projects.entries()) {
    const b = new THREE.Group(); b.position.set(bayX(i), BAY_Y, WALL_Z); g.add(b);
    const blue = p.niche === 'cobalt', inner = clay(blue ? C.cobalt : '#dfe4ee', { env: env.white, envI: blue ? 0.8 : 0.62, coat: 0.1, rim: 0.05 });
    b.add(mesh(frameG, steel, 0, 0, -0.02));
    const s = 3.12, d = 1.9;
    for (const [x, y, rx, ry] of [[0, -s / 2, -Math.PI / 2, 0], [0, s / 2, Math.PI / 2, 0]]) { const m = mesh(new THREE.PlaneGeometry(s, d), inner, x, y, -d / 2); m.rotation.set(rx, ry, 0); b.add(m); }
    for (const k of [-1, 1]) { const m = mesh(new THREE.PlaneGeometry(d, s), inner, k * s / 2, 0, -d / 2); m.rotation.y = -k * Math.PI / 2; b.add(m); }
    b.add(mesh(new THREE.PlaneGeometry(s, s), inner, 0, 0, -d));
    const hinge = new THREE.Group(); hinge.position.set(-1.5, 0, 0.12); b.add(hinge);
    hinge.add(mesh(doorG, dark, 1.5, 0, -0.08), mesh(insetG, steel, 1.5, 0, 0.09));
    // the inside of the door: locking bars and a wheel, visible once it swings back
    const inside = new THREE.Group(); inside.position.set(1.5, 0, -0.17); inside.rotation.y = Math.PI; hinge.add(inside);
    inside.add(mesh(insetG, steel, 0, 0, 0));
    for (const y of [-0.8, 0, 0.8]) inside.add(mesh(new THREE.CapsuleGeometry(0.075, 2.5, 8, 20).rotateZ(Math.PI / 2), chrome, 0, y, 0.14));
    inside.add(mesh(new RoundedBoxGeometry(0.34, 2.05, 0.14, 4, 0.06), dark, 0, 0, 0.2), mesh(new THREE.TorusGeometry(0.42, 0.07, 16, 56), clay(C.cobalt, { env: D, envI: 1.2 }), 0, 0, 0.36), mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.22, 28).rotateX(Math.PI / 2), chrome, 0, 0, 0.3));
    const dial = new THREE.Group(); dial.position.set(1.5, 0.12, 0.14); hinge.add(dial);
    dial.add(mesh(turned([[0, 0.24], [0.3, 0.24], [0.36, 0.1], [0.5, 0.06], [0.5, 0], [0, 0]], { r: 0.035, seg: 64 }), chrome), mesh(new RoundedBoxGeometry(0.05, 0.2, 0.02, 2, 0.01), glow(C.cobalt, 1.4), 0, 0.2, 0.25));
    const plate = mesh(new THREE.CircleGeometry(0.19, 40), new THREE.MeshStandardMaterial({ map: numberPlate(i + 1), roughness: 0.5 }), 1.5, -0.78, 0.155); hinge.add(plate);
    const tray = new THREE.Group(); b.add(tray);
    tray.add(mesh(new RoundedBoxGeometry(2.5, 0.1, 1.9, 4, 0.045), blue ? clay('#dfe4ee', { env: env.white, envI: 0.7 }) : clay(C.cobalt, { env: env.white, envI: 0.8 }), 0, -1.32, -0.95));
    tray.add(mesh(turned([[0, -0.1], [0.72, -0.1], [0.72, 0.1], [0, 0.1]], { r: 0.05, seg: 72 }).rotateX(-Math.PI / 2), dark, 0, -1.2, -0.75));
    const obj = maker[p.object](env.white), spinner = new THREE.Group(); spinner.add(obj); spinner.position.set(0, 0, -0.75); tray.add(spinner);
    obj.rotation.y = { sneaker: -0.5, cursor: -0.3, ghost: 0, glass: -0.3 }[p.object] ?? 0;
    const st = { yaw: 0, vy: 0, pitch: 0, vp: 0 };
    ctx.drag.add({ zone: 1, obj: spinner, r: 1.15, mode: 'spin', spin: st, active: () => Math.abs(ctx.t - bayT(i)) < 0.06 });
    shadow(hinge); shadow(tray); if (p.object === 'glass') obj.traverse((m) => { if (m.material?.transmission) m.castShadow = false; });
    bays.push({ b, hinge, dial, tray, spinner, st });
    yield;
  }

  // Rail the marble runs on, with little posts.
  const tube = (off) => {
    const pts = railCurve.getSpacedPoints(220), up = new THREE.Vector3(0, 1, 0), out = [];
    pts.forEach((p, i) => { const q = pts[Math.min(219, i + 1)], o = pts[Math.max(0, i - 1)], d = q.clone().sub(o).normalize(), s = d.cross(up).normalize(); out.push(p.clone().addScaledVector(s, off).add(new THREE.Vector3(0, -0.29, 0))); });
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(out), 320, 0.045, 10);
  };
  const railM = clay(C.white, { env: D, envI: 1.1, coat: 0.6 });
  g.add(mesh(tube(0.17), railM), mesh(tube(-0.17), railM));
  const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.035, 0.05, 1, 14), chrome, 24), tie = new THREE.InstancedMesh(new RoundedBoxGeometry(0.09, 0.06, 0.46, 2, 0.02), chrome, 24);
  for (let i = 0; i < 24; i++) { const p = railCurve.getPointAt(0.008 + (i / 23) * 0.8); post.setMatrixAt(i, M.makeTranslation(p.x, p.y - 0.83, p.z)); tie.setMatrixAt(i, M.makeTranslation(p.x, p.y - 0.35, p.z)); }
  g.add(post, tie);

  yield;
  // Pillars close to the camera give the sideways move its depth.
  for (let i = 0; i <= BAYS; i++) {
    const x = bayX(0) - 3.8 + i * 7.6;
    if (i > 0) g.add(mesh(new RoundedBoxGeometry(0.5, 7.4, 0.5, 4, 0.1), dark, x, 3.7, -5.1), mesh(new RoundedBoxGeometry(0.05, 6.4, 0.03, 2, 0.012), glow('#4a74ff', 1.7), x, 3.7, -4.84));
    g.add(mesh(new RoundedBoxGeometry(5.2, 0.07, 0.16, 2, 0.03), glow('#e8efff', 2.1), bayX(i) , 6.9, -5.4));
  }

  // End wall with a round way through into the shaft.
  const es = new THREE.Shape([[-9, -1], [9, -1], [9, 9], [-9, 9]].map((p) => new THREE.Vector2(...p)));
  es.holes.push(new THREE.Path().absarc(0, BAY_Y, 2.35, 0, Math.PI * 2, true));
  const end = mesh(new THREE.ExtrudeGeometry(es, { depth: 0.4, bevelEnabled: false, curveSegments: 64 }), clay(C.cobalt, { env: env.white, envI: 0.75, coat: 0.2, rim: 0.05 }), END_X, 0, -1.6); end.rotation.y = -Math.PI / 2;
  const ring = mesh(turned([[2.3, -0.65], [2.3, 0.2], [2.45, 0.34], [2.75, 0.34], [2.9, 0.1]], { seg: 128 }), clay(C.white, { env: D })); ring.position.set(END_X - 0.4, BAY_Y, -1.6); ring.rotation.y = -Math.PI / 2;
  const halo = mesh(new THREE.TorusGeometry(2.31, 0.03, 8, 120), glow('#5f86ff', 3)); halo.position.set(END_X - 0.55, BAY_Y, -1.6); halo.rotation.y = -Math.PI / 2;
  g.add(end, ring, halo);
  g.traverse((o) => { if (o.isMesh && !o.castShadow) o.receiveShadow = true; });

  return {
    group: g, range: [0.3, 2.35],
    update(t, dt, time) {
      bays.forEach((v, i) => {
        const T = bayT(i), a = clamp(inv(T - 0.085, T - 0.012, t)), z = inv(T + 0.03, T + 0.085, t), near = Math.abs(t - T) < 0.24;
        v.b.visible = Math.abs(bayX(i) - ctx.camera.position.x) < 13;
        if (!v.b.visible) return;
        v.dial.rotation.z = -smooth(inv(0, 0.4, a)) * 4.4;
        const open = smooth(inv(0.22, 0.8, a)) * (1 - smooth(z) * 0.86);
        v.hinge.rotation.y = -open * 2.5;
        const slide = outBack(inv(0.48, 1, a), 0.9) * (1 - smooth(z));
        v.tray.position.z = slide * 1.85;
        v.spinner.visible = a > 0.12;
        v.st.yaw += v.st.vy * dt; v.st.pitch += v.st.vp * dt;
        if (!v.st.held) { v.st.vy = damp(v.st.vy, 0, 1.6, dt); v.st.vp = damp(v.st.vp, 0, 3, dt); v.st.pitch = damp(v.st.pitch, 0, 1.6, dt); }
        const idle = near ? Math.sin(time * 0.6 + i) * 0.16 : 0;
        v.spinner.rotation.set(v.st.pitch + 0.08, v.st.yaw + idle + (1 - a) * -2.4 + z * 1.6, 0);
        v.spinner.position.y = 0.02 + Math.sin(time * 1.1 + i * 2) * 0.045 * slide;
        v.spinner.scale.setScalar(lerp(0.72, 1, clamp(slide)) * lerp(1, 0.86, ctx.portrait));
      });
    },
  };
}
