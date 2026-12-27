import * as THREE from 'three';
import Lenis from 'lenis';
import { N8AOPostPass } from 'n8ao';
import { S, PIT, ROOM, cameraAt, camX, marbleAt, bayX, R, pitDir } from './layout.js';
import { clamp, coarse, damp, inv, lerp, step, track } from './util.js';
import { setTier, studios } from './world/materials.js';
import { loadModels } from './world/load.js';
import { marbleMesh } from './world/objects.js';
import { createDoor } from './world/door.js';
import { createCorridor } from './world/corridor.js';
import { createShaft } from './world/shaft.js';
import { createPit } from './world/pit.js';
import { createFinale } from './world/finale.js';
import { createDrag } from './drag.js';
import { createGlass } from './glass.js';
import { createSound } from './sound.js';
import { createUI } from './ui.js';

const frame = () => new Promise((r) => requestAnimationFrame(r));

// Where the subject sits on screen, as a fraction of its size: [t, x, y] for wide and tall screens.
const shiftWide = track([[0, 0, 0], [0.9, 0, 0], [1.06, 0.02, 0], [1.1, 0.17, 0], [1.93, 0.17, 0], [2.12, 0.05, 0], [2.2, 0.17, 0], [2.86, 0.17, 0], [3.02, 0.06, 0], [3.2, 0.12, -0.02], [3.68, 0.12, -0.02], [3.84, 0, 0], [4.2, 0, 0], [4.46, 0.05, 0], [5, 0.05, 0]]);
const shiftTall = track([[0, 0, 0.075], [0.3, 0, 0.05], [0.7, 0, 0], [1.02, 0, 0.02], [1.1, 0, 0.13], [1.93, 0, 0.13], [2.12, 0, 0.02], [2.2, 0, 0.14], [2.86, 0, 0.14], [3.02, 0, 0], [3.2, 0, 0.03], [3.7, 0, 0.03], [3.9, 0, 0], [4.2, 0, 0], [4.46, 0, 0.25], [5, 0, 0.25]]);

export async function start(q) {
  const loader = document.getElementById('loader'), bar = loader.querySelector('i'), pct = loader.querySelector('.pct span');
  const progress = (v) => { bar.style.width = `${Math.max(4, v * 100)}%`; pct.textContent = Math.round(v * 100); };
  const canvas = document.getElementById('gl');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance', stencil: false });
  renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const low = q.has('low') || (!q.has('high') && (coarse || Math.min(innerWidth, innerHeight) < 600 || (navigator.deviceMemory ?? 8) < 4));
  setTier(low ? 'low' : 'high');

  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(32, 1, 0.1, 90);
  const ctx = { renderer, scene, camera, low, portrait: 0, portrait1: false, t: 0, pointer: new THREE.Vector2(-999, -999), pointerSeen: false, ready: false, sound: createSound(), env: studios(renderer) };
  await document.fonts.load('700 84px "Host Grotesk"').catch(() => {});
  ctx.assets = await loadModels(renderer, (v) => progress(v * 0.8));
  ctx.drag = createDrag(ctx, canvas);
  ctx.marble = marbleMesh(ctx.env.white); ctx.marble.scale.setScalar(R); scene.add(ctx.marble);

  const zones = [];
  for (const [i, make] of [createDoor, createCorridor, createShaft, createPit, createFinale].entries()) { const z = make(ctx); scene.add(z.group); zones.push(z); progress(0.8 + i * 0.03); await frame(); }
  const [door, , , pit] = zones;

  /* light */
  const hemi = new THREE.HemisphereLight('#ffffff', '#aab4cc', 0.5), sun = new THREE.DirectionalLight('#ffffff', 2), rim = new THREE.DirectionalLight('#6f93ff', 0);
  sun.castShadow = true; sun.shadow.mapSize.setScalar(low ? 1024 : 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.035; sun.shadow.radius = low ? 2.2 : 5; sun.shadow.camera.near = 1; sun.shadow.camera.far = 46;
  scene.add(hemi, sun, sun.target, rim, rim.target);
  const c = pitDir;
  const rigs = [ // focus, direction, shadow half-size, sun, hemi, rim
    { f: () => [-1.2, 3, 1.5], d: [-6.5, 9, 10], s: 10.5, k: [1.95, 0.48, 0] },
    { f: () => [camera.position.x + 0.6, 2.6, -8], d: [-4, 6.5, 10], s: 6.5, k: [2.3, 0.3, 1.5] },
    { f: () => [lerp(camera.position.x, S.x, 0.62), camera.position.y - 1.8, lerp(camera.position.z, S.z, 0.62)], d: () => { const x = camera.position.x - S.x, z = camera.position.z - S.z, l = Math.hypot(x, z) || 1; return [(x * 0.75 - z * 0.75) / l * 7, 9, (z * 0.75 + x * 0.75) / l * 7]; }, s: 7, k: [1.9, 0.32, 0.2] },
    { f: () => [S.x, PIT.floor, S.z], d: [c.x * 3 - c.z * 6, 13, c.z * 3 + c.x * 6], s: 9, k: [1.75, 0.42, 0] },
    { f: () => [S.x, ROOM.floor + 1.5, S.z], d: [c.x * 2.5 + c.z * 1.5, 13, c.z * 2.5 - c.x * 1.5], s: 6, k: [2.9, 0.12, 1.6] },
  ];
  const light = (t) => {
    const i = t < 0.93 ? 0 : t < 2.05 ? 1 : t < 3.03 ? 2 : t < 3.93 ? 3 : 4, r = rigs[i], f = r.f(), d = typeof r.d === 'function' ? r.d() : r.d, night = i === 3 ? pit.night : 0;
    const g = (r.s * 2) / sun.shadow.mapSize.x * 4, snap = (v) => Math.round(v / g) * g;
    sun.target.position.set(snap(f[0]), snap(f[1]), snap(f[2])); sun.position.copy(sun.target.position).add(new THREE.Vector3(...d).setLength(19));
    const sc = sun.shadow.camera; if (sc.right !== r.s) { sc.left = sc.bottom = -r.s; sc.right = sc.top = r.s; sc.updateProjectionMatrix(); }
    sun.intensity = lerp(r.k[0], 0.05, night); hemi.intensity = lerp(r.k[1], 0.035, night); rim.intensity = lerp(r.k[2], 2.6, night);
    rim.target.position.copy(sun.target.position); rim.position.copy(sun.target.position).add(new THREE.Vector3(-d[0], lerp(3, 0.9, night), -d[2]).setLength(12));
    scene.environmentIntensity = 1;
    ctx.nightK = night;
    const want = [ctx.env.white, ctx.env.dark, ctx.env.blue, ctx.env.white, ctx.env.dark][i]; if (ctx.marble.material.envMap !== want) ctx.marble.material.envMap = want;
  };
  const nightMats = []; zones[3].group.traverse((o) => { if (o.isMesh && o.material.envMapIntensity !== undefined && !nightMats.some((m) => m.m === o.material)) nightMats.push({ m: o.material, k: o.material.envMapIntensity }); });
  let nightWas = 0;

  /* targets */
  const type = THREE.HalfFloatType;
  const out = new THREE.WebGLRenderTarget(4, 4, { type, samples: low ? 4 : 0, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, depthBuffer: low });
  let ao = null, raw = null;
  if (!low) {
    raw = new THREE.WebGLRenderTarget(4, 4, { type, samples: 4, depthTexture: new THREE.DepthTexture(4, 4, THREE.UnsignedIntType) });
    ao = new N8AOPostPass(scene, camera, 4, 4); ao.setDepthTexture(raw.depthTexture);
    Object.assign(ao.configuration, { aoRadius: 0.95, distanceFalloff: 0.7, intensity: 2.6, aoSamples: 12, denoiseSamples: 6, denoiseRadius: 10, halfRes: true });
    ao.configuration.color = new THREE.Color('#0a1030');
  }
  const glass = createGlass(renderer);
  let W = 0, H = 0, px = 1, quality = 1;
  const resize = () => {
    W = innerWidth; H = innerHeight; const cap = low ? 1.5 : 1.75;
    px = Math.min(devicePixelRatio || 1, cap) * quality; renderer.setPixelRatio(px); renderer.setSize(W, H, false);
    const w = canvas.width, h = canvas.height; out.setSize(w, h); raw?.setSize(w, h); ao?.setSize(w, h); glass.u.uRes.value.set(w, h); glass.u.uPx.value = px;
    camera.aspect = W / H; ctx.portrait = clamp((1.25 - camera.aspect) / 0.55); ctx.portrait1 = W / H <= 1;
    zones.forEach((z) => z.resize?.()); measure(); ctx.drag.snap();
  };

  /* scroll */
  const secs = [...document.querySelectorAll('main > section')]; let tops = [], end = 1;
  const measure = () => { const vh = document.querySelector('.stage').offsetHeight; secs.forEach((s) => { s.style.height = `${(s.dataset.h / 100) * vh}px`; }); tops = secs.map((s) => s.offsetTop); end = document.documentElement.scrollHeight - innerHeight; tops.push(end); };
  const yToT = (y) => { let i = 0; while (i < 4 && y >= tops[i + 1]) i++; return i + clamp((y - tops[i]) / (tops[i + 1] - tops[i])); };
  const tToY = (t) => { const i = Math.min(4, Math.floor(t)); return lerp(tops[i], tops[i + 1], t - i); };
  history.scrollRestoration = 'manual';
  const lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.95, syncTouch: false });
  let fade = 0, fadeTo = 0, pending = null;
  const marks = { work: 1.02, process: 2.1, pit: 3.24, contact: 4.62 };
  ctx.go = (k) => {
    if (k === 'open') { lenis.scrollTo(tToY(1.03), { duration: 5.2, easing: (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2) }); ctx.sound.clunk(); return; }
    pending = k in marks ? marks[k] : +k; glass.u.uFadeC.value.set(pending === 0 || pending === marks.pit ? '#e6eaf1' : '#0a0b10').convertLinearToSRGB(); fadeTo = 1;
  };
  ctx.scrub = (d) => lenis.scrollTo(clamp((lenis.targetScroll ?? scrollY) + d * end, 0, end), { immediate: false });

  const ui = createUI(ctx);
  resize(); addEventListener('resize', resize);
  document.addEventListener('keydown', (e) => { if (e.target.closest('input,[role=slider]')) return; if (e.key === 'Home') { e.preventDefault(); ctx.go('0'); } if (e.key === 'End') { e.preventDefault(); ctx.go('contact'); } });

  /* loop */
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 32, roll: 0 }, palm = new THREE.Vector3(), mp = new THREE.Vector3(), lm = new THREE.Vector3(), mv = new THREE.Vector3(), rollQ = new THREE.Quaternion(), ax = new THREE.Vector3();
  const mouse = new THREE.Vector2(), drop = new THREE.Vector3(-200, -200, 0);
  const fixed = q.has('t') ? +q.get('t') : null; if (fixed !== null) scrollTo(0, tToY(fixed));
  let t = yToT(scrollY), last = performance.now(), time = 0, slow = 0, count = 0, budget = 0, first = true;

  function draw(dt) {
    time += dt; ctx.t = t;
    for (const z of zones) z.group.visible = t >= z.range[0] && t <= z.range[1];
    cameraAt(t, ctx.portrait, cam);
    const vf = camera.aspect < 1 ? lerp(1, [1, 1.26, 1.18, 1.62, 1.44][Math.min(4, Math.floor(t))], t < 1 ? 0 : Math.min(1, (t - Math.floor(t)) * 9 + (t > 1.1 ? 0.0 : 0))) : camera.aspect > 2 ? 1 : 1;
    ctx.fovK = damp(ctx.fovK ?? vf, vf, first ? 1e3 : 5, dt);
    camera.fov = Math.min(80, cam.fov * ctx.fovK);
    mouse.x = damp(mouse.x, ctx.pointerSeen ? (ctx.pointer.x / W - 0.5) * 2 : 0, 3, dt); mouse.y = damp(mouse.y, ctx.pointerSeen ? (ctx.pointer.y / H - 0.5) * 2 : 0, 3, dt);
    camera.position.copy(cam.pos); camera.up.set(0, 1, 0); camera.lookAt(cam.look);
    const par = t > 3.7 && t < 4.2 ? 0 : t < 0.85 ? 0.42 : 0.14; camera.translateX(mouse.x * par); camera.translateY(-mouse.y * par * 0.6); camera.lookAt(cam.look); camera.rotateZ(cam.roll);
    const sw = shiftWide(t), sx = sw[0], st = shiftTall(t); const P = ctx.portrait;
    camera.setViewOffset(W, H, -lerp(sx, st[0], P) * W, lerp(sw[1], st[1], P) * H, W, H);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();

    if (door.group.visible) { door.update(t, dt, time); ctx.palm(palm); }
    marbleAt(t, palm, mp); lm.copy(ctx.marble.position); ctx.marble.position.copy(mp); mv.copy(mp).sub(lm); const d = mv.length();
    if (!first && d > 1e-4 && d < 6) { ax.set(mv.z, Math.abs(mv.y) > Math.abs(mv.x) + Math.abs(mv.z) ? 0.4 * d : 0, -mv.x); if (ax.lengthSq() > 1e-9) { ax.normalize(); rollQ.setFromAxisAngle(ax, d / R); ctx.marble.quaternion.premultiply(rollQ); } }
    ctx.marble.scale.setScalar(R * (t < 0.7 ? 1.12 : t > 3.72 ? lerp(1, 1.35, step(3.72, 4, t)) : t > 3 ? 1.5 * 0.9 : 1));
    for (const z of zones) if (z !== door && z.group.visible) z.update(t, dt, time);
    ctx.drag.update(dt, time);
    light(t);
    if (Math.abs(pit.night - nightWas) > 0.002) { nightWas = pit.night; nightMats.forEach((n) => { n.m.envMapIntensity = n.k * lerp(1, 0.07, nightWas); }); }
    scene.background = null; renderer.setClearColor(t < 0.95 ? '#dfe4ec' : '#050609', 1);

    ui.update(t, clamp(fixed !== null && first ? tToY(t) / end : scrollY / end));
    const small = drop.z; drop.x = damp(drop.x, ctx.pointer.x, 13, dt); drop.y = damp(drop.y, ctx.pointer.y, 13, dt); drop.z = damp(small, ctx.pointerSeen && !coarse && !ctx.drag.busy ? 1 : 0, 6, dt);
    glass.u.uDrop.value.set(drop.x * px, drop.y * px, 27 * px, drop.z);
    glass.u.uFade.value = fade;
    glass.layout(ui.panes, px);
    glass.u.uExp.value = t > 3 && t < 3.9 ? lerp(1.02, 1.1, pit.night) : 1.02;

    if (ao) { renderer.setRenderTarget(raw); renderer.clear(); renderer.render(scene, camera); ao.render(renderer, raw, out); } else { renderer.setRenderTarget(out); renderer.clear(); renderer.render(scene, camera); }
    glass.render(out.texture, time);
    first = false;
  }

  /* warm up: compile every room before the loader lifts */
  t = fixed ?? t; ctx.t = t;
  zones.forEach((z) => { z.group.visible = true; }); renderer.setRenderTarget(out); light(0);
  await renderer.compileAsync(scene, camera).catch(() => {});
  progress(0.97); await frame();
  if (!q.has('fast')) for (const w of [0.9, 1.2, 2.3, 3.3, 4.6]) { t = w; draw(0.016); first = true; await frame(); }
  t = fixed ?? yToT(scrollY); first = true; draw(0.016); progress(1); ctx.ready = true; loader.classList.add('done');

  function loop(now) {
    requestAnimationFrame(loop);
    if (document.hidden) { last = now; return; }
    const ms = now - last, dt = Math.min(0.05, ms / 1000); last = now;
    lenis.raf(now);
    fade = damp(fade, fadeTo, 11, dt);
    if (pending !== null && fade > 0.985) { fade = 1; const y = tToY(pending); lenis.scrollTo(y, { immediate: true, force: true }); scrollTo(0, y); t = pending; pending = null; fadeTo = 0; first = true; }
    if (fixed === null || ctx.moved) t = damp(t, yToT(scrollY), coarse ? 11 : 16, dt); if (Math.abs(t - yToT(scrollY)) < 1e-5) t = yToT(scrollY);
    draw(dt);
    // Trade resolution for smoothness when a device can't keep up, and give it back when it can.
    if (fixed === null && !q.has('high')) { budget += ms; if (++count === 45) { const avg = budget / 45; budget = count = 0; if (avg > 24 && avg < 400) slow++; else if (avg < 15) slow = Math.max(0, slow - 0.25); if (slow >= 2 && quality > 0.55) { quality *= 0.84; slow = 0; if (quality < 0.75 && ao) { ao.configuration.aoSamples = 8; } resize(); } } }
  }
  requestAnimationFrame((n) => { last = n; loop(n); });
  // Handy when testing: jump to any point of the timeline.
  window.vault = { at: (v) => { ctx.moved = true; const y = tToY(v); lenis.scrollTo(y, { immediate: true, force: true }); scrollTo(0, y); t = v; first = true; }, ctx, settle: (n) => { for (let i = 0; i < n; i++) pit.update(3.4, 1 / 60, 0); }, step: (v, n = 1, dt = 0.033) => { t = v; for (let i = 0; i < n; i++) draw(dt); } };
}
