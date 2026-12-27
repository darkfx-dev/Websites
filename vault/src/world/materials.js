import * as THREE from 'three';

export const C = {
  white: '#f4f5f8', paper: '#e6e8ee', black: '#0a0b10', ink: '#14161d',
  cobalt: '#1746f5', deep: '#1038c8', navy: '#0a1450', sky: '#9dbbff',
};

const NOISE = /* glsl */ `
float h31(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.x+p.y)*p.z);}
float vnoise(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
 mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float clayH(vec3 p){return vnoise(p)*.6+vnoise(p*2.7+7.)*.25+vnoise(p*vec3(9.,3.,9.)+3.)*.08;}`;

// Clay: broad soft highlight, lit edges that glow a little like plasticine, and shallow thumb dents.
function clayPatch(mat, { rim = 0.22, rimColor = '#ffffff', dent = 0, scale = 3 }) {
  const u = { uRim: { value: new THREE.Color(rimColor).multiplyScalar(rim) }, uDent: { value: dent * 0.3 }, uDentScale: { value: scale } };
  mat.userData.u = u;
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vClay;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvClay = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vClay;uniform vec3 uRim;uniform float uDent,uDentScale;\n${dent ? NOISE : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      ${dent ? `{ vec3 q=vClay*uDentScale; float h0=clayH(q); vec2 e=vec2(.06,0.);
        vec3 g=vec3(clayH(q+e.xyy)-h0,clayH(q+e.yxy)-h0,clayH(q+e.yyx)-h0)/.06;
        vec3 sx=dFdx(vClay),sy=dFdy(vClay); vec3 px=dFdx(-vViewPosition),py=dFdy(-vViewPosition);
        float dx=dot(g,sx)*uDentScale,dy=dot(g,sy)*uDentScale; vec3 r1=cross(py,normal),r2=cross(normal,px); float det=dot(px,r1);
        vec3 sg=sign(det)*(dx*r1+dy*r2); normal=normalize(abs(det)*normal-uDent*length(px)/max(length(sx),1e-6)*sg/uDentScale); }` : ''}`)
      .replace('#include <opaque_fragment>', `float clayRim=pow(1.-saturate(dot(normal,normalize(vViewPosition))),2.6);
      outgoingLight+=uRim*clayRim*(.35+.65*saturate(normal.y*.5+.5))*(diffuseColor.rgb*.8+.2);
      #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'clay' + (dent ? 1 : 0);
  return mat;
}

let tier = 'high';
export const setTier = (t) => { tier = t; };

export function clay(color, o = {}) {
  const base = { color, roughness: o.roughness ?? 0.58, metalness: 0, envMap: o.env ?? null, envMapIntensity: o.envI ?? 1, map: o.map ?? null, vertexColors: !!o.vertexColors };
  const m = tier === 'high' && !o.simple
    ? new THREE.MeshPhysicalMaterial({ ...base, clearcoat: o.coat ?? 0.35, clearcoatRoughness: 0.42 })
    : new THREE.MeshStandardMaterial(base);
  return clayPatch(m, { rim: o.rim ?? 0.22, rimColor: o.rimColor, dent: tier === 'high' ? o.dent ?? 0 : 0, scale: o.scale });
}
export const metal = (color, roughness = 0.28, env = null, envI = 1) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 1, envMap: env, envMapIntensity: envI });
export const glow = (color, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k), toneMapped: false });

// Studio light rigs baked into reflection maps, each one only when a room first asks for it.
export function studios(renderer) {
  const rig = (bg, panels) => {
    const pm = new THREE.PMREMGenerator(renderer), s = new THREE.Scene(), was = renderer.getRenderTarget();
    s.background = new THREE.Color(bg);
    for (const [c, k, w, h, x, y, z] of panels) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide }));
      m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m);
    }
    const t = pm.fromScene(s, 0.035).texture;
    s.traverse((o) => o.geometry?.dispose()); pm.dispose(); renderer.setRenderTarget(was);
    return t;
  };
  const white = () => rig('#b9bfcd', [
    ['#ffffff', 5, 7, 5, -5, 7, 5], ['#ffffff', 2.2, 5, 8, 8, 2, 3], ['#ffffff', 1.4, 14, 5, 0, 9, -5],
    ['#86b0ff', 0.9, 6, 6, -8, -1, -4], ['#30343f', 1, 16, 16, 0, -8, 0],
  ]);
  const dark = () => rig('#05060a', [
    ['#ffffff', 9, 1.1, 9, -6, 4, 4], ['#ffffff', 7, 8, 1.1, 2, 8, 3], ['#3f63ff', 7, 1.6, 9, 8, 1, 2],
    ['#ffffff', 1.4, 5, 5, 0, 3, 10], ['#2b49ff', 2.5, 12, 1.5, 0, -7, 3],
  ]);
  const blue = () => rig('#12399e', [
    ['#ffffff', 7, 6, 5, -4, 8, 4], ['#ffffff', 2.6, 4, 7, 8, 3, 4], ['#4f95ff', 1.6, 10, 8, 0, 0, -9], ['#0a2060', 1, 14, 14, 0, -9, 0],
  ]);
  const made = {}, once = (k, f) => (made[k] ??= f());
  return { get white() { return once('white', white); }, get dark() { return once('dark', dark); }, get blue() { return once('blue', blue); } };
}
