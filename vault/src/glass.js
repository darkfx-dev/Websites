import * as THREE from 'three';
import { lerp } from './util.js';

export const MAX = 7;
// Final pass. The page's real buttons and panels report where they are, and this shader turns
// those rectangles into thick liquid glass over the live 3D scene, then tone-maps to the screen.
const frag = /* glsl */ `
precision highp float;
#define N ${MAX}
uniform sampler2D tScene; uniform vec2 uRes; uniform float uPx; uniform float uTime; uniform float uExp;
uniform vec4 uBox[N]; uniform vec4 uCfg[N]; uniform vec3 uTint[N]; uniform vec4 uDrop; uniform vec4 uIris; uniform vec3 uPaper;
varying vec2 vUv;
float rr(vec2 p,vec2 b,float r){vec2 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
float smin(float a,float b,float k){float h=max(k-abs(a-b),0.)/k;return min(a,b)-h*h*k*.25;}
float field(vec2 p){float d=1e5;
 for(int i=0;i<N;i++){ if(uCfg[i].y<.004)continue; d=min(d,rr(p-uBox[i].xy,uBox[i].zw,uCfg[i].x)); }
 if(uDrop.w>.01)d=smin(d,length(p-uDrop.xy)-uDrop.z*uDrop.w,34.*uPx);
 return d;}
vec3 neutral(vec3 c){ // Khronos PBR neutral: keeps white white and cobalt cobalt
 float s=.8-.04,ds=.15,x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04; c-=o; float p=max(c.r,max(c.g,c.b)); if(p<s)return c;
 float d=1.-s,np=1.-d*d/(p+d-s); c*=np/p; float g=1.-1./(ds*(p-np)+1.); return mix(c,vec3(np),g);}
vec3 srgb(vec3 c){return mix(c*12.92,1.055*pow(max(c,0.),vec3(1./2.4))-.055,step(.0031308,c));}
float hash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
// A round hole cut in a sheet of paper laid over the scene. Everything, glass included, looks through it.
vec3 tap(vec2 uv,float l){ vec3 c=textureLod(tScene,uv,l).rgb; if(uIris.w<.5)return c;
 vec2 q=vec2(uv.x,1.-uv.y)*uRes-uIris.xy; float e=length(q)-uIris.z, k=length(q-vec2(5.,9.)*uPx)-uIris.z;
 c*=1.-.62*exp(min(k,0.)/(22.*uPx)); vec2 n=q/max(length(q),1.); float lip=exp(-max(e,0.)/(7.*uPx));
 return mix(c,uPaper*(1.+lip*(.13*dot(n,vec2(.6,.8))-.02)),smoothstep(-.9*uPx,.9*uPx,e)); }
vec3 blur(vec2 uv,float r){ float l=max(0.,log2(r*.9)); vec2 e=r/uRes; vec3 c=tap(uv,l)*.24;
 c+=(tap(uv+e*vec2(.95,.2),l)+tap(uv+e*vec2(-.95,-.2),l)+tap(uv+e*vec2(-.2,.95),l)+tap(uv+e*vec2(.2,-.95),l))*.12;
 c+=(tap(uv+e*vec2(.8,-.8)*1.2,l)+tap(uv+e*vec2(-.8,.8)*1.2,l)+tap(uv+e*vec2(.8,.8)*1.2,l)+tap(uv-e*vec2(.8,.8)*1.2,l))*.07; return c;}
void main(){
 vec2 p=vec2(vUv.x,1.-vUv.y)*uRes; vec3 col=tap(vUv,0.);
 float d=field(p);
 if(d<30.*uPx){
  float w=0.,tw=0.,blurR=0.,bev=0.; vec3 tc=vec3(0.);
  for(int i=0;i<N;i++){ if(uCfg[i].y<.004)continue; float k=uCfg[i].y*exp(-max(0.,rr(p-uBox[i].xy,uBox[i].zw,uCfg[i].x))/(10.*uPx)); w+=k; tw+=k*uCfg[i].z; blurR+=k*uCfg[i].w; tc+=k*uTint[i]; bev+=k*min(26.*uPx,uCfg[i].x); }
  float kd=uDrop.w*exp(-max(0.,length(p-uDrop.xy)-uDrop.z)/(8.*uPx))*.9; w+=kd; blurR+=kd*.5; bev+=kd*uDrop.z*.95; tc+=kd*vec3(1.);
  float iw=1./max(w,1e-4); tw*=iw; blurR*=iw; bev=max(4.*uPx,bev*iw); tc*=iw; float a=clamp(w,0.,1.);
  float sh=exp(-max(d,0.)*max(d,0.)/(170.*uPx*uPx)); vec2 q=p+vec2(0.,-7.*uPx); float ds=field(q); 
  col*=1.-.20*a*step(0.,d)*exp(-max(ds,0.)/(11.*uPx));
  float m=smoothstep(.8*uPx,-.8*uPx,d)*a;
  if(m>0.){
   vec2 e=vec2(1.2*uPx,0.); vec2 n=vec2(field(p+e.xy)-field(p-e.xy),field(p+e.yx)-field(p-e.yx)); n/=max(length(n),1e-4);
   float x=clamp(-d/bev,0.,1.), slope=pow(1.-x,2.4);
   vec2 off=-n*slope*bev*1.55*vec2(1.,-1.)/uRes; vec2 c=vec2(0.); 
   vec2 u0=vUv+off; vec3 g;
   if(blurR*uPx<1.5) g=vec3(tap(vUv+off*.9,0.).r,tap(u0,0.).g,tap(vUv+off*1.13,0.).b);
   else { float br=blurR*uPx*mix(1.,.45,slope); vec3 b0=blur(u0,br); g=vec3(blur(vUv+off*.88,br).r,b0.g,blur(vUv+off*1.15,br).b); }
   float lum=dot(g,vec3(.3,.59,.11)); g=mix(vec3(lum),g,1.22); g=mix(g,tc,tw);
   vec2 L=normalize(vec2(-.62,-.78)); float nl=dot(n,L);
   float rim=smoothstep(2.6*uPx,.4*uPx,abs(d+1.5*uPx)), soft=pow(1.-x,3.);
   g+=vec3(1.)*(rim*(.16+.95*pow(max(nl,0.),2.)+.55*pow(max(-nl,0.),3.))+soft*(.20*max(nl,0.)+.09*max(-nl,0.)));
   g*=1.-.10*soft*max(-nl,0.);
   col=mix(col,g,m);
  }
 }
 col=neutral(col*uExp); vec2 vg=vUv-.5; col*=1.-dot(vg,vg)*.16; col=srgb(col); col+=(hash(p+fract(uTime)*61.)-.5)/200.;
 gl_FragColor=vec4(col,1.);
}`;

export function createGlass(renderer) {
  const u = {
    tScene: { value: null }, uRes: { value: new THREE.Vector2() }, uPx: { value: 1 }, uTime: { value: 0 }, uExp: { value: 1 }, uIris: { value: new THREE.Vector4() }, uPaper: { value: new THREE.Color() },
    uBox: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) }, uCfg: { value: Array.from({ length: MAX }, () => new THREE.Vector4()) },
    uTint: { value: Array.from({ length: MAX }, () => new THREE.Vector3()) }, uDrop: { value: new THREE.Vector4() },
  };
  const quad = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'varying vec2 vUv;void main(){vUv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: frag, depthTest: false, depthWrite: false, toneMapped: false }));
  quad.geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad); const cam = new THREE.Camera();
  const TINT = { light: [0.93, 0.95, 1], dark: [0.012, 0.014, 0.024], blue: [0.008, 0.03, 0.24] };
  return {
    u,
    // The paper is drawn before tone mapping, so find the input that comes out as exactly this colour.
    paper(hex) {
      const want = new THREE.Color(hex), c = want.clone(), f = (x) => { const m = Math.min(x.r, x.g, x.b), o = m < 0.08 ? m - 6.25 * m * m : 0.04, y = [x.r - o, x.g - o, x.b - o], k = Math.max(...y); if (k < 0.76) return y; const np = 1 - 0.0576 / (k + 0.24 - 0.76), g = 1 - 1 / (0.15 * (k - np) + 1); return y.map((v) => lerp(v * (np / k), np, g)); };
      for (let i = 0; i < 60; i++) { const y = f(c.clone().multiplyScalar(u.uExp.value)); c.r += (want.r - y[0]) * 0.7; c.g += (want.g - y[1]) * 0.7; c.b += (want.b - y[2]) * 0.7; }
      u.uPaper.value.copy(c);
    },
    // panes: [{ x, y, w, h, alpha, scale, tone, tint, blur, radius }] in CSS pixels
    layout(panes, px) {
      for (let i = 0; i < MAX; i++) {
        const p = panes[i], c = u.uCfg.value[i];
        if (!p || p.alpha < 0.004) { c.set(0, 0, 0, 0); continue; }
        const w = (p.w / 2) * p.scale, h = (p.h / 2) * p.scale, k = TINT[p.tone];
        u.uBox.value[i].set((p.x + p.w / 2) * px, (p.y + p.h / 2) * px, w * px, h * px);
        c.set(Math.min(p.radius, h, w) * px, Math.min(1, p.alpha), p.tint, p.blur);
        u.uTint.value[i].set(k[0], k[1], k[2]);
      }
    },
    render(tex, time) { u.tScene.value = tex; u.uTime.value = time; renderer.setRenderTarget(null); renderer.render(scene, cam); },
  };
}
