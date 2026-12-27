import * as THREE from 'three';
import { clamp } from './util.js';

// Everything you can grab. Hit-testing is ray against spheres, so it costs nothing per frame.
export function createDrag(ctx, el) {
  const items = [], ray = new THREE.Raycaster(), nd = new THREE.Vector2(), v = new THREE.Vector3(), n = new THREE.Vector3(), plane = new THREE.Plane(), hit = new THREE.Vector3();
  let cur = null, last = { x: 0, y: 0, t: 0 }, off = new THREE.Vector3(), moved = 0;
  const at = (x, y) => { nd.set((x / ctx.W) * 2 - 1, 1 - (y / ctx.H) * 2); ray.setFromCamera(nd, ctx.camera); return ray.ray; };
  const centre = (it) => (it.center ? v.copy(it.center()) : it.obj.getWorldPosition(v));

  function pick(x, y) {
    if (!ctx.ready || ctx.cover > 0.2) return null;
    const r = at(x, y); let best = null, bd = 1e9;
    for (const it of items) {
      if (!it.active()) continue;
      if (it.pick) { const h = it.pick(r); if (h && h.d < bd) { bd = h.d; best = { it, ...h }; } continue; }
      if (it.obj && !it.obj.visible) continue;
      const c = centre(it); if (r.distanceSqToPoint(c) < it.r * it.r) { const d = c.distanceTo(r.origin); if (d < bd) { bd = d; best = { it, d }; } }
    }
    return best;
  }
  function down(x, y) {
    const h = pick(x, y); if (!h) return false;
    cur = h; moved = 0; last = { x, y, t: performance.now() };
    const it = h.it; api.busy = true; document.body.classList.add('grabbing');
    if (it.mode === 'throw' || it.mode === 'body') {
      const c = it.mode === 'body' ? h.point : centre(it).clone();
      ctx.camera.getWorldDirection(n); plane.setFromNormalAndCoplanarPoint(n, c);
      if (it.mode === 'body') it.grab(h, c);
      else { ray.ray.intersectPlane(plane, hit); off.copy(it.obj.position).sub(hit); it.held = true; it.target = (it.target ?? new THREE.Vector3()).copy(it.obj.position); }
    }
    if (it.mode === 'spin') it.spin.held = true;
    if (it.mode === 'dial') { const c = centre(it).project(ctx.camera); h.cx = (c.x * 0.5 + 0.5) * ctx.W; h.cy = (0.5 - c.y * 0.5) * ctx.H; h.a = Math.atan2(y - h.cy, x - h.cx); }
    ctx.sound?.unlock(); ctx.sound?.pop(0.5);
    return true;
  }
  function move(x, y) {
    if (!cur) return;
    const it = cur.it, now = performance.now(), dt = Math.max(8, now - last.t) / 1000, dx = x - last.x, dy = y - last.y;
    moved += Math.abs(dx) + Math.abs(dy);
    if (it.mode === 'throw' || it.mode === 'body') {
      at(x, y); if (ray.ray.intersectPlane(plane, hit)) it.mode === 'body' ? it.drag(hit) : it.target.copy(hit).add(off);
    } else if (it.mode === 'spin') {
      const k = 0.0095; it.spin.yaw += dx * k; it.spin.pitch = clamp(it.spin.pitch + dy * k * 0.7, -0.9, 0.9);
      it.spin.vy = it.spin.vy * 0.6 + (dx * k / dt) * 0.4; it.spin.vp = 0;
    } else if (it.mode === 'dial') {
      const a = Math.atan2(y - cur.cy, x - cur.cx); let d = a - cur.a; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; cur.a = a; it.onTurn(-d);
    }
    last = { x, y, t: now };
  }
  function up() {
    if (!cur) return;
    const it = cur.it; if (it.spin) it.spin.held = false; it.held = false; it.release?.();
    if (moved < 6) it.onTap?.();
    cur = null; api.busy = false; document.body.classList.remove('grabbing');
  }

  const ui = (t) => t.closest?.('a,button,input,[role=slider],[data-solid]');
  let id = null, over, grab = false;
  addEventListener('pointerdown', (e) => { if (e.button || ui(e.target) || e.pointerType === 'touch') return; if (down(e.clientX, e.clientY)) { id = e.pointerId; e.preventDefault(); getSelection()?.removeAllRanges(); } });
  addEventListener('pointermove', (e) => {
    if (e.pointerType === 'touch') return;
    ctx.pointer.set(e.clientX, e.clientY); ctx.pointerSeen = true;
    if (cur && e.pointerId === id) move(e.clientX, e.clientY);
    else if (!cur) over = ui(e.target) ? null : e;
  });
  addEventListener('pointerup', up); addEventListener('pointercancel', up); addEventListener('blur', up);
  // Touch. Things you throw are grabbed at once. Things you only turn fill half a phone screen,
  // so they wait for the first few pixels: sideways turns them, up or down scrolls the page.
  let wait = null;
  addEventListener('touchstart', (e) => {
    wait = null; if (e.touches.length !== 1 || ui(e.target)) { up(); return; }
    const { clientX: x, clientY: y } = e.touches[0], h = pick(x, y); if (!h) return;
    if (h.it.mode === 'spin' || h.it.mode === 'dial') { wait = { x, y }; return; }
    if (down(x, y)) { e.preventDefault(); ctx.pointer.set(x, y); }
  }, { passive: false });
  addEventListener('touchmove', (e) => {
    const { clientX: x, clientY: y } = e.touches[0];
    if (wait) {
      const dx = Math.abs(x - wait.x), dy = Math.abs(y - wait.y); if (dx + dy < 5) return;
      const w = wait; wait = null; if (dy >= dx || !e.cancelable || !down(w.x, w.y)) return;
    }
    if (!cur) return;
    if (e.cancelable) e.preventDefault(); ctx.pointer.set(x, y); move(x, y);
  }, { passive: false });
  addEventListener('touchend', () => { if (wait) { down(wait.x, wait.y); wait = null; } up(); });
  addEventListener('touchcancel', () => { wait = null; up(); });

  const f = new THREE.Vector3(), q = new THREE.Quaternion(), qr = new THREE.Quaternion(), ax = new THREE.Vector3(), eu = new THREE.Euler();
  const api = {
    busy: false, pick,
    snap() { items.forEach((it) => { if (it.mode === 'throw') it.fresh = true; }); },
    add(it) { if (it.mode === 'throw') { it.vel = new THREE.Vector3(); it.ang = new THREE.Vector3(); it.restQ = new THREE.Quaternion().setFromEuler(it.rest); } items.push(it); return it; },
    update(dt, time) {
      if (over !== undefined && !cur) { const g = !!over && !!pick(over.clientX, over.clientY); if (g !== grab) { grab = g; document.body.classList.toggle('grab', g); } over = undefined; }
      const h = Math.min(dt, 1 / 30);
      for (const it of items) {
        if (it.mode !== 'throw') continue;
        if (it.fresh) { it.fresh = false; it.obj.position.copy(it.home); it.obj.quaternion.copy(it.restQ); it.vel.set(0, 0, 0); it.ang.set(0, 0, 0); }
        const p = it.obj.position, bob = Math.sin(time * 0.9 + it.bob) * 0.09;
        if (it.held) f.copy(it.target).sub(p).multiplyScalar(190).addScaledVector(it.vel, -20);
        else f.copy(it.home).setY(it.home.y + bob).sub(p).multiplyScalar(15).addScaledVector(it.vel, -2.6);
        it.vel.addScaledVector(f, h); p.addScaledVector(it.vel, h);
        if (p.z < it.r * 0.8) { p.z = it.r * 0.8; it.vel.z *= -0.45; } // the wall is solid
        if (p.y < it.r * 0.7) { p.y = it.r * 0.7; it.vel.y *= -0.5; }
        it.ang.x += (it.vel.y * 0.5 - it.ang.x * 1.5) * h; it.ang.y += (it.vel.x * 0.9 - it.ang.y * 1.5) * h; it.ang.z += (-it.vel.x * 0.5 - it.ang.z * 1.5) * h;
        const w = it.ang.length();
        if (w > 1e-4) { q.setFromAxisAngle(ax.copy(it.ang).divideScalar(w), w * h * 3); it.obj.quaternion.premultiply(q); }
        qr.setFromEuler(eu.set(it.rest.x + Math.sin(time * 0.7 + it.bob) * 0.06, it.rest.y + Math.sin(time * 0.5 + it.bob) * 0.12, it.rest.z));
        it.obj.quaternion.slerp(qr, 1 - Math.exp(-(it.held ? 0.5 : 1.9) * h));
      }
    },
  };
  return api;
}
