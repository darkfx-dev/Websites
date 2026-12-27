import * as THREE from 'three';
import Lenis from 'lenis';
import { S, PIT, ROOM, R, cameraAt, marbleAt, pitDir, bayT, stationT, timeline } from './layout.js';
import { clamp, coarse, damp, inv, lerp, smooth, step, track } from './util.js';
import { setTier, studios } from './world/materials.js';
import { setDetail } from './world/shapes.js';
import { createAssets } from './world/load.js';
import { marbleMesh } from './world/objects.js';
import { createDoor } from './world/door.js';
import { createDrag } from './drag.js';
import { createGlass } from './glass.js';
import { createFraming } from './framing.js';
import { createSound } from './sound.js';
import { createUI } from './ui.js';

const frame = () => new Promise((r) => requestAnimationFrame(r));
const outExpo = (x) => (x >= 1 ? 1 : 1 - 2 ** (-10 * x)), inOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const PAPER = '#e6eaf1', INK = '#0a0b10';

// Where the subject sits on a wide screen, as a fraction of its size: [t, x, y].
const shiftWide = track([[0, 0, 0], [0.9, 0, 0], [1.06, 0.02, 0], [1.1, 0.17, 0], [1.93, 0.17, 0], [2.12, 0.05, 0], [2.2, 0.17, 0], [2.86, 0.17, 0], [3.02, 0.06, 0], [3.2, 0.12, -0.02], [3.68, 0.12, -0.02], [3.84, 0, 0], [4.2, 0, 0], [4.46, 0.05, 0], [5, 0.05, 0]]);

export async function start(q) {
  const boot = window.vaultBoot, low = boot.low, loader = document.getElementById('loader'), canvas = document.getElementById('gl');
  const aoLib = low ? null : import('n8ao');
  boot.step(0.14);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.shadowMap.autoUpdate = false;
  setTier(low ? 'low' : 'high'); setDetail(low ? 0.55 : 1);

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 90);
  const ctx = { renderer, scene, camera, low, W: 1, H: 1, portrait: 0, portrait1: false, t: 0, vel: 0, intro: 0, cover: 0, pointer: new THREE.Vector2(-999, -999), pointerSeen: false, ready: false, sound: createSound(), env: studios(renderer) };
  const assets = createAssets(renderer, low); ctx.assets = assets.out;
  ctx.drag = createDrag(ctx);

  /* rooms: the door is needed to open the site, the others arrive behind it */
  const rooms = [
    { from: -1, need: ['hand', 'sneaker', 'artichoke'], code: async () => createDoor },
    { from: 0.3, env: ['dark'], need: ['sneaker', 'artichoke', 'mountain'], code: () => import('./world/corridor.js').then((m) => m.createCorridor) },
    { from: 1.55, env: ['blue'], need: [], code: () => import('./world/shaft.js').then((m) => m.createShaft) },
    { from: 2.45, need: ['sneaker', 'phone', 'mountain', 'artichoke'], code: () => import('./world/pit.js').then((m) => m.createPit) },
    { from: 3.55, need: ['hand', 'phone'], code: () => import('./world/finale.js').then((m) => m.createFinale) },
  ];
  const zones = [], limit = () => { for (let i = 1; i < 5; i++) if (!zones[i]?.live) return rooms[i].from - 0.02; return 5; };

  /* light */
  const hemi = new THREE.HemisphereLight('#ffffff', '#aab4cc', 0.5), sun = new THREE.DirectionalLight('#ffffff', 2), rim = new THREE.DirectionalLight('#6f93ff', 0);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = low ? 2.2 : 5; sun.shadow.camera.near = 1; sun.shadow.camera.far = 46;
  scene.add(hemi, sun, sun.target, rim, rim.target);
  const c = pitDir, F = new THREE.Vector3(), D = new THREE.Vector3(), cp = camera.position;
  const rigs = [ // where the light looks and comes from, shadow half-size, [sun, hemi, rim]
    { s: 10.5, k: [1.95, 0.48, 0], set() { F.set(-1.2, 3, 1.5); D.set(-6.5, 9, 10); } },
    { s: 6.5, k: [2.3, 0.3, 1.5], set() { F.set(cp.x + 0.6, 2.6, -8); D.set(-4, 6.5, 10); } },
    { s: 7, k: [1.9, 0.32, 0.2], set() { F.set(lerp(cp.x, S.x, 0.62), cp.y - 1.8, lerp(cp.z, S.z, 0.62)); const x = cp.x - S.x, z = cp.z - S.z, l = Math.hypot(x, z) || 1; D.set((x * 0.75 - z * 0.75) / l * 7, 9, (z * 0.75 + x * 0.75) / l * 7); } },
    { s: 9, k: [1.75, 0.42, 0], set() { F.set(S.x, PIT.floor, S.z); D.set(c.x * 3 - c.z * 6, 13, c.z * 3 + c.x * 6); } },
    { s: 6, k: [2.9, 0.12, 1.6], set() { F.set(S.x, ROOM.floor + 1.5, S.z); D.set(c.x * 2.5 + c.z * 1.5, 13, c.z * 2.5 - c.x * 1.5); } },
  ];
  let rig = -1;
  const light = (t) => {
    const i = t < 0.93 ? 0 : t < 2.05 ? 1 : t < 3.03 ? 2 : t < 3.93 ? 3 : 4, r = rigs[i], night = i === 3 ? zones[3]?.night ?? 0 : 0;
    r.set(); const g = (r.s * 2) / sun.shadow.mapSize.x * 4, snap = (v) => Math.round(v / g) * g;
    sun.target.position.set(snap(F.x), snap(F.y), snap(F.z)); sun.position.copy(sun.target.position).add(D.setLength(19));
    const sc = sun.shadow.camera; if (sc.right !== r.s) { sc.left = sc.bottom = -r.s; sc.right = sc.top = r.s; sc.updateProjectionMatrix(); }
    sun.intensity = lerp(r.k[0], 0.05, night); hemi.intensity = lerp(r.k[1], 0.035, night); rim.intensity = lerp(r.k[2], 2.6, night);
    r.set(); rim.target.position.copy(sun.target.position); rim.position.copy(sun.target.position).add(D.set(-D.x, lerp(3, 0.9, night), -D.z).setLength(12));
    ctx.nightK = night;
    if (rig !== i) { rig = i; renderer.shadowMap.needsUpdate = true; ctx.marble.material.envMap = ctx.env[['white', 'dark', 'blue', 'white', 'dark'][i]]; }
  };
  const nightMats = []; let nightWas = 0;

  /* render targets */
  const type = THREE.HalfFloatType, canvasTarget = (direct) => new THREE.WebGLRenderTarget(4, 4, { type, samples: direct ? 4 : 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: direct });
  let ao = null, raw = null, out = canvasTarget(low);
  if (!low) {
    const { N8AOPostPass } = await aoLib;
    raw = new THREE.WebGLRenderTarget(4, 4, { type, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    ao = new N8AOPostPass(scene, camera, 4, 4); ao.setDepthTexture(raw.depthTexture);
    Object.assign(ao.configuration, { aoRadius: 0.95, distanceFalloff: 0.7, intensity: 2.6, aoSamples: 12, denoiseSamples: 6, denoiseRadius: 10, halfRes: true });
    ao.configuration.color = new THREE.Color('#0a1030');
  }
  const dropAO = () => { raw.dispose(); ao.dispose?.(); out.dispose(); ao = raw = null; out = canvasTarget(true); alloc(); };
  const glass = createGlass(renderer); glass.u.uExp.value = 1.02; glass.paper(PAPER);
  let px = 1, quality = 1;
  const alloc = () => {
    px = Math.min(devicePixelRatio || 1, low ? 1.5 : 1.75) * quality; renderer.setPixelRatio(px); renderer.setSize(ctx.W, ctx.H, false);
    const w = canvas.width, h = canvas.height; out.setSize(w, h); raw?.setSize(w, h); ao?.setSize(w, h); glass.u.uRes.value.set(w, h); glass.u.uPx.value = px;
  };

  /* scroll */
  const secs = [...document.querySelectorAll('main > section')]; let line = timeline([0, 1, 2, 3, 4, 5]), end = 1;
  history.scrollRestoration = 'manual';
  const lenis = new Lenis({ lerp: 0.105, wheelMultiplier: 1, syncTouch: false });
  const fixed = q.has('t') ? +q.get('t') : null;
  let t = 0, last = performance.now(), time = 0, first = true, touched = 0, moved = 0, from = 0, seen = 0, glide = false;
  const jumpTo = (v) => { const y = line.tToY(v); lenis.scrollTo(y, { immediate: true, force: true }); scrollTo(0, y); t = v; ctx.vel = 0; seen = scrollY; first = true; };
  const glideTo = (v, duration = 1.1, easing = (x) => 1 - (1 - x) ** 3.2) => { glide = true; lenis.scrollTo(line.tToY(v), { duration, easing, onComplete: () => { glide = false; } }); };

  const ui = createUI(ctx), frameFor = createFraming(ctx); let framing = null;
  const layout = (force) => {
    const w = innerWidth, h = canvas.clientHeight || innerHeight, big = force || w !== ctx.W || !coarse || Math.abs(h - ctx.H) > 160; // a phone's address bar sliding away is not a new layout
    if (big) {
      const keep = t; ctx.W = w; ctx.H = h; camera.aspect = w / h; ctx.portrait = clamp((1.25 - camera.aspect) / 0.55); ctx.portrait1 = camera.aspect <= 1;
      const unit = innerHeight / 100; secs.forEach((s) => { s.style.height = `${s.dataset.h * unit}px`; });
      end = document.documentElement.scrollHeight - innerHeight; line = timeline([...secs.map((s) => s.offsetTop), end]);
      lenis.resize(); alloc(); if (!force) jumpTo(keep);
    }
    ui.measure(); framing = ctx.portrait > 0 ? frameFor(ui.free) : null;
    if (big) { zones.forEach((z) => z?.resize?.()); ctx.drag.snap(); }
  };
  let dirty = false; addEventListener('resize', () => { dirty = true; });

  /* getting around: near things glide, far things go through an iris that closes on the marble and opens on it again */
  const marks = { work: 1.02, process: 2.1, pit: 3.3, contact: 4.62 }, iris = { r: 1, to: null, k: 0, phase: '', x: 0.5, y: 0.5 };
  const roomAt = (v) => (v < 0.9 ? 0 : v < 2 ? 1 : v < 3 ? 2 : v < 4 ? 3 : 4);
  ctx.go = (k) => {
    if (k === 'open') { glideTo(1.03, 5.2, (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2)); ctx.sound.clunk(); return; }
    const v = k in marks ? marks[k] : +k; if (iris.phase === 'close') { iris.to = v; ctx.heading = roomAt(v); return; }
    if (Math.abs(v - t) < 0.3) { glideTo(v, 1.2); return; }
    iris.to = v; iris.k = 0; iris.phase = 'close'; aim(); ctx.heading = roomAt(v); glass.paper(v < 0.9 || roomAt(v) === 3 ? PAPER : INK); ctx.coverDark = !(v < 0.9 || roomAt(v) === 3);
  };
  ctx.glide = (v) => glideTo(v);
  ctx.scrub = (d) => { glide = false; lenis.scrollTo(clamp((lenis.targetScroll ?? scrollY) + d * end, 0, end), { immediate: false }); };
  const spot = new THREE.Vector3();
  const aim = () => { spot.copy(ctx.marble.position).project(camera); const ok = spot.z < 1 && Math.abs(spot.x) < 0.95 && Math.abs(spot.y) < 0.95; iris.x = ok ? spot.x * 0.5 + 0.5 : 0.5; iris.y = ok ? 0.5 - spot.y * 0.5 : 0.5; };
  document.addEventListener('keydown', (e) => { if (e.target.closest('input,[role=slider]')) return; if (e.key === 'Home') { e.preventDefault(); ctx.go('0'); } if (e.key === 'End') { e.preventDefault(); ctx.go('contact'); } });
  addEventListener('touchstart', (e) => { touched = e.touches.length; glide = false; from = line.yToT(scrollY); }, { passive: true });
  for (const n of ['touchend', 'touchcancel']) addEventListener(n, (e) => { touched = e.touches.length; moved = performance.now(); }, { passive: true });
  addEventListener('wheel', () => { glide = false; }, { passive: true });

  // Upright phones: when a flick runs out between two boxes, roll on to the next one in the
  // direction of travel, or back to the nearest if the thumb barely moved.
  const stops = [...Array.from({ length: 6 }, (_, i) => [bayT(i), 0.0715]), ...Array.from({ length: 4 }, (_, i) => [stationT(i), 0.0935])];
  const settle = (now) => {
    if (!coarse || !ctx.portrait1 || touched || glide || iris.phase || ctx.drag.busy || now - moved < 170) return;
    const v = line.yToT(scrollY), near = stops.find(([m, r]) => Math.abs(v - m) < r); if (!near) return;
    const d = v - from, r = near[1]; let s = near;
    if (Math.abs(d) > r * 0.36) s = (d > 0 ? stops.find(([m]) => m > v - 0.008) : stops.findLast(([m]) => m < v + 0.008)) ?? null;
    if (!s || Math.abs(s[0] - v) > r * 2) return;
    if (Math.abs(line.tToY(s[0]) - scrollY) > 3) glideTo(s[0], 0.85);
  };

  /* one frame */
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 32, roll: 0 }, palm = new THREE.Vector3(), mp = new THREE.Vector3(), lm = new THREE.Vector3(), mv = new THREE.Vector3(), rollQ = new THREE.Quaternion(), ax = new THREE.Vector3();
  const mouse = new THREE.Vector2(), drop = new THREE.Vector3(-200, -200, 0), clear = { light: new THREE.Color('#dfe4ec'), dark: new THREE.Color('#050609') };
  let odd = false;
  function draw(dt) {
    time += dt; ctx.t = t; const P = ctx.portrait, { W, H } = ctx, open = outExpo(clamp(ctx.intro / 1.9));
    for (const z of zones) if (z) z.group.visible = z.live && t >= z.range[0] && t <= z.range[1];
    cameraAt(t, P, cam);
    const sw = shiftWide(t); let fov = cam.fov, sx = sw[0], sy = sw[1];
    if (framing) { const f = framing(t); fov = lerp(fov, f[0], P); sx = lerp(sx, f[1], P); sy = lerp(sy, f[2], P); }
    camera.fov = fov;
    mouse.x = damp(mouse.x, ctx.pointerSeen ? (ctx.pointer.x / W - 0.5) * 2 : 0, 3, dt); mouse.y = damp(mouse.y, ctx.pointerSeen ? (ctx.pointer.y / H - 0.5) * 2 : 0, 3, dt);
    camera.position.copy(cam.pos); camera.up.set(0, 1, 0); camera.lookAt(cam.look);
    // the pointer leans the camera, and it breathes a little when nobody touches anything
    const par = t > 3.7 && t < 4.2 ? 0 : t < 0.85 ? 0.42 : 0.14, air = par * (coarse ? 0.4 : 0.22);
    camera.translateX(mouse.x * par + Math.sin(time * 0.43) * air); camera.translateY(-mouse.y * par * 0.6 + Math.sin(time * 0.31 + 1) * air * 0.6);
    camera.lookAt(cam.look); if (t < 0.9) camera.translateZ((1 - open) * 3.2); camera.rotateZ(cam.roll);
    camera.setViewOffset(W, H, -sx * W, sy * H, W, H); camera.updateMatrixWorld();

    if (zones[0].group.visible) { zones[0].update(t, dt, time); ctx.palm(palm); }
    marbleAt(t, palm, mp); lm.copy(ctx.marble.position); ctx.marble.position.copy(mp); mv.copy(mp).sub(lm); const d = mv.length();
    if (!first && d > 1e-4 && d < 6) { ax.set(mv.z, Math.abs(mv.y) > Math.abs(mv.x) + Math.abs(mv.z) ? 0.4 * d : 0, -mv.x); if (ax.lengthSq() > 1e-9) { ax.normalize(); rollQ.setFromAxisAngle(ax, d / R); ctx.marble.quaternion.premultiply(rollQ); } }
    ctx.marble.scale.setScalar(R * (t < 0.7 ? 1.12 : t > 3.72 ? lerp(1, 1.35, step(3.72, 4, t)) : t > 3 ? 1.35 : 1));
    for (let i = 1; i < 5; i++) if (zones[i]?.group.visible) zones[i].update(t, dt, time);
    ctx.drag.update(dt, time);
    light(t);
    if (Math.abs(ctx.nightK - nightWas) > 0.002) { nightWas = ctx.nightK; nightMats.forEach((n) => { n.m.envMapIntensity = n.k * lerp(1, 0.07, nightWas); }); }
    renderer.setClearColor(t < 0.95 ? clear.light : clear.dark, 1);

    ui.update(t, clamp(scrollY / end), dt);
    drop.x = damp(drop.x, ctx.pointer.x, 13, dt); drop.y = damp(drop.y, ctx.pointer.y, 13, dt); drop.z = damp(drop.z, ctx.pointerSeen && !coarse && !ctx.drag.busy && ctx.ready ? 1 : 0, 6, dt);
    glass.u.uDrop.value.set(drop.x * px, drop.y * px, 27 * px, drop.z);
    const far = Math.hypot(Math.max(iris.x, 1 - iris.x) * W, Math.max(iris.y, 1 - iris.y) * H) + 40;
    glass.u.uIris.value.set(iris.x * W * px, iris.y * H * px, iris.r * far * px, iris.r < 1 ? 1 : 0);
    glass.layout(ui.panes, px);
    glass.u.uExp.value = t > 3 && t < 3.9 ? lerp(1.02, 1.1, ctx.nightK) : 1.02;

    if (first || !low || (odd = !odd)) renderer.shadowMap.needsUpdate = true; // phones redraw shadows every other frame
    if (iris.r > 0.001) {
      renderer.setRenderTarget(ao ? raw : out); renderer.clear(); renderer.render(scene, camera);
      if (ao) ao.render(renderer, raw, out);
    }
    glass.render(out.texture, time);
    first = false;
  }

  /* building a room without stalling the page: make it, compile it, then feed it to the GPU a few pieces per frame */
  const calm = async (i) => { for (;;) { await frame(); if (!ctx.ready || iris.to !== null || t > rooms[i].from - 0.5 || (ctx.intro > 1.5 && Math.abs(ctx.vel) < 0.004 && !ctx.drag.busy)) return; } };
  const tiny = new THREE.WebGLRenderTarget(2, 2, { type, samples: 4 });
  const build = async (i) => {
    const room = rooms[i], [make] = await Promise.all([room.code(), assets.need(...room.need)]);
    if (i) await calm(i);
    for (const k of room.env ?? []) { ctx.env[k]; await calm(i); } // reflection maps first, one per frame
    let z = make(ctx);
    if (z.next) for (;;) { const r = z.next(); if (r.done) { z = r.value; break; } await calm(i); }
    z.group.visible = false; scene.add(z.group); zones[i] = z; z.resize?.();
    renderer.setRenderTarget(tiny); light(Math.max(0, i + 0.02));
    await renderer.compileAsync(z.group, camera, scene).catch(() => {});
    if (i === 3) z.group.traverse((o) => { if (o.isMesh && o.material.envMapIntensity !== undefined && !nightMats.some((m) => m.m === o.material)) nightMats.push({ m: o.material, k: o.material.envMapIntensity }); });
    const kids = z.group.children, was = kids.map((o) => o.visible), cull = []; z.group.traverse((o) => { cull.push([o, o.frustumCulled]); o.frustumCulled = false; });
    for (let k = 0; k < kids.length; k += 12) {
      if (i) await calm(i);
      const others = zones.filter((o) => o && o !== z).map((o) => [o.group, o.group.visible]); others.forEach(([g]) => { g.visible = false; });
      z.group.visible = true; kids.forEach((o, n) => { o.visible = n >= k && n < k + 12; });
      renderer.shadowMap.needsUpdate = true; renderer.setRenderTarget(tiny); renderer.render(scene, camera); renderer.setRenderTarget(null);
      kids.forEach((o, n) => { o.visible = was[n]; }); z.group.visible = false; others.forEach(([g, v]) => { g.visible = v; }); renderer.shadowMap.needsUpdate = true;
    }
    cull.forEach(([o, v]) => { o.frustumCulled = v; }); z.live = true; first = true;
  };

  /* open up as soon as the front room stands */
  ctx.marble = marbleMesh(ctx.env.white); ctx.marble.scale.setScalar(R); scene.add(ctx.marble);
  const door = build(0); await assets.need(...rooms[0].need); boot.step(0.12); await door; boot.step(0.22);
  await document.fonts.load('700 84px "Host Grotesk"').catch(() => {});
  layout(true); if (fixed !== null) jumpTo(fixed); else t = Math.min(limit(), line.yToT(scrollY));
  const rest = async () => { for (let i = 1; i < 5; i++) await build(i).catch((e) => console.error('room', i, e)); };
  if (fixed !== null || q.has('fast')) { await rest(); ctx.intro = 99; }

  // Find out what this machine can carry before anyone sees it, not halfway down the page.
  const cost = () => { const gl = renderer.getContext(), b = new Uint8Array(4), sync = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, b); draw(0.001); sync(); const a = performance.now(); let n = 0; do { draw(0.001); sync(); n++; } while (n < 5 && performance.now() - a < 60); return (performance.now() - a) / n; };
  if (fixed === null && !q.has('high')) { let ms = cost(); if (ao && ms > 13) { dropAO(); ms = cost(); } if (ms > 11) { quality = clamp(Math.sqrt(10 / ms), low ? 0.62 : 0.5, 1); alloc(); } }

  first = true; time = 0;
  if (ctx.intro < 1) { ctx.intro = 9; draw(0.001); aim(); ctx.intro = 0; iris.r = 0; first = true; } // the iris opens where the marble is about to be
  draw(0.001); boot.step(1); ctx.ready = true; loader.classList.add('done'); document.body.classList.add('ready');
  if (fixed === null && !q.has('fast')) rest();

  /* loop */
  const lag = coarse ? 0.13 : 0.1; let slow = 0, count = 0, budget = 0, lower = 0;
  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden) { last = now; return; }
    const ms = now - last, dt = Math.min(0.05, ms / 1000); last = now;
    if (dirty) { dirty = false; layout(); }
    lenis.raf(now); if (scrollY !== seen) { seen = scrollY; moved = now; }
    ctx.intro += dt;
    if (iris.phase === 'close') {
      iris.k = Math.min(1, iris.k + dt / 0.46); iris.r = 1 - inOut(iris.k);
      if (iris.k === 1 && zones[roomAt(iris.to)]?.live && (roomAt(iris.to) < 1 || iris.to < limit())) { jumpTo(iris.to); iris.to = null; ctx.heading = undefined; iris.phase = 'open'; iris.k = 0; draw(0.001); aim(); first = true; }
    } else if (iris.phase === 'open') { iris.k = Math.min(1, iris.k + dt / 0.95); iris.r = Math.max(0.002, inOut(iris.k)); if (iris.k === 1) iris.phase = ''; }
    else iris.r = ctx.intro > 90 ? 1 : Math.max(0.002, inOut(clamp((ctx.intro - 0.12) / 1.25)));
    ctx.cover = 1 - clamp(iris.r * 2.2);

    if (fixed === null || ctx.moved) { // a critically damped spring: speed itself is smooth, not just position
      const goal = Math.min(line.yToT(scrollY), limit()), w = 2 / lag, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x ** 3), off = t - goal, tmp = (ctx.vel + w * off) * dt;
      ctx.vel = (ctx.vel - w * tmp) * e; t = goal + (off + tmp) * e;
      if (Math.abs(t - goal) < 1e-5 && Math.abs(ctx.vel) < 1e-4) { t = goal; ctx.vel = 0; }
    }
    settle(now); draw(dt);
    // Still too slow in real use? Lower the resolution, but only while the page is standing still.
    if (fixed === null && !q.has('high') && ctx.intro > 4 && ms < 400) { budget += ms; if (++count === 60) { if (budget / 60 > 23) slow++; else slow = 0; budget = count = 0; if (slow >= 2 && lower < 3) { lower++; slow = 0; } } }
    if (lower && ctx.vel === 0 && !ctx.drag.busy && now - moved > 250) { lower = 0; if (ao) dropAO(); else if (quality > 0.5) { quality = Math.max(0.5, quality * 0.82); alloc(); } }
  }
  requestAnimationFrame((n) => { last = n; loop(n); });
  // Handy when testing: jump to any point of the timeline.
  window.vault = { at: (v) => { ctx.moved = true; jumpTo(v); }, ctx, zones, iris, get quality() { return [quality, !!ao, px]; }, line: () => line, settle: (n) => { for (let i = 0; i < n; i++) zones[3].update(3.4, 1 / 60, 0); }, step: (v, n = 1, dt = 0.033) => { t = v; for (let i = 0; i < n; i++) draw(dt); } };
}
