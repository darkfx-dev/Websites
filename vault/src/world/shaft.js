import * as THREE from 'three';
import { C, clay, glow } from './materials.js';
import { shadow, turned } from './shapes.js';
import { bundles, mesh, token } from './objects.js';
import { END_X, S, spiral, spiralA0, tokenAngle, tokenAt } from '../layout.js';
import { stations } from '../content.js';
import { stationT } from '../timing.js';
import { RoundedBoxGeometry } from './shapes.js';
import { damp, inv, lerp, outBack, clamp } from '../util.js';

// Sweeps a 2D profile (radial offset, height) along the helix.
function helix(profile, u0, u1, seg) {
  const pos = [], idx = [], n = profile.length, p = new THREE.Vector3();
  for (let i = 0; i <= seg; i++) {
    const u = lerp(u0, u1, i / seg), a = spiralA0 - u * S.turns * Math.PI * 2;
    spiral(u, p);
    for (const [r, h] of profile) pos.push(S.x + Math.cos(a) * (S.chute + r), p.y - 0.32 + h, S.z + Math.sin(a) * (S.chute + r));
  }
  for (let i = 0; i < seg; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j, b = a + n; idx.push(a, a + 1, b, b, a + 1, b + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function* createShaft(ctx) {
  const { env, low } = ctx, g = new THREE.Group(), B = env.blue;
  const wallM = clay('#1230c8', { env: B, envI: 0.85, coat: 0.15, rim: 0 }); wallM.side = THREE.BackSide;
  const gap = Math.atan2(-1.6 - S.z, END_X - S.x);
  const H = S.top - S.bottom;
  // open towards the black room at the top, closed below it
  const cyl = (y0, y1, cut) => {
    const geo = new THREE.CylinderGeometry(S.r + 0.5, S.r + 0.5, y1 - y0, 160, 1, true, cut ? Math.PI / 2 - gap + 0.29 : 0, cut ? Math.PI * 2 - 0.58 : Math.PI * 2);
    return mesh(geo, wallM, S.x, (y0 + y1) / 2, S.z);
  };
  g.add(cyl(-0.4, S.top, true), cyl(S.bottom, -0.4, false));
  g.add(mesh(new THREE.CircleGeometry(S.r + 0.5, 64).rotateX(Math.PI / 2), clay('#dfe6ff', { env: B, simple: true }), S.x, S.top, S.z));

  // Pin wall: thousands of clay pegs that swell where the marble goes by.
  const rows = low ? 26 : 38, cols = low ? 46 : 64, pegs = [], uM = { value: new THREE.Vector3() }, uT = { value: 0 };
  const pegM = clay('#ffffff', { env: B, envI: 0.95, coat: 0.25, rim: 0.12, rimColor: '#9dbbff' });
  const prev = pegM.onBeforeCompile;
  pegM.onBeforeCompile = (s) => {
    prev(s); s.uniforms.uM = uM; s.uniforms.uT = uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uM;uniform float uT;varying float vP;').replace('#include <begin_vertex>', `
      vec3 transformed=vec3(position); vClay=position;
      vec3 c0=(instanceMatrix*vec4(0.,0.,0.,1.)).xyz; float yy=c0.y-uM.y;
      float d=length(vec3(c0.xz-(vec2(${S.x.toFixed(1)},${S.z.toFixed(1)})+normalize(uM.xz-vec2(${S.x.toFixed(1)},${S.z.toFixed(1)}))*10.),yy)*vec3(1.,1.,1.));
      vP=exp(-d*d*.055); float w=sin(c0.y*.55+atan(c0.z-(${S.z.toFixed(1)}),c0.x-(${S.x.toFixed(1)}))*3.+uT*.7)*.5+.5;
      transformed.z*=1.+vP*4.2+w*.55;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vP;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb=mix(diffuseColor.rgb,vec3(.86,.91,1.),vP*.92);');
  };
  pegM.customProgramCacheKey = () => 'peg' + low;
  const M = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), cc = new THREE.Color(), one = new THREE.Vector3(1, 1, 1);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const a = ((c + (r % 2) * 0.5) / cols) * Math.PI * 2, y = lerp(S.bottom + 0.6, S.top - 1, r / (rows - 1));
    const da = Math.abs(((a - gap + Math.PI * 5) % (Math.PI * 2)) - Math.PI);
    if (y > -1.6 && (da < 0.4 || S.x + Math.cos(a) * (S.r + 0.5) < END_X + 0.35)) continue; // keep the doorway clear
    pegs.push([a, y]);
  }
  const sz = (Math.PI * 2 * S.r) / cols;
  // bundled by height; `grow` leaves room for the pegs that swell
  g.add(bundles(turned([[sz * 0.4, 0], [sz * 0.4, 0.3], [0, 0.32]], { r: 0.1, seg: low ? 14 : 18, n: 2 }), pegM, pegs, ([a, y]) => `${Math.floor(y / 4)}|${Math.floor(((a + Math.PI) / Math.PI) * 3) % 6}`, (peg, j, [a, y], i) => {
    e.set(0, -a - Math.PI / 2, 0); q.setFromEuler(e);
    peg.setMatrixAt(j, M.compose(new THREE.Vector3(S.x + Math.cos(a) * (S.r + 0.42), y, S.z + Math.sin(a) * (S.r + 0.42)), q, one));
    peg.setColorAt(j, cc.set((i * 7919) % 23 === 0 ? '#6f95ff' : (i * 104729) % 5 === 0 ? '#1240dd' : '#1746f5'));
  }, 1.6));

  yield;
  // Column and chute.
  const white = clay('#e9edf5', { env: B, envI: 0.8, dent: 0.35, scale: 0.9, rim: 0.08, rimColor: '#dfe8ff' }); 
  g.add(mesh(new THREE.CylinderGeometry(1.15, 1.15, S.top - S.y1 + 2.4, 64), white, S.x, (S.top + S.y1 - 2.4) / 2, S.z));
  g.add(mesh(turned([[0, -0.5], [0.7, -0.45, 0.2], [1.15, 0, 0.5], [1.15, 0.4]], { seg: 64, n: 10 }).rotateX(-Math.PI / 2), white, S.x, S.y1 - 2.4 - 0.35, S.z));
  const k = 0.5, prof = [];
  for (let i = 0; i <= 12; i++) { const a = Math.PI * (1 + i / 12); prof.push([Math.cos(a) * k, k + Math.sin(a) * k + 0.02]); } // inside of the trough
  for (let i = 1; i <= 6; i++) { const a = Math.PI - (i / 6) * Math.PI; prof.push([k + 0.08 + Math.cos(a) * 0.08, k + 0.02 + Math.sin(a) * 0.08]); }
  for (let i = 0; i <= 12; i++) { const a = -(i / 12) * Math.PI; prof.push([Math.cos(a) * (k + 0.16), k - 0.02 + Math.sin(a) * (k + 0.16)]); }
  for (let i = 1; i <= 6; i++) { const a = Math.PI - (i / 6) * Math.PI; prof.push([-k - 0.08 + Math.cos(a) * 0.08, k + 0.02 + Math.sin(a) * 0.08]); }
  const chute = mesh(helix(prof, 0, 1, low ? 300 : 700), white); chute.material.side = THREE.DoubleSide; g.add(chute);
  yield;
  const groove = mesh(helix([[-0.07, 0.035], [0.07, 0.035]], 0, 1, low ? 240 : 500), clay(C.sky, { env: B, simple: true })); groove.material.side = THREE.DoubleSide; g.add(groove);
  const arms = 36, arm = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.13, 2.1, low ? 3 : 6, low ? 10 : 18).rotateZ(Math.PI / 2), white, arms), p = new THREE.Vector3();
  for (let i = 0; i < arms; i++) { const u = (i + 0.5) / arms, a = spiralA0 - u * S.turns * Math.PI * 2; spiral(u, p); e.set(0, -a, 0); q.setFromEuler(e); arm.setMatrixAt(i, M.compose(new THREE.Vector3(S.x + Math.cos(a) * 1.95, p.y - 0.42, S.z + Math.sin(a) * 1.95), q, one)); }
  g.add(arm);
  shadow(chute); arm.castShadow = arm.receiveShadow = true;

  yield;
  // Four sculptures, each parked where the camera will be looking.
  const toks = stations.map((s, i) => {
    const a = tokenAngle(i), at = tokenAt(i, new THREE.Vector3()), y = at.y;
    const o = token(s.id, B), w = new THREE.Group(), pad = mesh(turned([[0, -0.12], [0.95, -0.12], [0.95, 0.12], [0, 0.12]], { r: 0.1, seg: 80 }).rotateX(-Math.PI / 2), clay('#0d0f16', { env: B, coat: 1, roughness: 0.35 }), 0, -1.12, 0);
    w.add(o, pad); w.position.copy(at); w.rotation.y = -a + Math.PI / 2; g.add(w); shadow(w);
    const st = { yaw: 0, vy: 0, pitch: 0, vp: 0 };
    ctx.drag.add({ zone: 2, obj: w, r: 1.1, mode: 'spin', spin: st, active: () => Math.abs(ctx.t - stationT(i)) < 0.09 });
    return { o, w, st, id: s.id, y };
  });
  g.traverse((o) => { if (o.isMesh) o.receiveShadow = true; });
  wallM.shadowSide = THREE.BackSide;

  return {
    group: g, range: [1.55, 3.3],
    update(t, dt, time) {
      uM.value.copy(ctx.marble.position); uT.value = time;
      toks.forEach((v, i) => {
        const d = t - stationT(i), a = outBack(inv(-0.1, -0.03, d), 1.2) * (1 - inv(0.075, 0.11, d));
        v.w.visible = a > 0.01; if (!v.w.visible) return;
        v.w.scale.setScalar(Math.max(0.001, a)); v.w.position.y = v.y + Math.sin(time * 1.2 + i) * 0.05;
        v.st.yaw += v.st.vy * dt; if (!v.st.held) v.st.vy = damp(v.st.vy, 0, 1.6, dt);
        v.o.rotation.y = v.st.yaw + Math.sin(time * 0.5 + i) * 0.25 + clamp(d * 5, -1, 1) * 0.8;
        if (v.id === 'shape') v.o.userData.live.position.y = 0.5 + Math.abs(Math.sin(time * 1.6)) * 0.16;
        if (v.id === 'light') v.o.userData.bulb.emissiveIntensity = 0.55 + Math.sin(time * 2) * 0.3;
        if (v.id === 'move') { const s = 1 + Math.sin(time * 4) * 0.16; v.o.userData.spring.scale.y = s; v.o.userData.spring.position.y = -0.7 + 0.55 * s; v.o.userData.top.position.y = -0.7 + 1.1 * s + 0.42; }
        if (v.id === 'build') v.o.userData.gear.rotation.z = time * 0.8;
      });
    },
  };
}
