import * as THREE from 'three';
import { Font } from 'three/addons/loaders/FontLoader.js';
import { TextGeometry } from 'three/addons/geometries/TextGeometry.js';
import sign from '../data/sign.json';
import { C, clay, glow, metal } from './materials.js';
import { RoundedBoxGeometry, gearShape, puffy, shadow, turned } from './shapes.js';
import { cursor, ghost, mesh, model } from './objects.js';
import { clamp, damp, inv, lerp, outBack, smooth, step } from '../util.js';

const settle = (x) => 1 - (1 - x) ** 3;

export const DOOR = { y: 3.2, r: 2.6 };

export function createDoor(ctx) {
  const { env } = ctx, g = new THREE.Group(), W = env.white;
  const plaster = clay('#e2e7ef', { env: W, envI: 0.68, coat: 0, roughness: 0.85, rim: 0.03 });

  // The wall, its floor and the soft curve between them are one white sheet.
  const ws = new THREE.Shape([[-30, 0], [30, 0], [30, 22], [-30, 22]].map((p) => new THREE.Vector2(...p)));
  ws.holes.push(new THREE.Path().absarc(0, DOOR.y, 2.98, 0, Math.PI * 2, true));
  const wall = mesh(new THREE.ExtrudeGeometry(ws, { depth: 0.5, bevelEnabled: false, curveSegments: 80 }), plaster, 0, 0, -0.5);
  const floor = mesh(new THREE.PlaneGeometry(60, 40).rotateX(-Math.PI / 2), plaster, 0, 0, 20);
  g.add(wall, floor);
  for (const [r, h, w] of [[3.72, 0.1, 0.17], [4.5, 0.075, 0.12], [5.35, 0.055, 0.09]])
    g.add(mesh(turned([[r - w, -0.02], [r - w, h], [r + w, h], [r + w, -0.02]], { r: h * 0.9, seg: 160, n: 8 }), plaster, 0, DOOR.y, 0));

  const text = new TextGeometry('DarkFX', { font: new Font(sign), size: 1.9, depth: 0.2, curveSegments: ctx.low ? 7 : 14, bevelEnabled: true, bevelThickness: 0.09, bevelSize: 0.045, bevelOffset: -0.02, bevelSegments: ctx.low ? 3 : 7 });
  text.computeBoundingBox();
  const tw = text.boundingBox.max.x - text.boundingBox.min.x;
  text.translate(-text.boundingBox.min.x - tw / 2, 0, 0);
  const letters = mesh(text, plaster);
  g.add(letters);
  shadow(g);

  // Collar, throat and the light that leaks out when it opens.
  const blackMetal = metal('#23262f', 0.36, W, 0.9), chrome = metal('#e8ecf4', 0.16, W, 1.15), rubber = clay('#0b0c11', { env: W, envI: 0.35, coat: 0.2, rim: 0.05 });
  const collar = mesh(turned([[2.62, -1.7], [2.62, 0.02], [2.7, 0.16], [2.98, 0.2], [3.2, 0.1], [3.26, -0.05]], { r: 0.06, seg: 160 }), blackMetal, 0, DOOR.y, 0);
  const lip = mesh(new THREE.TorusGeometry(3.08, 0.05, 16, 160), chrome, 0, DOOR.y, 0.175);
  const strip = glow('#5f86ff', 0);
  for (const z of [-0.25, -0.8, -1.35]) g.add(mesh(new THREE.TorusGeometry(2.6, 0.032, 8, 128), strip, 0, DOOR.y, z));
  g.add(collar, lip);
  const studs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.055, 16, 12), chrome, 24), M = new THREE.Matrix4();
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; studs.setMatrixAt(i, M.makeTranslation(Math.cos(a) * 2.86, DOOR.y + Math.sin(a) * 2.86, 0.185)); }
  g.add(studs);

  // The door leaf hangs off a pivot on the right.
  const HX = 3.42, pivot = new THREE.Group(), leaf = new THREE.Group();
  pivot.position.set(HX, DOOR.y, 0.42); leaf.position.set(-HX, 0, -0.42); pivot.add(leaf); g.add(pivot);
  const slab = metal('#1b1d25', 0.42, W, 0.85);
  leaf.add(mesh(turned([[0, 0.3], [1.28, 0.3], [1.36, 0.22], [2.12, 0.22], [2.2, 0.3], [2.5, 0.3], [2.56, 0.2], [2.56, -0.05], [2.5, -0.12], [2.5, -1.0], [2.3, -1.12], [0, -1.12]], { r: 0.035, seg: 160 }), slab));
  leaf.add(mesh(turned([[2.21, 0.28], [2.21, 0.35], [2.47, 0.35], [2.47, 0.28]], { r: 0.03, seg: 160 }), clay(C.cobalt, { env: W, rim: 0.15 })));
  leaf.add(mesh(new THREE.TorusGeometry(1.32, 0.045, 14, 128), chrome, 0, 0, 0.29));
  const backPlate = mesh(turned([[0, -1.12], [1.5, -1.12], [1.5, -1.22], [0, -1.22]], { r: 0.04, seg: 96 }).scale(1, 1, 1), slab); leaf.add(backPlate);
  leaf.add(mesh(turned([[1.62, -1.1], [1.62, -1.2], [1.9, -1.2], [1.9, -1.1]], { r: 0.03, seg: 128 }), clay(C.cobalt, { env: W, rim: 0.15 })), mesh(new THREE.TorusGeometry(1.1, 0.045, 12, 96), chrome, 0, 0, -1.23), mesh(turned([[0, -1.2], [0.5, -1.2], [0.42, -1.42], [0, -1.46]], { r: 0.05, seg: 64 }), chrome));
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; leaf.add(mesh(new THREE.SphereGeometry(0.1, 20, 14), chrome, Math.cos(a) * 2.12, Math.sin(a) * 2.12, -1.11), mesh(new THREE.SphereGeometry(0.07, 16, 12), chrome, Math.cos(a) * 1.35, Math.sin(a) * 1.35, -1.21)); }

  // Bolt works: rods, clamps and bolts move together along the radius.
  const N = 10, bolts = [];
  const rodG = new THREE.CylinderGeometry(0.062, 0.062, 1.2, 20).translate(0, 1.55, 0), boltG = turned([[0, -0.36], [0.15, -0.36], [0.15, 0.36], [0, 0.36]], { r: 0.05, seg: 28 }).rotateX(-Math.PI / 2);
  const clampG = new RoundedBoxGeometry(0.3, 0.24, 0.17, 4, 0.05), headG = new RoundedBoxGeometry(0.2, 0.26, 0.2, 4, 0.05);
  for (let i = 0; i < N; i++) {
    const s = new THREE.Group(), mv = new THREE.Group(); s.rotation.z = (i / N) * Math.PI * 2 + Math.PI / N;
    mv.add(mesh(rodG, chrome, 0, 0, 0.36), mesh(headG, blackMetal, 0, 2.02, 0.35), mesh(boltG, chrome, 0, 2.4, -0.55));
    s.add(mv, mesh(clampG, blackMetal, 0, 1.68, 0.32)); leaf.add(s); bolts.push(mv);
  }
  const gear = mesh(puffy(gearShape(28, 0.9, 1.02, 0.4), 0.06, 0.02, { seg: 2, curve: 40 }), metal('#8f97a8', 0.3, W, 1), 0, 0, 0.33); leaf.add(gear);
  const pinions = [0.6, 2.7, 4.8].map((a) => { const p = mesh(puffy(gearShape(9, 0.15, 0.23, 0.05), 0.05, 0.015, { seg: 2 }), chrome, Math.cos(a) * 1.17, Math.sin(a) * 1.17, 0.34); leaf.add(p); return p; });

  const wheel = new THREE.Group(); wheel.position.z = 0.95; leaf.add(wheel);
  leaf.add(mesh(turned([[0.34, 0.36], [0.26, 0.6], [0.2, 0.95], [0, 0.95]], { seg: 48 }), blackMetal));
  const cob = clay(C.cobalt, { env: W, dent: 0.35, scale: 3, rim: 0.18 });
  wheel.add(mesh(new THREE.TorusGeometry(0.82, 0.115, 24, 96), cob));
  for (let i = 0; i < 5; i++) {
    const s = new THREE.Group(); s.rotation.z = (i / 5) * Math.PI * 2;
    s.add(mesh(new THREE.CylinderGeometry(0.066, 0.088, 1.1, 20).translate(0, 0.6, 0), cob), mesh(new THREE.SphereGeometry(0.15, 28, 20), cob, 0, 1.2, 0)); wheel.add(s);
  }
  wheel.add(mesh(turned([[0, 0.2], [0.24, 0.2], [0.33, 0.06], [0.33, -0.1], [0, -0.1]], { r: 0.06, seg: 56, n: 8 }), clay(C.white, { env: W })));

  for (const y of [-1.25, 1.25]) {
    g.add(mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.62, 36), blackMetal, HX, DOOR.y + y, 0.42));
    for (const k of [-1, 1]) g.add(mesh(new THREE.CylinderGeometry(0.2, 0.27, 0.1, 36), chrome, HX, DOOR.y + y + k * 0.36, 0.42).rotateX(k < 0 ? Math.PI : 0));
    const arm = mesh(new RoundedBoxGeometry(1.5, 0.42, 0.2, 4, 0.08), blackMetal, HX - 0.86, y * 0.94, 0.38); arm.rotation.z = (y > 0 ? 1 : -1) * 0.12; leaf.add(arm);
  }
  shadow(pivot);

  // Loose objects in front of the wall.
  const floaters = [
    { o: model(ctx, 'sneaker', { env: W, size: 1.85 }), at: [0.42, 0.78, 4.0], small: [2.35, 6.0, 1.7], rot: [0.12, -0.55, 0.22], r: 0.85 },
    { o: ghost(W, 1.55), at: [3.35, 6.35, 1.4], small: [2.5, 1.1, 2.4], rot: [0, -0.4, -0.12], r: 0.75 },
    { o: model(ctx, 'artichoke', { env: W, size: 1.25, color: '#3a5cff' }), at: [-3.55, 3.15, 1.5], small: [-2.75, 5.75, 1.4], rot: [0.35, 0.3, 0.35], r: 0.62 },
    { o: cursor(W, 1.05, C.white, C.cobalt), at: [-8.35, 6.6, 0.9], small: [-2.9, 3.35, 1.3], rot: [-0.1, 0.35, 0.05], r: 0.55 },
  ];
  floaters.forEach((f, i) => {
    g.add(f.o); f.tall = new THREE.Vector3(...f.small); f.home = new THREE.Vector3(...f.at); f.o.position.copy(f.home); f.o.rotation.set(...f.rot);
    ctx.drag.add({ zone: 0, obj: f.o, r: f.r, mode: 'throw', home: f.home, rest: new THREE.Euler(...f.rot), bob: i * 1.7, active: () => ctx.t < 0.5 });
  });

  // Turning the wheel by hand unlocks it.
  let turn = 0, vel = 0, manual = 0;
  ctx.drag.add({
    zone: 0, r: 1.25, mode: 'dial', center: () => wheel.getWorldPosition(new THREE.Vector3()), active: () => ctx.t < 0.2,
    onTurn: (d) => { manual += d; vel = d * 60; ctx.sound?.tick(); if (Math.abs(manual) > Math.PI * 1.6) { manual = 0; ctx.go('open'); } },
  });

  // Hand, mirrored so the arm comes in from the left.
  const hand = new THREE.Group(), hm = model(ctx, 'hand', { env: W, size: 3.1, color: '#eceff6', envI: 0.75 });
  hm.scale.x = -1; hand.add(hm); g.add(hand);
  const palm = new THREE.Vector3(-0.1, 0.1, 0.42);
  ctx.palm = (v) => { hand.updateWorldMatrix(true, false); return hand.localToWorld(v.copy(palm)); };

  const sign_ = { s: 1, x: -6.35 };
  const floatOut = new THREE.Vector3();
  return {
    group: g, range: [-1, 1.12],
    resize() { // line the wall letters up with the headline's left edge
      const half = Math.tan(Math.PI * 32 / 360) * 15.3 * ctx.camera.aspect, pad = parseFloat(getComputedStyle(document.querySelector('.hero')).left) || 40;
      const left = Math.max(-2.62 - half + (pad / innerWidth) * 2 * half, -12.5), s = Math.min(1.35, (-3.3 - left) / tw), P = ctx.portrait;
      sign_.s = lerp(Math.max(0.6, s), 0.98, P); sign_.x = lerp(left + (tw * Math.max(0.6, s)) / 2, 0, P);
    },
    update(t, dt, time) {
      const p = clamp(t), port = ctx.portrait;
      letters.scale.set(sign_.s, sign_.s, 1); letters.position.set(sign_.x, lerp(4.35, 7.2, port), lerp(-0.3, -0.01, settle(inv(0.5, 1.5, ctx.intro)))); // the name presses out of the wall
      floaters.forEach((f, i) => {
        const k = step(0.2, 0.55, p), side = Math.sign(f.at[0]);
        floatOut.fromArray(f.at).lerp(f.tall, port); const pop = inv(0.6 + i * 0.13, 1.35 + i * 0.13, ctx.intro); f.o.scale.setScalar(Math.max(0.001, outBack(pop, 2.1)));
        f.home.copy(floatOut); f.home.x += side * k * 9; f.home.y += k * (i % 2 ? -1 : 2.5);
        f.o.visible = k < 0.98 && pop > 0;
      });
      vel = damp(vel, 0, 3.2, dt); if (!ctx.drag.busy) manual = damp(manual, 0, 1.4, dt);
      turn += vel * dt * 0.6;
      const spin = smooth(inv(0.1, 0.36, p));
      wheel.rotation.z = -spin * Math.PI * 3.2 + turn + manual + (1 - settle(settle(inv(0.2, 2.4, ctx.intro)))) * Math.PI * 1.5; gear.rotation.z = -wheel.rotation.z * 0.5;
      pinions.forEach((q) => { q.rotation.z = wheel.rotation.z * 1.9; });
      const pull = smooth(inv(0.16, 0.34, p));
      bolts.forEach((b, i) => { b.position.y = lerp(0.12, -0.36, smooth(clamp(pull * 1.5 - (i / N) * 0.5))); });
      const swing = inv(0.36, 0.68, p);
      pivot.rotation.y = lerp(0, 1.98, swing < 1 ? smooth(swing) : 1); pivot.position.z = 0.42 + step(0.33, 0.42, p) * 0.5;
      strip.color.set('#5f86ff').multiplyScalar(0.15 + 2.6 * step(0.34, 0.5, p));
      // hand: rests, ducks out of the door's way, comes back and throws
      const duck = step(0.24, 0.36, p) * (1 - step(0.52, 0.62, p)), throwK = inv(0.655, 0.7, p), after = step(0.74, 0.86, p);
      const hx = lerp(-2.15, -1.25, port), hy = lerp(1.55, 1.35, port);
      const up = 1 - outBack(inv(0, 0.85, ctx.intro), 1.1);
      hand.position.set(hx - after * 2.5, hy - up * 3 - duck * 3.4 + Math.sin(time * 1.1) * 0.05 * (1 - p) + outBack(throwK) * 0.5 - 0.25 * step(0.61, 0.655, p) * (1 - throwK) - after * 3, 4.5);
      hand.rotation.set(-0.62, 0.1, -0.06 + 0.16 * step(0.61, 0.655, p) * (1 - throwK) - throwK * 0.34 + Math.sin(time * 0.9) * 0.02);
    },
  };
}
