import * as THREE from 'three';
import { clamp, inv, lerp, smooth, step, track } from './util.js';

// One world, one timeline. Whole numbers of t are section starts:
// 0 door, 1 boxes (sideways), 2 shaft (spiral down), 3 pit, 4 contact.
export const BAYS = 6, bayX = (i) => 6 + i * 7.6, bayT = (i) => 1.15 + i * 0.143;
export const WALL_Z = -9.4, BAY_Y = 2.75;
export const END_X = 50.6;                    // portal between the black room and the shaft
export const S = { x: 60, z: -7.5, r: 10, top: 9, turns: 6, y0: 0.6, y1: -30, bottom: -31, chute: 3.5 };
export const PIT = { floor: -40, r: 12.5, dish: 6.4, hole: 1.25 };
export const ROOM = { floor: -56, hand: -53.2 };

const PORTAL = { y: 2.75, z: -1.6 };
const TH0 = Math.atan2(PORTAL.z - S.z, END_X - S.x), TURN = Math.PI * 3; // camera makes 1.5 turns
const TH1 = TH0 - TURN;
export const camAngle = (u) => TH0 - TURN * u;

/* ---------- marble ---------- */
const v3 = (x, y, z) => new THREE.Vector3(x, y, z);
export const R = 0.32;
const railY = 1.1 + R, railZ = -7.0;
export const spiralA0 = TH0 - 0.35;
const spiral = (u, out) => { // u 0..1 down the chute
  const a = spiralA0 - u * S.turns * Math.PI * 2;
  return out.set(S.x + Math.cos(a) * S.chute, lerp(S.y0, S.y1, u) + R, S.z + Math.sin(a) * S.chute);
};
const sp0 = spiral(0, v3(0, 0, 0)), sp1 = spiral(0.012, v3(0, 0, 0));
const dir = sp1.clone().sub(sp0).normalize();
export const railCurve = new THREE.CatmullRomCurve3([
  v3(3, railY, railZ), v3(10, railY, railZ), v3(20, railY, railZ), v3(30, railY, railZ), v3(40, railY, railZ), v3(45.5, railY, railZ),
  v3(48.6, railY + 0.02, -5.2), v3(50.6, railY + 0.05, -3.1), v3(52.8, railY - 0.02, -2.2),
  sp0.clone().addScaledVector(dir, -1.7).add(v3(0, 0.12, 0)), sp0.clone(),
], false, 'centripetal');
export const railLen = railCurve.getLength();
railCurve.arcLengthDivisions = 600; railCurve.updateArcLengths();
const railU = (x) => { // where on the rail a given x sits (rail is straight until x=45)
  return clamp((x - 3) / railLen);
};

const arc = (a, b, h, u, out) => out.lerpVectors(a, b, u).setY(lerp(a.y, b.y, u) + 4 * h * u * (1 - u));

export const finalPalm = new THREE.Vector3(S.x, ROOM.floor + 3.05, S.z); // updated by the finale once the hand is placed

/* ---------- side-scroll ---------- */
const hold = 0.034;
export function camX(t) { // moves to each box, then lingers with a slow drift
  let x = lerp(1.2, bayX(0), step(0.98, bayT(0) - hold, t));
  for (let i = 0; i < BAYS - 1; i++) x = lerp(x, bayX(i + 1), step(bayT(i) + hold, bayT(i + 1) - hold, t));
  return x + 0.0;
}

const _a = v3(0, 0, 0), _b = v3(0, 0, 0);
export function marbleAt(t, palm, out) {
  if (t < 0.7) return out.copy(palm);
  const sill = _a.set(0.15, 0.6 + R, -0.3);
  if (t < 0.81) return arc(palm, sill, 1.7, inv(0.7, 0.81, t), out);
  const start = _b.copy(railCurve.getPointAt(0));
  if (t < 0.93) return arc(sill, start, 1.25, inv(0.81, 0.93, t), out);
  if (t < 2.13) {
    const lead = lerp(0.2, -1.35, step(1.0, 1.1, t));
    let u = railU(Math.max(3, camX(t) + lead - 1.2 * (1 - step(0.93, 1.05, t))));
    u = lerp(railU(3), u, step(0.93, 1.0, t));
    const last = railU(bayX(BAYS - 1) - 1.35);
    if (t > bayT(BAYS - 1) + hold) u = lerp(last, 1, smooth(inv(bayT(BAYS - 1) + hold, 2.13, t)) * 0.65 + inv(bayT(BAYS - 1) + hold, 2.13, t) * 0.35);
    return railCurve.getPointAt(clamp(u), out);
  }
  if (t < 2.95) return spiral(inv(2.13, 2.95, t), out);
  const end = spiral(1, _a), mouth = _b.set(S.x, PIT.floor + 7.2, S.z);
  if (t < 3.06) return arc(end, mouth, 0.7, inv(2.95, 3.06, t), out);
  const drop = v3(S.x, PIT.floor + 4.6, S.z);
  if (t < 3.72) return out.lerpVectors(mouth, drop, step(3.06, 3.2, t));
  // through the floor, into the dark room, onto the palm
  const land = finalPalm, top = PIT.floor + 4.6;
  if (t < 4.08) return out.set(S.x, lerp(top, land.y, inv(3.72, 4.08, t) ** 2), S.z);
  const b = inv(4.08, 4.3, t), hop = Math.abs(Math.sin(b * Math.PI * 2)) * (1 - b) ** 2 * 1.1;
  return out.copy(land).setY(land.y + hop);
}
export { spiral };

/* ---------- camera ---------- */
// t, pos xyz, target xyz, fov
const wide = track([
  [0, -3.0, 3.45, 15.3, -2.62, 3.42, 0, 32],
  [0.2, -2.6, 3.4, 14.2, -1.9, 3.3, 0, 32],
  [0.46, -1.9, 3.2, 11.2, -0.5, 3.15, 0, 33],
  [0.7, -1.15, 3.05, 8.8, 0.1, 2.75, 0, 35],
  [0.86, -0.15, 3.0, 3.2, 1.3, 2.35, -6, 38],
  [1.02, 1.2, 2.85, -1.6, 3.0, 2.5, WALL_Z, 38],
]);
const tall = track([
  [0, 0, 3.6, 18.6, 0, 3.6, 0, 46],
  [0.2, 0, 3.5, 16.4, 0, 3.45, 0, 45.5],
  [0.46, -0.3, 3.2, 13, 0, 3.15, 0, 45],
  [0.7, -0.4, 3.05, 9.6, 0.05, 2.75, 0, 46],
  [0.86, -0.1, 3.0, 3.2, 1.0, 2.35, -6, 46],
  [1.02, 1.2, 2.85, -1.6, 2.4, 2.5, WALL_Z, 46],
]);
const work = (t, p, port) => {
  const x = camX(t), v = (camX(t + 0.012) - camX(t - 0.012)) / 0.024, lean = clamp(v / 150, -1, 1);
  p.pos.set(x, BAY_Y + 0.05, -1.6 + Math.abs(lean) * 0.5);
  p.look.set(x + lean * 2.6, BAY_Y - 0.12, WALL_Z);
  p.fov = 34; p.roll = -lean * 0.035;
};
const shaft = (t, p) => {
  const u = inv(2.06, 2.98, t), a = camAngle(u), y = lerp(PORTAL.y, S.y1 + 3.4, u);
  const r = lerp(9.5, 8.7, step(0, 0.12, u));
  p.pos.set(S.x + Math.cos(a) * r, y, S.z + Math.sin(a) * r);
  const dip = lerp(0.6, 2.5, step(0, 0.12, u));
  p.look.set(S.x + Math.cos(a) * 1.2, y - dip, S.z + Math.sin(a) * 1.2);
  p.fov = 46; p.roll = 0;
};
const c1 = Math.cos(TH1), s1 = Math.sin(TH1);
export const pitDir = { x: c1, z: s1 };
const rad = (r, y) => [S.x + c1 * r, y, S.z + s1 * r];
const pit = track([
  [2.98, ...rad(8.7, S.y1 + 3.4), ...rad(1.2, S.y1 + 0.9), 46],
  [3.2, ...rad(9.7, PIT.floor + 8.8), ...rad(0.4, PIT.floor + 0.7), 42],
  [3.62, ...rad(9.5, PIT.floor + 8.6), ...rad(0.4, PIT.floor + 0.7), 42],
  [3.84, ...rad(1.1, PIT.floor + 6.6), ...rad(0.0, PIT.floor), 44],
  [3.98, ...rad(0.35, PIT.floor - 0.9), ...rad(-0.35, PIT.floor - 5), 46],
  [4.16, ...rad(3.4, ROOM.floor + 7.4), ...rad(-0.4, ROOM.floor + 2.4), 42],
  [4.46, ...rad(11.3, ROOM.floor + 3.9), ...rad(0, ROOM.floor + 3.0), 34],
  [5, ...rad(11, ROOM.floor + 3.8), ...rad(0, ROOM.floor + 3.0), 34],
]);

const A = { pos: v3(0, 0, 0), look: v3(0, 0, 0), fov: 40, roll: 0 }, B = { pos: v3(0, 0, 0), look: v3(0, 0, 0), fov: 40, roll: 0 };
const put = (p, k) => { p.pos.set(k[0], k[1], k[2]); p.look.set(k[3], k[4], k[5]); p.fov = k[6]; p.roll = 0; };
const mix = (a, b, k) => { a.pos.lerp(b.pos, k); a.look.lerp(b.look, k); a.fov = lerp(a.fov, b.fov, k); a.roll = lerp(a.roll, b.roll, k); };

export function cameraAt(t, portrait, out) {
  if (t < 1.02) {
    put(A, wide(t)); if (portrait > 0) { put(B, tall(t)); mix(A, B, portrait); }
    if (t > 0.9) { work(t, B, portrait); mix(A, B, step(0.9, 1.02, t)); }
  } else if (t < 1.93) work(t, A, portrait);
  else if (t < 2.98) {
    shaft(t, A);
    if (t < 2.12) { // out of the last box, sideways through the portal, into the drop
      const u = inv(1.93, 2.12, t);
      work(1.93, B, portrait);
      const x0 = B.pos.x, k = smooth(u);
      B.pos.set(lerp(x0, END_X + 1.2, k), PORTAL.y + 0.05, -1.6);
      const turn = step(0.12, 0.85, u);
      B.look.set(B.pos.x + Math.sin(turn * 1.05) * 8, PORTAL.y - 0.12 - turn * 0.5, -1.6 - Math.cos(turn * 1.05) * 7.8);
      B.fov = lerp(34, 46, k);
      mix(B, A, step(0.62, 1, u));
      A.pos.copy(B.pos); A.look.copy(B.look); A.fov = B.fov; A.roll = 0;
    }
  } else put(A, pit(t));
  out.pos.copy(A.pos); out.look.copy(A.look); out.fov = A.fov; out.roll = A.roll;
  return out;
}
