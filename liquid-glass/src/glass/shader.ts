// The shared glass shader. One file, used by every component.
//
// Model: each canvas is a small scene. A scene supplies three GLSL functions:
//   vec3 sceneBackdrop(vec2 p)                    what sits under all glass (world + base content)
//   vec4 sceneInner(vec2 p, float level, float tag) premultiplied content seen *through* glass of a level,
//                                                  refracted with it (keypad digits, active selector icons)
//   vec4 sceneOverlay(vec2 p, float level, float dNext) premultiplied content that sits on top of glass
//                                                  level `level` and is hidden under the next level up
//                                                  (level 0 = under level-1 glass, 3 = always on top)
// The engine supplies the glass: SDF shapes (rounded rect / circle / capsule), liquid merging,
// squash and stretch, a lens profile with a vertical-ish rim, Snell refraction per colour channel
// (the rainbow fringe), frost, tint, inner light, rim highlights, inner shadow, drop shadow and a
// focus ring. Coordinates are CSS pixels, origin top-left.
//
// Written in GLSL ES 1.00 so the same source runs on WebGL1 and WebGL2.

export const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const HEADER = (maxShapes: number) => `
precision highp float;
#define MAXS ${maxShapes}
uniform vec2 uRes;
uniform float uDpr;
uniform float uTime;
uniform float uCount;
uniform float uLevels;
uniform vec4 uA[MAXS]; // cx, cy, halfW, halfH
uniform vec4 uB[MAXS]; // radius, stretch angle, level, lift
uniform vec4 uC[MAXS]; // depth, ior, rim width, magnify
uniform vec4 uD[MAXS]; // frost px, dispersion, highlight, inner glow
uniform vec4 uE[MAXS]; // tint rgb, tint amount
uniform vec4 uF[MAXS]; // shadow, focus, highlight angle offset, body fill
uniform vec4 uG[MAXS]; // alpha, stretch, tag, spare
uniform vec4 uMerge[2]; // index a, index b, k, -
uniform vec4 uLight;    // xy: direction to the light (y down), z: -, w: highlight multiplier
uniform vec4 uQual;     // x: dispersion on, y: glass on, z: -, w: debug mode
uniform vec4 uBlobs[4]; // x, y, radius, colour (0 blue .. 1 green)
uniform vec4 uWorld;    // x: blob strength, y: grid spacing, z: grid alpha, w: tex0 world-text alpha
uniform vec4 uGridOff;
uniform sampler2D uTex0;
uniform sampler2D uTex1;
uniform vec4 uS[8];     // scene parameters

const vec3 BLUE = vec3(0.0392, 0.5176, 1.0);
const vec3 DBLUE = vec3(0.0, 0.2510, 0.8667);
const vec3 GREEN = vec3(0.1882, 0.8196, 0.3451);
const vec3 DGREEN = vec3(0.1412, 0.5412, 0.2392);
const vec3 WHITE = vec3(0.9608, 0.9608, 0.9686);
const vec3 RAISED = vec3(0.0431, 0.0431, 0.0549);

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec4 tex0(vec2 p) { return texture2D(uTex0, p / uRes); }
vec4 tex1(vec2 p) { return texture2D(uTex1, p / uRes); }
float fillAA(float d) { return clamp(0.5 - d * uDpr, 0.0, 1.0); }
vec4 over(vec4 top, vec4 base) { return top + base * (1.0 - top.a); }
vec3 overRGB(vec4 top, vec3 base) { return top.rgb + base * (1.0 - top.a); }

// Rounded box SDF with analytic outward gradient (after Inigo Quilez).
vec3 sdgRoundBox(vec2 p, vec2 b, float r) {
  r = min(r, min(b.x, b.y));
  vec2 s = vec2(p.x < 0.0 ? -1.0 : 1.0, p.y < 0.0 ? -1.0 : 1.0);
  vec2 w = abs(p) - (b - r);
  float g = max(w.x, w.y);
  vec2 q = max(w, 0.0);
  float l = length(q);
  vec2 grad = (g > 0.0) ? q / max(l, 1e-6) : ((w.x > w.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0));
  float d = ((g > 0.0) ? l : g) - r;
  return vec3(d, s * grad);
}
float sdCapsuleH(vec2 p, vec2 c, float halfLen, float r) {
  vec2 q = p - c;
  q.x = max(abs(q.x) - halfLen, 0.0);
  return length(q) - r;
}

// World behind the glass: drifting blue/green blobs, a hairline blue grid, page-owned text.
vec3 world(vec2 p) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 4; i++) {
    vec4 b = uBlobs[i];
    if (b.z > 0.0) {
      vec2 d = (p - b.xy) / b.z;
      c += mix(BLUE, GREEN, b.w) * exp(-dot(d, d) * 2.0) * uWorld.x;
    }
  }
  if (uWorld.y > 0.0) {
    vec2 g = (p + uGridOff.xy) / uWorld.y;
    vec2 f = abs(fract(g + 0.5) - 0.5) * uWorld.y * uDpr;
    float l = clamp(max(1.0 - f.x, 1.0 - f.y), 0.0, 1.0);
    c += BLUE * l * uWorld.z;
  }
  if (uWorld.w > 0.0) {
    vec4 t = tex0(p) * uWorld.w;
    c = overRGB(t, c);
  }
  return c;
}
`;

const GLASS_CORE = `
// Debug backdrop: encodes the sampled position, so the bench can measure displacement exactly.
vec3 debugCode(vec2 p) {
  float v = (uQual.w < 1.5) ? p.x : p.y;
  v = clamp(v + 8.0, 0.0, 4000.0);
  return vec3(floor(v / 16.0) / 255.0, fract(v / 16.0), 0.0);
}
vec3 backdrop(vec2 p) {
  if (uQual.w > 0.5) return debugCode(p);
  return sceneBackdrop(p);
}

struct Glass {
  float d; vec2 g; float shadow; float gm;
  vec4 A; vec4 B; vec4 C; vec4 D; vec4 E; vec4 F; vec4 G;
};

vec3 shapeSDF(vec2 p, vec4 A, vec4 B, float stretch) {
  vec2 q = p - A.xy;
  if (abs(stretch) < 1e-4) return sdgRoundBox(q, A.zw, B.x);
  float c = cos(B.y), s = sin(B.y);
  vec2 r = vec2(c * q.x + s * q.y, -s * q.x + c * q.y);
  float k = 1.0 + stretch;
  r = vec2(r.x / k, r.y * k);
  q = vec2(c * r.x - s * r.y, s * r.x + c * r.y);
  vec3 d = sdgRoundBox(q, A.zw, B.x);
  vec2 gr = vec2(c * d.y + s * d.z, -s * d.y + c * d.z);
  gr = vec2(gr.x / k, gr.y * k);
  vec2 gp = vec2(c * gr.x - s * gr.y, s * gr.x + c * gr.y);
  float l = max(length(gp), 1e-5);
  return vec3(d.x / l, gp / l);
}

vec3 smin3(vec3 a, vec3 b, float k) {
  float h = clamp(0.5 + 0.5 * (b.x - a.x) / k, 0.0, 1.0);
  float d = mix(b.x, a.x, h) - k * h * (1.0 - h);
  vec2 g = mix(b.yz, a.yz, h);
  float l = length(g);
  g = l > 1e-4 ? g / l : vec2(0.0, -1.0);
  return vec3(d, g);
}

Glass emptyGlass() {
  Glass G;
  G.d = 1e5; G.g = vec2(0.0, -1.0); G.shadow = 0.0; G.gm = 1.0;
  G.A = vec4(0.0); G.B = vec4(0.0); G.C = vec4(0.0, 1.5, 1.0, 1.0); G.D = vec4(0.0);
  G.E = vec4(0.0); G.F = vec4(0.0); G.G = vec4(0.0);
  return G;
}

// Merged shapes blend every material parameter with the same weight as the distance field,
// so magnification centre, depth, rim and tint flow through the liquid neck without a seam.
Glass mergeGlass(Glass G, Glass a, Glass b, vec3 sa, vec3 sb, float k) {
  if (k <= 0.0 || sa.x > 1e4 || sb.x > 1e4) return G;
  float h = clamp(0.5 + 0.5 * (sb.x - sa.x) / k, 0.0, 1.0);
  vec3 m = smin3(sa, sb, k);
  if (m.x >= G.d) return G;
  Glass o = G;
  o.d = m.x; o.g = m.yz;
  // Where the two surfaces face each other the blended gradient nearly cancels: that is the
  // saddle of the neck, which is flat, not steep. Its length lets the bevel flatten there.
  o.gm = length(mix(sb.yz, sa.yz, h));
  o.A = mix(b.A, a.A, h); o.B = mix(b.B, a.B, h); o.C = mix(b.C, a.C, h); o.D = mix(b.D, a.D, h);
  o.E = mix(b.E, a.E, h); o.F = mix(b.F, a.F, h); o.G = mix(b.G, a.G, h);
  return o;
}

Glass evalLevel(vec2 p, float level) {
  Glass G = emptyGlass();
  Glass gA = G; Glass gB = G; Glass gC = G; Glass gD = G;
  vec3 mA = vec3(1e5, 0.0, -1.0); vec3 mB = mA; vec3 mC = mA; vec3 mD = mA;
  for (int i = 0; i < MAXS; i++) {
    if (float(i) >= uCount) break;
    vec4 B = uB[i];
    if (abs(B.z - level) > 0.25) continue;
    vec4 Gp = uG[i];
    if (Gp.x <= 0.002) continue;
    vec4 A = uA[i];
    vec3 s = shapeSDF(p, A, B, Gp.y);
    // Drop shadow: the SDF is shifted down by the lift and blurred wider as the glass rises.
    float lift = B.w;
    float off = 1.5 + 9.0 * lift;
    float sOff = s.x - s.z * off;
    float sig = 3.0 + 15.0 * lift;
    float sh = uF[i].x * Gp.x * (1.0 - smoothstep(-sig * 0.5, sig * 1.5, sOff));
    G.shadow = max(G.shadow, sh);
    Glass c;
    c.d = s.x; c.g = s.yz; c.shadow = 0.0; c.gm = 1.0;
    c.A = A; c.B = B; c.C = uC[i]; c.D = uD[i]; c.E = uE[i]; c.F = uF[i]; c.G = Gp;
    if (s.x < G.d) {
      float shd = G.shadow;
      G = c;
      G.shadow = shd;
    }
    float fi = float(i);
    if (fi == uMerge[0].x) { mA = s; gA = c; }
    if (fi == uMerge[0].y) { mB = s; gB = c; }
    if (fi == uMerge[1].x) { mC = s; gC = c; }
    if (fi == uMerge[1].y) { mD = s; gD = c; }
  }
  G = mergeGlass(G, gA, gB, mA, mB, uMerge[0].z);
  G = mergeGlass(G, gC, gD, mC, mD, uMerge[1].z);
  return G;
}

vec3 frost(vec2 s, float r) {
  if (r < 0.25 || uQual.w > 0.5) return backdrop(s);
  vec3 c = backdrop(s) * 0.25;
  c += backdrop(s + vec2(r, 0.0)) * 0.125;
  c += backdrop(s + vec2(0.5 * r, 0.866 * r)) * 0.125;
  c += backdrop(s + vec2(-0.5 * r, 0.866 * r)) * 0.125;
  c += backdrop(s + vec2(-r, 0.0)) * 0.125;
  c += backdrop(s + vec2(-0.5 * r, -0.866 * r)) * 0.125;
  c += backdrop(s + vec2(0.5 * r, -0.866 * r)) * 0.125;
  return c;
}

float focusRing(float d, float f) {
  if (f <= 0.001) return 0.0;
  return f * (1.0 - smoothstep(0.55, 1.35, abs(d - 3.5)));
}
`;

const SPLIT = `
float splitCap(float disp) { return 1.6 * min(disp, 1.3); }
vec2 capSplit(vec2 s, vec2 sg, float m);
// Dispersion, sampled at five wavelengths (410, 470, 530, 590, 650 nm). The index follows
// Cauchy's 1/lambda^2 law: n(lambda) = ior + dd * K, with K normalised so that
// K(410) - K(650) = 2 (the blue end spreads faster, as in real glass). W is how much of each
// wavelength lands in R, G and B; each channel sums to 1, so white light stays white.
const float K0 = 1.476; const float K1 = 0.682; const float K2 = 0.142; const float K3 = -0.242; const float K4 = -0.524;
const vec3 W0 = vec3(0.10, 0.00, 0.40);
const vec3 W1 = vec3(0.00, 0.15, 0.50);
const vec3 W2 = vec3(0.05, 0.50, 0.10);
const vec3 W3 = vec3(0.40, 0.30, 0.00);
const vec3 W4 = vec3(0.45, 0.05, 0.00);
// Where a ray of index io lands on the content plane after crossing the surface, held within
// m px of the reference (green) sample so the fringe stays on the rim.
vec2 dispSample(vec2 base, vec3 n, float io, float depth, vec2 sg, float m) {
  vec3 R = refract(vec3(0.0, 0.0, -1.0), n, 1.0 / io);
  return capSplit(base + R.xy / max(-R.z, 0.05) * depth, sg, m);
}
// Reflectance where light inside the glass meets the bevel at angle A from its normal.
// Past the critical angle (sin A >= 1 / n) it is total internal reflection; below it,
// Schlick's Fresnel term with the angle outside the glass. The critical angle depends on the
// wavelength, so the edge of the mirror band is a spectrum: violet turns to mirror first.
float rimReflect(float io, float sinA) {
  float s = io * sinA;
  float F0 = (io - 1.0) / (io + 1.0);
  F0 *= F0;
  float cosT = sqrt(max(1.0 - s * s, 0.0));
  float F = F0 + (1.0 - F0) * pow(1.0 - cosT, 5.0);
  return mix(F, 1.0, smoothstep(0.93, 1.02, s));
}
// Brightness concentrated at the critical angle itself (the coloured edge of Snell's window):
// grazing light from the whole hemisphere is folded into the critical direction, so each
// wavelength peaks where its own critical angle is met. Peaks, not steps, give ordered bands.
float criticalGlow(float io, float sinA) {
  float s = io * sinA - 1.0;
  return exp(-s * s / 0.012);
}
vec2 capSplit(vec2 s, vec2 sg, float m) {
  vec2 d = s - sg;
  float l = length(d);
  return l > m ? sg + d * (m / l) : s;
}
`;

// The glass surface, generated twice (level 1 and level 2) because GLSL has no recursion.
const SHADE = (name: string, below: string) => `
vec3 ${name}(vec2 p, Glass G, float disp, out float cov) {
  cov = clamp(0.5 - G.d * uDpr, 0.0, 1.0) * G.G.x;
  if (cov <= 0.0) return vec3(0.0);
  float t = max(-G.d, 0.0);
  float rim = max(G.C.z, 1.0);
  float x = clamp(t / rim, 0.0, 1.0);
  // Convex squircle bevel: vertical at the boundary, flat at the end of the rim.
  float om = 1.0 - x;
  float om2 = om * om;
  float slope = om2 * om / pow(max(1.0 - om2 * om2, 1e-5), 0.75);
  slope *= smoothstep(0.12, 0.6, G.gm);
  vec2 gd = G.g;
  vec3 n = normalize(vec3(gd * slope, 1.0));
  // Corners: the bevel curves in two directions there, so it is steeper over a shorter run
  // and the light spreads further. 0 along straight sides, 1 on the diagonal of a corner.
  float corner = smoothstep(0.03, 0.26, 1.0 - max(abs(gd.x), abs(gd.y)));
  vec2 base = G.A.xy + (p - G.A.xy) / max(G.C.w, 0.5);
  float depth = G.C.x;
  float ior = G.C.y;
  vec3 I = vec3(0.0, 0.0, -1.0);
  float fr = G.D.x;
  vec3 col;
  if (uQual.w > 0.5) {
    // Debug: report where each channel samples from. 3 = red ray, 4 = blue ray.
    // Debug: 3 = red end of the spectrum (650 nm), 4 = violet end (410 nm), same caps as below.
    float dd = G.D.y * 0.11 * (1.0 + 0.7 * corner);
    float cap = splitCap(G.D.y) * (1.0 + 0.5 * corner) / K0;
    vec3 R0 = refract(I, n, 1.0 / ior);
    vec2 s0 = base + R0.xy / max(-R0.z, 0.05) * depth;
    float kk = uQual.w > 3.5 ? K0 : (uQual.w > 2.5 ? K4 : 0.0);
    vec2 s = dispSample(base, n, ior + dd * kk, depth, s0, cap * abs(kk));
    vec2 code = vec2(s.x, s.y);
    float v = (uQual.w < 1.5 || uQual.w > 2.5) ? code.x : code.y;
    v = clamp(v + 8.0, 0.0, 4000.0);
    return vec3(floor(v / 16.0) / 255.0, fract(v / 16.0), 1.0);
  }
  if (disp > 0.5 && G.D.y > 0.001) {
    // Five wavelengths, each refracted with its own index and weighted into R, G, B: a
    // continuous spectrum across an edge instead of three offset colour copies. Corners
    // spread further. Near the vertical edge the rays diverge without bound, so each is held
    // within a cap (violet gets the full cap, the rest in proportion to its index offset).
    float dd = G.D.y * 0.11 * (1.0 + 0.7 * corner);
    float cap = splitCap(G.D.y) * (1.0 + 0.5 * corner) / K0;
    vec3 Rg = refract(I, n, 1.0 / ior);
    vec2 sg = base + Rg.xy / max(-Rg.z, 0.05) * depth;
    vec3 cg = ${below}(sg, G, 0.0);
    col = W2 * cg;
    col += W0 * ${below}(dispSample(base, n, ior + dd * K0, depth, sg, cap * K0), G, 0.0);
    col += W1 * ${below}(dispSample(base, n, ior + dd * K1, depth, sg, cap * K1), G, 0.0);
    col += W3 * ${below}(dispSample(base, n, ior + dd * K3, depth, sg, cap * -K3), G, 0.0);
    col += W4 * ${below}(dispSample(base, n, ior + dd * K4, depth, sg, cap * -K4), G, 0.0);
    if (fr > 0.25) col += ${below}(sg, G, fr) - cg;
  } else {
    vec3 R = refract(I, n, 1.0 / ior);
    col = ${below}(base + R.xy / max(-R.z, 0.05) * depth, G, fr);
  }
  // Frost tone: saturation boost and a small lift in brightness.
  float fa = clamp(fr * 0.5, 0.0, 1.0);
  float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = max(mix(vec3(lum), col, 1.12 + 0.3 * fa), 0.0);
  col = col * (1.0 + 0.06 * fa) + 0.006 * fa;
  // Body: fill (regular glass carries a little light), tint, inner light.
  col = mix(col, WHITE, G.F.w);
  // Tint is absorption, so it scales with the glass's thickness: full in the body, lighter
  // toward the edge where the bevel thins out (h is the squircle height, 0 at the edge).
  float h = pow(max(1.0 - om2 * om2, 0.0), 0.25);
  col = mix(col, G.E.rgb, G.E.a * (0.55 + 0.45 * h));
  col = mix(col, WHITE, G.D.w * (0.13 + 0.07 * x));
  // Rim light from the virtual light, leaning per shape.
  float ho = G.F.z;
  vec2 L = normalize(uLight.xy);
  L = vec2(L.x * cos(ho) - L.y * sin(ho), L.x * sin(ho) + L.y * cos(ho));
  float facing = dot(gd, L);
  float hs = G.D.z * uLight.w;
  float band = exp(-t / max(rim * 0.36, 0.75));
  float hair = clamp(1.5 - t * uDpr, 0.0, 1.0);
  float lit = pow(max(facing, 0.0), 2.0);
  float opp = pow(max(-facing, 0.0), 2.0);
  col += hs * band * (0.12 * lit + 0.04 * opp);
  // Light coming up through the glass meets the bevel at angle A (sin A = |n.xy|). Where it
  // is reflected (totally past the critical angle, partially before it) the rim shows the
  // environment, which is the virtual light on the side facing it and a dim sky elsewhere.
  // Each wavelength has its own critical angle, so the inner edge of the bright band splits
  // into a spectrum; it spreads further at corners. Dispersion here is exaggerated about 2.5x
  // against real crown glass so the band is ~1-2 px wide instead of a quarter pixel.
  float sinA = length(n.xy);
  // The spread is gated on the dispersion setting (quality level 2 and the meter's reference
  // pass get a white edge, so the meter sees the colour this adds).
  float ddL = disp > 0.5 ? 0.11 * max(G.D.y, 0.3) * 5.0 * (1.0 + 0.9 * corner) : 0.0;
  float envL = (0.03 + 0.5 * lit + 0.1 * opp) * hs * (1.0 + 0.6 * corner);
  // Mirror band (total internal reflection), kept dim so the edge is not a white frame.
  float mirror = rimReflect(ior, sinA);
  vec3 glow = W0 * criticalGlow(ior + ddL * K0, sinA) + W1 * criticalGlow(ior + ddL * K1, sinA)
            + W2 * criticalGlow(ior + ddL * K2, sinA) + W3 * criticalGlow(ior + ddL * K3, sinA)
            + W4 * criticalGlow(ior + ddL * K4, sinA);
  col += (0.4 * mirror + 2.2 * glow) * envL * (1.0 - hair);
  // Specular glint: Blinn-Phong on the bevel toward the virtual light, sharp and white.
  vec3 L3 = normalize(vec3(L * 0.82, 0.57));
  vec3 Hv = normalize(L3 + vec3(0.0, 0.0, 1.0));
  col += hs * 0.5 * (1.0 + 0.5 * corner) * pow(max(dot(n, Hv), 0.0), 90.0) * (1.0 - hair);
  col += hs * hair * (0.1 + 0.55 * lit + 0.24 * opp);
  float innerSh = exp(-abs(t - rim * 0.6) / max(rim * 0.22, 0.5)) * opp * (1.0 - hair);
  col *= 1.0 - 0.16 * hs * innerSh;
  return col;
}
`;

const COMPOSE = `
vec3 below1(vec2 s, Glass G, float fr) {
  vec3 c = frost(s, fr);
  if (uQual.w > 0.5) return c;
  vec4 inn = sceneInner(s, 1.0, G.G.z);
  return overRGB(inn, c);
}
${SHADE('shadeGlass1', 'below1')}

vec3 composeL1(vec2 p, float disp) {
  vec3 bg = backdrop(p);
  Glass G = evalLevel(p, 1.0);
  vec3 outC = bg;
  if (uQual.w < 0.5) {
    outC *= 1.0 - G.shadow;
    vec4 o0 = sceneOverlay(p, 0.0, G.d);
    outC = overRGB(o0, outC);
    if (G.d > 0.0) outC = mix(outC, mix(BLUE, WHITE, 0.12), 0.9 * focusRing(G.d, G.F.y));
  }
  if (G.d * uDpr >= 0.5) return outC;
  float cov;
  vec3 gc = shadeGlass1(p, G, disp, cov);
  return mix(outC, gc, cov);
}

vec3 below2(vec2 s, Glass G, float fr) {
  vec3 c = composeL1(s, 0.0);
  if (uQual.w > 0.5) return c;
  vec4 inn = sceneInner(s, 2.0, G.G.z);
  return overRGB(inn, c);
}
${SHADE('shadeGlass2', 'below2')}

void main() {
  vec2 p = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  vec3 col;
  if (uQual.y < 0.5) {
    col = backdrop(p);
    if (uQual.w < 0.5) {
      col = overRGB(sceneOverlay(p, 0.0, 1e5), col);
      col = overRGB(sceneOverlay(p, 1.0, 1e5), col);
    }
  } else {
    col = composeL1(p, uQual.x);
    if (uLevels > 1.5) {
      Glass H = evalLevel(p, 2.0);
      if (uQual.w < 0.5) col = overRGB(sceneOverlay(p, 1.0, H.d), col);
      if (uQual.w < 0.5) col *= 1.0 - H.shadow;
      if (H.d * uDpr < 0.5) {
        float cov2;
        vec3 g2 = shadeGlass2(p, H, uQual.x, cov2);
        col = mix(col, g2, cov2);
      } else if (uQual.w < 0.5) {
        col = mix(col, mix(BLUE, WHITE, 0.12), 0.9 * focusRing(H.d, H.F.y));
      }
    } else if (uQual.w < 0.5) {
      col = overRGB(sceneOverlay(p, 1.0, 1e5), col);
    }
  }
  if (uQual.w < 0.5) {
    col = overRGB(sceneOverlay(p, 3.0, 1e5), col);
    col += (hash12(gl_FragCoord.xy) - 0.5) / 255.0;
  }
  gl_FragColor = vec4(col, 1.0);
}
`;

export function buildFragment(sceneGLSL: string, maxShapes: number): string {
  return HEADER(maxShapes) + '\n' + sceneGLSL + '\n' + GLASS_CORE + '\n' + SPLIT + '\n' + COMPOSE;
}

/** Default scene: world only. */
export const SCENE_WORLD = `
vec3 sceneBackdrop(vec2 p) { return world(p); }
vec4 sceneInner(vec2 p, float level, float tag) { return vec4(0.0); }
vec4 sceneOverlay(vec2 p, float level, float dNext) { return vec4(0.0); }
`;
