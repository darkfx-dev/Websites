import * as THREE from 'three';
import { C, clay, glow, metal } from './materials.js';
import { shadow, turned } from './shapes.js';
import { mesh, model } from './objects.js';
import { PIT, R, ROOM, S, finalPalm, pitDir } from '../layout.js';
import { damp, inv, lerp, step } from '../util.js';

export function createFinale(ctx) {
  const { env } = ctx, g = new THREE.Group(), D = env.dark;
  g.position.set(S.x, ROOM.floor, S.z); g.rotation.y = Math.atan2(pitDir.x, pitDir.z);
  const H = PIT.floor - ROOM.floor;
  const black = new THREE.MeshStandardMaterial({ color: '#07080d', roughness: 0.36, metalness: 0.3, envMap: D, envMapIntensity: 0.4 });
  const wall = new THREE.MeshStandardMaterial({ color: '#0a0c13', roughness: 0.75, metalness: 0.2, envMap: D, envMapIntensity: 0.6, side: THREE.BackSide });
  g.add(mesh(new THREE.CircleGeometry(16, 96).rotateX(-Math.PI / 2), black));
  g.add(mesh(new THREE.CylinderGeometry(16, 16, H, 96, 1, true), wall, 0, H / 2, 0));
  g.add(mesh(new THREE.RingGeometry(PIT.hole, 16, 96).rotateX(Math.PI / 2), black, 0, H - 0.5, 0));
  g.add(mesh(new THREE.TorusGeometry(PIT.hole, 0.06, 12, 96).rotateX(Math.PI / 2), glow('#ffffff', 3.2), 0, H - 0.5, 0));

  // Rounded columns around the back wall catch the edge light.
  const cols = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.62, H - 1.5, 3, ctx.low ? 14 : 24), metal('#191c26', 0.35, D, 1), 40), M = new THREE.Matrix4();
  for (let i = 0; i < 40; i++) { const a = (i / 40) * Math.PI * 2; cols.setMatrixAt(i, M.makeTranslation(Math.cos(a) * 15.2, H / 2, Math.sin(a) * 15.2)); }
  g.add(cols);

  // Light falling through the hole.
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(PIT.hole * 0.95, 3.1, H - 0.5, 64, 1, true), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { k: { value: 1 } },
    vertexShader: 'varying vec3 n,v;varying float h;void main(){h=uv.y;vec4 p=modelViewMatrix*vec4(position,1.);n=normalize(normalMatrix*normal);v=normalize(-p.xyz);gl_Position=projectionMatrix*p;}',
    fragmentShader: 'varying vec3 n,v;varying float h;uniform float k;void main(){float f=pow(abs(dot(normalize(n),normalize(v))),2.2);gl_FragColor=vec4(vec3(.62,.74,1.)*f*k*(.05+.42*h*h),1.);}',
  }));
  beam.position.y = (H - 0.5) / 2; beam.userData.noShadow = true; g.add(beam);

  const plinth = (r, h) => mesh(turned([[0, 0], [r, 0], [r, h], [0, h]], { r: 0.1, seg: 96, n: 8 }).rotateX(-Math.PI / 2), clay(C.cobalt, { env: D, envI: 1, rim: 0.2, rimColor: '#7f9dff' }));
  const ring = mesh(new THREE.TorusGeometry(4.6, 0.035, 10, 160).rotateX(Math.PI / 2), glow('#4a74ff', 2.4), 0.9, 0.02, 0); g.add(ring);

  const hand = new THREE.Group(), hm = model(ctx, 'hand', { env: D, size: 3.4, color: '#f3f5fa', envI: 1.2 });
  hm.scale.x = -1; hand.add(hm); hand.position.set(0.12, 2.35, -0.42); hand.rotation.set(-0.75, 0.16, -0.12); g.add(hand);
  const phone = new THREE.Group(), pm = model(ctx, 'phone', { env: D, size: 2.25, envI: 1.25 }); phone.add(pm); phone.position.set(2.75, 1.55, 0.2); g.add(phone);
  const p1 = plinth(1.35, 0.6); p1.position.set(2.75, 0, 0.2); g.add(p1);
  const palm = new THREE.Vector3(-0.1, 0.1, 0.42).multiplyScalar(3.4 / 3.1);
  shadow(g); g.traverse((o) => { if (o.userData.noShadow || o.material === black || o.material === wall) o.castShadow = false; });

  let ring_ = 0; const st = { yaw: 0, vy: 0, pitch: 0, vp: 0 };
  ctx.ring = () => { ring_ = 1; ctx.sound?.ring(); };
  ctx.drag.add({ zone: 4, obj: phone, r: 1.25, mode: 'spin', spin: st, active: () => ctx.t > 4.35, onTap: () => ctx.ring() });
  const t0 = new THREE.Vector3();
  return {
    group: g, range: [3.55, 9],
    update(t, dt, time) {
      const hit = step(4.05, 4.1, t) * (1 - step(4.1, 4.3, t));
      hand.position.y = 2.35 - hit * 0.45 + Math.sin(time * 1.1) * 0.04;
      hand.updateWorldMatrix(true, false); hand.localToWorld(t0.copy(palm)); finalPalm.y = t0.y;
      hand.position.x += (S.x - t0.x) * Math.cos(g.rotation.y) - (S.z - t0.z) * Math.sin(g.rotation.y);
      hand.position.z += (S.x - t0.x) * Math.sin(g.rotation.y) + (S.z - t0.z) * Math.cos(g.rotation.y);
      ring_ = damp(ring_, 0, 1.3, dt);
      st.yaw += st.vy * dt; if (!st.held) { st.vy = damp(st.vy, 0, 1.6, dt); }
      phone.rotation.set(st.pitch * 0.5, -0.38 + st.yaw + Math.sin(time * 0.5) * 0.06, Math.sin(time * 46) * 0.05 * ring_);
      phone.position.x = lerp(2.6, 1.3, ctx.portrait); phone.position.z = lerp(0.2, 0.9, ctx.portrait); p1.position.x = phone.position.x; p1.position.z = phone.position.z;
    },
  };
}
