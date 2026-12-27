import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import colliders from '../data/colliders.json';
import { C, clay, glow } from './materials.js';
import { shadow, turned } from './shapes.js';
import { cursor, ghost, mesh, model, prims, star } from './objects.js';
import { PIT, S, pitDir } from '../layout.js';
import { clamp, inv, lerp, step } from '../util.js';

export function* createPit(ctx) {
  const { env, low } = ctx, g = new THREE.Group(), W = env.white;
  g.position.set(S.x, PIT.floor, S.z); g.rotation.y = Math.atan2(pitDir.x, pitDir.z); // local +z faces the camera
  const plaster = clay('#dfe4ed', { env: W, envI: 0.62, coat: 0, roughness: 0.85, rim: 0.03 });
  const wall = plaster.clone(); wall.side = THREE.BackSide;
  g.add(mesh(turned([[PIT.hole, -0.5], [PIT.hole, 0], [PIT.r, 0]], { r: 0.12, seg: 128 }).rotateX(-Math.PI / 2), plaster));
  g.add(mesh(new THREE.CylinderGeometry(PIT.r, PIT.r, 9, 128, 1, true), wall, 0, 4.5, 0));
  const lid = mesh(new THREE.RingGeometry(S.r + 0.45, PIT.r, 128).rotateX(Math.PI / 2), plaster, 0, S.bottom - PIT.floor, 0); g.add(lid);
  const rim = mesh(turned([[PIT.dish + 0.1, 0], [PIT.dish + 0.14, 0.42], [PIT.dish + 0.62, 0.42], [PIT.dish + 0.7, 0]], { r: 0.2, seg: 160, n: 10 }).rotateX(-Math.PI / 2), plaster); g.add(rim);
  const inlay = mesh(turned([[PIT.dish + 0.3, 0.415], [PIT.dish + 0.3, 0.44], [PIT.dish + 0.46, 0.44], [PIT.dish + 0.46, 0.415]], { r: 0.01, seg: 160 }).rotateX(-Math.PI / 2), clay(C.cobalt, { env: W })); g.add(inlay);

  const tubeM = new THREE.MeshPhysicalMaterial({ color: '#dbe5ff', transparent: true, opacity: 0.2, roughness: 0.03, envMap: W, envMapIntensity: 1.8, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
  const tube = mesh(new THREE.CylinderGeometry(PIT.hole - 0.46, PIT.hole - 0.46, 6.1, 64, 1, true), tubeM, 0, 3.3, 0); g.add(tube);
  const cob = clay(C.cobalt, { env: W, dent: 0.3, scale: 3 });
  g.add(mesh(turned([[PIT.hole - 0.42, 0], [PIT.hole - 0.42, 0.34], [PIT.hole + 0.12, 0.34], [PIT.hole + 0.26, 0]], { r: 0.13, seg: 96, n: 8 }).rotateX(-Math.PI / 2), cob));
  g.add(mesh(new THREE.TorusGeometry(PIT.hole - 0.3, 0.15, 20, 96).rotateX(Math.PI / 2), cob, 0, 6.3, 0));
  g.traverse((o) => { if (o.isMesh) { o.receiveShadow = true; o.castShadow = o !== tube && o !== lid && o.material !== wall; } });

  yield;
  /* physics */
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -16, 0) });
  world.broadphase = new CANNON.SAPBroadphase(world); world.allowSleep = true; world.solver.iterations = 8;
  const mat = new CANNON.Material(); world.addContactMaterial(new CANNON.ContactMaterial(mat, mat, { friction: 0.35, restitution: 0.32 }));
  const ground = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Plane() }); ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0); world.addBody(ground);
  const post = new CANNON.Body({ mass: 0, material: mat }); for (let i = 0; i < 8; i++) post.addShape(new CANNON.Sphere(PIT.hole + 0.05), new CANNON.Vec3(0, i * 0.95, 0)); world.addBody(post);
  const sides = [];
  for (let i = 0; i < 20; i++) { const a = (i / 20) * Math.PI * 2, b = new CANNON.Body({ mass: 0, material: mat, shape: new CANNON.Plane() }); b.quaternion.setFromEuler(0, -a - Math.PI / 2, 0); b.userData = a; world.addBody(b); sides.push(b); }

  const W1 = '#f4f5f8', B1 = C.cobalt, K1 = '#12141c', L1 = C.sky;
  const sph = (r) => [[0, 0, 0, r]];
  const kinds = [
    ['sneaker', 2.3], ['phone', 2.0], ['mountain', 2.0], ['artichoke', 1.6], ['ghost', 1.8], ['cursor', 1.6],
    ['ball', 1.1, B1], ['cube', 1.25, W1], ['donut', 1.5, L1], ['pill', 1.3, K1], ['star', 1.5, W1], ['gear', 1.6, B1], ['ball', 0.8, W1], ['cone', 1.35, L1],
    ['cube', 0.95, B1], ['donut', 1.15, W1], ['pill', 1.15, B1], ['ball', 1.0, K1], ['star', 1.15, L1], ['ball', 0.7, L1], ['cube', 1.1, K1], ['gear', 1.2, W1],
  ].slice(0, low ? 14 : 22);
  const collide = {
    ghost: [[0, 0.16, 0, 0.35], [0, -0.17, 0, 0.36], [0.2, -0.3, 0, 0.2], [-0.2, -0.3, 0, 0.2]], cursor: [[-0.15, 0.2, 0, 0.16], [-0.1, -0.05, 0, 0.2], [0.13, -0.05, 0, 0.18], [0.08, -0.34, 0, 0.14], [-0.22, -0.2, 0, 0.13], [-0.24, 0.36, 0, 0.11]],
    ball: sph(0.45), donut: Array.from({ length: 8 }, (_, i) => [Math.cos(i * 0.785) * 0.33, Math.sin(i * 0.785) * 0.33, 0, 0.17]), pill: [[0, 0.25, 0, 0.24], [0, 0, 0, 0.24], [0, -0.25, 0, 0.24]],
    star: [[0, 0, 0, 0.24], ...Array.from({ length: 5 }, (_, i) => [Math.cos(i * 1.2566 + 1.5708) * 0.33, Math.sin(i * 1.2566 + 1.5708) * 0.33, 0, 0.13])],
    gear: [[0, 0, 0, 0.17], ...Array.from({ length: 7 }, (_, i) => [Math.cos(i * 0.8976) * 0.29, Math.sin(i * 0.8976) * 0.29, 0, 0.15])], cone: [[0, -0.18, 0, 0.27], [0, 0.12, 0, 0.17], [0, 0.33, 0, 0.1]],
  };
  const make = (k, s, c) => {
    if (k === 'ghost') return ghost(W, s); if (k === 'cursor') return cursor(W, s);
    const o = new THREE.Group();
    if (colliders[k]) { o.add(model(ctx, k, { env: W, size: s, color: '#3558ff' })); return o; }
    const m = k === 'star' ? star(W, c) : prims[k](W, c); m.scale.setScalar(s); o.add(m); return shadow(o);
  };
  const things = [];
  for (const [i, [k, s, c]] of kinds.entries()) {
    if (i % 4 === 3) yield;
    const o = make(k, s, c), body = new CANNON.Body({ mass: 0.6 + s, material: mat, linearDamping: 0.08, angularDamping: 0.22, allowSleep: true, sleepSpeedLimit: 0.16, sleepTimeLimit: 0.7 });
    const parts = k === 'cube' ? null : (colliders[k] ?? collide[k]).map((q) => q.map((v) => v * s));
    if (parts) parts.forEach(([x, y, z, r]) => body.addShape(new CANNON.Sphere(r), new CANNON.Vec3(x, y, z)));
    else { const h = 0.4 * s; body.addShape(new CANNON.Box(new CANNON.Vec3(h, h, h))); }
    g.add(o); o.visible = false; body.sleep();
    if (i < 8) body.addEventListener('collide', (e) => { const v = Math.abs(e.contact.getImpactVelocityAlongNormal()); if (v > 2.2) ctx.sound?.thud(clamp(v / 14)); });
    things.push({ o, body, parts: parts ?? [[0, 0, 0, 0.52 * s]], s, live: false });
  }
  let dish = PIT.dish, queue = 0, next = 0, held = null;
  const spawn = (th, y = 7.5) => {
    const a = Math.random() * Math.PI * 2, r = lerp(PIT.hole + 1.6, dish - 1.5, Math.random());
    th.body.position.set(Math.cos(a) * r, y + Math.random() * 1.5, Math.sin(a) * r); th.body.velocity.set(0, -4, 0);
    th.body.angularVelocity.set(Math.random() * 6 - 3, Math.random() * 6 - 3, Math.random() * 6 - 3); th.body.quaternion.setFromEuler(Math.random() * 6, Math.random() * 6, 0);
    if (!th.live) world.addBody(th.body); th.live = true; th.o.visible = true; th.body.wakeUp();
  };

  const tmp = new THREE.Vector3(), inverse = new THREE.Matrix4(), target = new CANNON.Vec3(), qx = new THREE.Quaternion();
  ctx.drag.add({
    zone: 3, mode: 'body', active: () => ctx.t > 3.05 && ctx.t < 3.74,
    pick(ray) {
      let best = null, bd = 1e9;
      for (const th of things) if (th.live) {
        th.o.updateWorldMatrix(true, false); const sc = 1;
        for (const [x, y, z, r] of th.parts) { tmp.set(x * sc, y, z).applyMatrix4(th.o.matrixWorld); const rr = r * 1.15; if (ray.distanceSqToPoint(tmp) < rr * rr) { const d = tmp.distanceTo(ray.origin); if (d < bd) { bd = d; best = { d, th, point: tmp.clone() }; } } }
      }
      return best;
    },
    grab(h, p) { held = h.th; inverse.copy(g.matrixWorld).invert(); this.o = held.o.position.clone().sub(p.clone().applyMatrix4(inverse)); this.drag(p); held.body.allowSleep = false; held.body.wakeUp(); },
    drag(p) { tmp.copy(p).applyMatrix4(inverse).add(this.o); target.set(tmp.x, Math.max(1, tmp.y + 1.2), tmp.z); },
    release() { if (held) { held.body.allowSleep = true; held.body.wakeUp(); } held = null; },
  });

  let gravity = 1, dark = 0, darkTo = 0;
  ctx.pit = {
    gravity(v) { gravity = v; world.gravity.y = -16 * v; things.forEach((t) => t.live && t.body.wakeUp()); },
    shake() { things.forEach(({ body, live }) => { if (!live) return; body.wakeUp(); body.velocity.set((Math.random() - 0.5) * 9 - body.position.x * 0.5, 7 + Math.random() * 7, (Math.random() - 0.5) * 9 - body.position.z * 0.5); body.angularVelocity.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7); }); ctx.sound?.thud(1); },
    drop() { things.forEach((t, i) => setTimeout(() => t.live && spawn(t, 7), i * 55)); },
    lights() { darkTo = darkTo ? 0 : 1; return !darkTo; },
  };
  const nightRing = glow('#6f93ff', 0); const nr = mesh(new THREE.TorusGeometry(PIT.dish + 0.38, 0.05, 10, 160).rotateX(Math.PI / 2), nightRing, 0, 0.47, 0); g.add(nr);

  let acc = 0;
  return {
    group: g, range: [2.45, 4.12],
    resize() { dish = lerp(PIT.dish, 3.9, ctx.portrait); const k = dish / PIT.dish; rim.scale.set(k, 1, k); inlay.scale.copy(rim.scale); nr.scale.copy(rim.scale); sides.forEach((b) => b.position.set(Math.cos(b.userData) * dish, 0, Math.sin(b.userData) * dish)); },
    get night() { return dark; },
    update(t, dt) {
      dark = lerp(dark, darkTo, 1 - Math.exp(-dt * 5)); nightRing.color.set('#5f86ff').multiplyScalar(dark * 3.2); nr.visible = dark > 0.02;
      const run = t > 2.9 && t < 3.95;
      if (run) {
        next -= dt; if (queue < things.length && next < 0) { spawn(things[queue++]); next = 0.075; }
        if (held) { const b = held.body, k = 14; b.velocity.set((target.x - b.position.x) * k, (target.y - b.position.y) * k, (target.z - b.position.z) * k); const l = b.velocity.length(); if (l > 34) b.velocity.scale(34 / l, b.velocity); b.angularVelocity.scale(0.93, b.angularVelocity); }
        acc += Math.min(dt, 0.05); let n = 0;
        while (acc > 1 / 60 && n++ < 3) { world.step(1 / 60); acc -= 1 / 60; }
        if (n >= 3) acc = 0;
        for (const th of things) if (th.live) {
          const b = th.body, r = Math.hypot(b.position.x, b.position.z);
          if (gravity < 0.05 && b.position.y > 3) b.velocity.y += ((3 - b.position.y) * 22 - b.velocity.y * 3) * dt; // zero-g ceiling
          if (b.position.y < -2 || r > dish + 2 || b.position.y > 16) spawn(th);
          th.o.position.copy(b.position); th.o.quaternion.copy(b.quaternion);
        }
      }
      tubeM.opacity = 0.2 * (1 - step(3.74, 3.8, t)); tube.visible = tubeM.opacity > 0.01;
    },
  };
}
