import * as THREE from 'three';
import { BAYS, BAY_Y, PIT, ROOM, S, WALL_Z, bayT, bayX, cameraAt, pitDir, stationT, tokenAt } from './layout.js';
import { lerp, track } from './util.js';

// Upright screens. Instead of hard-coded offsets, this measures the free area between the top bar
// and whatever sheet is showing, then works out the lens and shift that put the subject dead centre in it.
export function createFraming(ctx) {
  const cam = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 40, roll: 0 }, v = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
  const at = (x, y, z) => new THREE.Vector3(x, y, z);
  const solve = (t, pts, [top, bottom], { fov = 46, max = 72, pad = 20 } = {}) => {
    const { W, H } = ctx, cy = (top + bottom) / 2;
    if (!pts) return [t, fov, 0, (H / 2 - cy) / H];
    cameraAt(t, 1, cam); m.lookAt(cam.pos, cam.look, up); q.setFromRotationMatrix(m).invert();
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    for (const p of pts) { v.copy(p).sub(cam.pos).applyQuaternion(q); const x = v.x / -v.z, y = v.y / -v.z; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const s = Math.max(H / (2 * Math.tan((max * Math.PI) / 360)), Math.min((W - pad * 2) / (x1 - x0), (bottom - top) / (y1 - y0)));
    return [t, (Math.atan(H / (2 * s)) * 360) / Math.PI, (-(x0 + x1) / 2) * s / W, (H / 2 - cy - ((y0 + y1) / 2) * s) / H];
  };
  const ring = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2));
  const local = (a, y, b) => at(S.x + pitDir.x * b + pitDir.z * a, y, S.z + pitDir.z * b - pitDir.x * a); // a: sideways, b: towards the camera

  return (free) => { // free(kind) -> [top, bottom] in pixels
    const open = free(), box = (i) => [[-1.72, -1.72], [1.72, -1.72], [-1.72, 1.72], [1.72, 1.72]].map(([x, y]) => at(bayX(i) + x, BAY_Y + y, WALL_Z + 0.3));
    const keys = [
      solve(0, [...ring(12, (a) => at(Math.cos(a) * 3.35, 3.2 + Math.sin(a) * 3.35, 0)), at(0, 8.75, 0), at(-1.4, -0.05, 4.5)], free('hero'), { pad: 16 }),
      solve(0.2, null, open, { fov: 47 }), solve(0.46, null, open, { fov: 47 }), solve(0.72, null, open, { fov: 47 }), solve(0.88, null, open, { fov: 48 }),
      solve(1.03, null, free('head'), { fov: 54 }),
      ...Array.from({ length: BAYS }, (_, i) => solve(bayT(i), box(i), free('card'))),
      solve(2.0, null, open, { fov: 52 }), solve(2.11, null, free('head'), { fov: 54 }),
      ...[0, 1, 2, 3].map((i) => { const c = tokenAt(i, at(0, 0, 0)); return solve(stationT(i), ring(8, (a) => at(c.x + Math.cos(a) * 1.05, c.y - 1.25, c.z + Math.sin(a) * 1.05)).concat(ring(8, (a) => at(c.x + Math.cos(a) * 0.8, c.y + 1.15, c.z + Math.sin(a) * 0.8))), free('step')); }),
      solve(3.0, null, open, { fov: 54 }),
      ...[3.2, 3.42, 3.62].map((t) => solve(t, ring(16, (a) => local(Math.cos(a) * 4.35, PIT.floor + 0.3, Math.sin(a) * 4.35)).concat(ring(8, (a) => local(Math.cos(a) * 2.6, PIT.floor + 2.4, Math.sin(a) * 2.6))), free('console'))),
      solve(3.84, null, open, { fov: 56 }), solve(3.98, null, open, { fov: 56 }), solve(4.16, null, open, { fov: 54 }),
      ...[4.46, 5].map((t) => solve(t, [local(-1.95, ROOM.floor + 0.7, -0.4), local(-1.2, ROOM.floor + 3.9, -0.4), local(0.4, ROOM.floor + 4.1, -0.4), local(2.5, ROOM.floor + 0.05, 1.6), local(2.35, ROOM.floor + 2.7, 0.9)], free('call'))),
    ];
    return track(keys);
  };
}
