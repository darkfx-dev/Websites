import { boot } from '../core/boot';
import { Stage, driftBlobs, type Part } from '../glass/stage';
import { makeShape, type Shape } from '../glass/scene';
import { SCENE_WORLD } from '../glass/shader';
import { makeLayer, drawTextEl, layoutRectIn } from '../glass/texture';
import { Spring, Spring2, FEEL, VelocityTracker } from '../core/spring';
import { clock } from '../core/clock';
import { measureBend, measureFringeImage, measureHalo, measureHighlight } from '../glass/measure';
import { quality } from '../glass/quality';
import '../styles/bench.css';

boot();

interface Ctl {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
}

const DEFAULTS: Record<string, number> = {
  ior: 1.5,
  depth: 18,
  rim: 16,
  disp: 1.0,
  frost: 0.15,
  hl: 1,
  light: 236,
  mag: 1.06,
  fill: 0,
  tintAmt: 0,
  width: 320,
  height: 220,
  radius: 72,
  shadow: 0.35,
};

const CONTROLS: Ctl[] = [
  { key: 'ior', label: 'Index of refraction', min: 1.3, max: 1.6, step: 0.01, value: DEFAULTS.ior },
  { key: 'depth', label: 'Thickness (bend)', min: 0, max: 60, step: 0.5, value: DEFAULTS.depth },
  { key: 'rim', label: 'Rim width', min: 2, max: 48, step: 0.5, value: DEFAULTS.rim },
  { key: 'disp', label: 'Rainbow strength', min: 0, max: 1.5, step: 0.01, value: DEFAULTS.disp },
  { key: 'frost', label: 'Frost (px)', min: 0, max: 2, step: 0.05, value: DEFAULTS.frost },
  { key: 'hl', label: 'Highlight', min: 0, max: 1.6, step: 0.01, value: DEFAULTS.hl },
  { key: 'light', label: 'Light direction (deg)', min: 0, max: 360, step: 1, value: DEFAULTS.light },
  { key: 'mag', label: 'Magnification', min: 1, max: 1.15, step: 0.005, value: DEFAULTS.mag },
  { key: 'fill', label: 'Body fill', min: 0, max: 0.2, step: 0.005, value: DEFAULTS.fill },
  { key: 'tintAmt', label: 'Tint amount', min: 0, max: 0.2, step: 0.01, value: DEFAULTS.tintAmt },
  { key: 'shadow', label: 'Shadow', min: 0, max: 0.8, step: 0.01, value: DEFAULTS.shadow },
  { key: 'width', label: 'Width', min: 40, max: 520, step: 1, value: DEFAULTS.width },
  { key: 'height', label: 'Height', min: 40, max: 420, step: 1, value: DEFAULTS.height },
  { key: 'radius', label: 'Corner radius', min: 0, max: 210, step: 1, value: DEFAULTS.radius },
];

const vals: Record<string, number> = { ...DEFAULTS };
let tint: 'none' | 'blue' | 'green' = 'none';

const stageEl = document.querySelector<HTMLElement>('.bench-stage')!;
const glassEl = stageEl.querySelector<HTMLElement>('.bench-glass')!;
const uiEl = stageEl.querySelector<HTMLElement>('.bench-ui')!;
uiEl.classList.add('gl-drawn');

class BenchPart implements Part {
  glsl = SCENE_WORLD;
  maxShapes = 2;
  shape: Shape = makeShape('clear');
  pos = new Spring2(0, 0, FEEL.gentle, 0.01);
  press = new Spring(0, FEEL.bouncy);
  placed = false;
  vel = new VelocityTracker();
  hlLean = new Spring(0, FEEL.smooth);

  layout(stage: Stage): void {
    if (!this.placed) {
      this.pos.set(stage.width * 0.42, stage.height * 0.36);
      this.placed = true;
    }
    const sc = stage.scene;
    if (!sc) return;
    const { canvas, ctx } = makeLayer(stage.width, stage.height, sc.dpr);
    for (const el of uiEl.querySelectorAll<HTMLElement>('.bt')) drawTextEl(ctx, el, stageEl, '#F5F5F7');
    ctx.fillStyle = '#F5F5F7';
    for (const bar of uiEl.querySelectorAll<HTMLElement>('.bars i, .probe')) {
      const r = layoutRectIn(bar, stageEl);
      ctx.fillRect(r.x, r.y, r.w, r.h);
    }
    sc.setTexture(0, canvas);
  }

  update(dt: number, t: number, stage: Stage): boolean {
    let m = this.pos.step(dt);
    m = this.press.step(dt) || m;
    m = this.hlLean.step(dt) || m;
    const p = this.press.x;
    const s = 1 + 0.06 * p;
    glassEl.style.width = `${vals.width}px`;
    glassEl.style.height = `${vals.height}px`;
    glassEl.style.borderRadius = `${Math.min(vals.radius, vals.width / 2, vals.height / 2)}px`;
    glassEl.style.transform = `translate3d(${this.pos.x.x - vals.width / 2}px, ${this.pos.y.x - vals.height / 2}px, 0) scale(${s})`;
    if (stage.scene) {
      stage.scene.blobs = driftBlobs(
        stage,
        [
          { x: 0.2, y: 0.3, r: 0.35, c: 0 },
          { x: 0.75, y: 0.65, r: 0.32, c: 1 },
          { x: 0.55, y: 0.15, r: 0.22, c: 0.3 },
        ],
        t,
      );
    }
    return m;
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    const p = this.press.x;
    const sh = this.shape;
    const s = 1 + 0.06 * p;
    Object.assign(sh, {
      x: this.pos.x.x,
      y: this.pos.y.x,
      w: vals.width * s,
      h: vals.height * s,
      r: Math.min(vals.radius, vals.width / 2, vals.height / 2) * s,
      ior: vals.ior,
      depth: vals.depth * (1 + 0.2 * p),
      rim: vals.rim * (1 + 0.15 * p),
      disp: vals.disp * (1 + 0.3 * p),
      frost: vals.frost,
      hl: vals.hl,
      mag: vals.mag + 0.04 * p,
      fill: vals.fill,
      tintAmt: tint === 'none' ? 0 : vals.tintAmt,
      tint: tint === 'green' ? [0.188, 0.82, 0.345] : [0.039, 0.518, 1.0],
      shadow: vals.shadow,
      lift: p,
      hlOff: this.hlLean.x,
      focus: document.activeElement === glassEl && glassEl.matches(':focus-visible') ? 1 : 0,
    });
    sc.shapes = [sh];
    const a = (vals.light * Math.PI) / 180;
    sc.light.x = Math.cos(a);
    sc.light.y = Math.sin(a);
  }
}

const part = new BenchPart();
const stage = new Stage(stageEl, part);

// Drag + press.
let dragging = false;
let grab = { x: 0, y: 0 };
glassEl.addEventListener('pointerdown', (e) => {
  dragging = true;
  glassEl.setPointerCapture(e.pointerId);
  const r = stageEl.getBoundingClientRect();
  grab = { x: e.clientX - r.left - part.pos.x.x, y: e.clientY - r.top - part.pos.y.x };
  part.press.to(1, FEEL.quick).kick(6);
  part.vel.reset();
  part.vel.add(clock.eventNow(), e.clientX, e.clientY);
  stage.scene?.invalidate();
});
glassEl.addEventListener('pointermove', (e) => {
  if (!dragging) return;
  const r = stageEl.getBoundingClientRect();
  part.pos.to(e.clientX - r.left - grab.x, e.clientY - r.top - grab.y, FEEL.track);
  part.vel.add(clock.eventNow(), e.clientX, e.clientY);
  const v = part.vel.get();
  part.hlLean.to(Math.max(-0.5, Math.min(0.5, -v.x / 3000)), FEEL.smooth);
});
const release = () => {
  if (!dragging) return;
  dragging = false;
  part.press.to(0, FEEL.bouncy);
  part.hlLean.to(0, FEEL.smooth);
};
glassEl.addEventListener('pointerup', release);
glassEl.addEventListener('pointercancel', release);
glassEl.addEventListener('keydown', (e) => {
  const step = e.shiftKey ? 40 : 10;
  const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
  if (k) {
    e.preventDefault();
    part.pos.to(part.pos.x.target + k[0], part.pos.y.target + k[1], FEEL.snappy);
  }
});
glassEl.addEventListener('focus', () => stage.scene?.invalidate());
glassEl.addEventListener('blur', () => stage.scene?.invalidate());

// Controls.
const box = document.querySelector<HTMLElement>('.controls')!;
for (const c of CONTROLS) {
  const id = `c-${c.key}`;
  const row = document.createElement('div');
  row.className = 'ctl';
  row.innerHTML = `<label for="${id}">${c.label}</label><output id="${id}-o"></output><input id="${id}" type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${c.value}">`;
  box.appendChild(row);
  const input = row.querySelector('input')!;
  const out = row.querySelector('output')!;
  const sync = () => {
    vals[c.key] = Number(input.value);
    out.textContent = String(Number(input.value));
    stage.scene?.invalidate();
  };
  input.addEventListener('input', sync);
  sync();
}
const sel = document.createElement('div');
sel.className = 'ctl';
sel.innerHTML = `<label for="c-tint">Tint colour</label><select id="c-tint"><option value="none">None</option><option value="blue">Blue</option><option value="green">Green</option></select>
<label for="c-shape">Shape</label><select id="c-shape"><option value="rect">Rounded rectangle</option><option value="circle">Circle</option><option value="capsule">Capsule</option></select>
<label class="chk"><input type="checkbox" id="c-glass" checked> Glass on</label>
<label class="chk"><input type="checkbox" id="c-disp" checked> Rainbow pass</label>`;
box.appendChild(sel);
const setRange = (key: string, v: number) => {
  const el = document.querySelector<HTMLInputElement>(`#c-${key}`)!;
  el.value = String(v);
  el.dispatchEvent(new Event('input'));
};
sel.querySelector<HTMLSelectElement>('#c-tint')!.addEventListener('change', (e) => {
  tint = (e.target as HTMLSelectElement).value as typeof tint;
  if (tint !== 'none' && vals.tintAmt === 0) setRange('tintAmt', 0.14);
  stage.scene?.invalidate();
});
sel.querySelector<HTMLSelectElement>('#c-shape')!.addEventListener('change', (e) => {
  const v = (e.target as HTMLSelectElement).value;
  if (v === 'circle') {
    setRange('width', 240);
    setRange('height', 240);
    setRange('radius', 120);
  } else if (v === 'capsule') {
    setRange('width', 340);
    setRange('height', 120);
    setRange('radius', 60);
  } else {
    setRange('width', 320);
    setRange('height', 220);
    setRange('radius', 72);
  }
});
sel.querySelector<HTMLInputElement>('#c-glass')!.addEventListener('change', (e) => {
  if (stage.scene) stage.scene.glassOn = (e.target as HTMLInputElement).checked;
  stage.scene?.invalidate();
});
sel.querySelector<HTMLInputElement>('#c-disp')!.addEventListener('change', (e) => {
  if (stage.scene) stage.scene.dispersion = (e.target as HTMLInputElement).checked;
  stage.scene?.invalidate();
});

const readout = document.querySelector<HTMLElement>('.readout')!;

function measure() {
  const sc = stage.scene;
  if (!sc) return { error: 'no GL scene (quality level ' + quality.level + ')' };
  stage.flush();
  const sh = { ...part.shape };
  const bend = measureBend(sc, sh);
  const on = sc.read({ glass: true });
  const off = sc.read({ glass: false });
  const rows: number[] = [];
  for (let k = -0.48; k <= 0.481; k += 0.02) rows.push(sh.y + k * sh.h);
  const fringe = measureFringeImage(on, sh, rows);
  const halo = measureHalo(on, off, sh);
  const a = (vals.light * Math.PI) / 180;
  const hlA = measureHighlight(on, sh, [Math.cos(a), Math.sin(a)]);
  const save = vals.light;
  vals.light = (save + 180) % 360;
  stage.flush();
  const on2 = sc.read({ glass: true });
  const b = (vals.light * Math.PI) / 180;
  const hlB = measureHighlight(on2, sh, [Math.cos(b), Math.sin(b)]);
  const hlBold = measureHighlight(on2, sh, [Math.cos(a), Math.sin(a)]);
  vals.light = save;
  stage.flush();
  const r = (n: number) => Math.round(n * 100) / 100;
  return {
    quality: quality.level,
    dpr: sc.dpr,
    bending: { rimShiftMax: r(bend.rimShiftMax), rimShiftAt2px: r(bend.rimShiftAt2px), middleWarpMax: r(bend.middleWarpMax), middleRawMax: r(bend.middleRawMax) },
    rainbow: { geomRim: r(bend.fringeGeomRim), geomMiddle: r(bend.fringeGeomMiddle), imageRim: r(fringe.rim), imageMiddle: r(fringe.middle), edges: fringe.samples },
    halo: { maxBrighten: r(halo.maxBrighten), maxDarken: r(halo.maxDarken) },
    highlight: { lit: r(hlA.lit), opposite: r(hlA.opposite), afterFlipLit: r(hlB.lit), afterFlipOldSide: r(hlBold.lit) },
  };
}

document.querySelector('[data-act="measure"]')!.addEventListener('click', () => {
  readout.textContent = JSON.stringify(measure(), null, 1);
});
document.querySelector('[data-act="reset"]')!.addEventListener('click', () => {
  for (const c of CONTROLS) setRange(c.key, DEFAULTS[c.key]);
});

/** Red/blue 50%-crossing separation along rows for an isolated dark->bright edge in [x0, x1]. */
function edgeFringe(x0: number, x1: number, y0: number, y1: number) {
  const sc = stage.scene!;
  stage.flush();
  const img = sc.read({ glass: true });
  const seps: number[] = [];
  for (let yy = y0; yy <= y1; yy += 1) {
    const j = Math.round(yy * img.dpr);
    const cross = (ch: number) => {
      for (let i = Math.round(x0 * img.dpr); i < Math.round(x1 * img.dpr); i++) {
        const a = img.data[(j * img.w + i) * 4 + ch];
        const b = img.data[(j * img.w + i + 1) * 4 + ch];
        if (a < 128 && b >= 128) return (i + (128 - a) / (b - a)) / img.dpr;
      }
      return NaN;
    };
    const r = cross(0);
    const b = cross(2);
    if (!isNaN(r) && !isNaN(b)) seps.push(Math.abs(r - b));
  }
  seps.sort((a, b) => a - b);
  const q = (p: number) => (seps.length ? seps[Math.min(seps.length - 1, Math.floor(seps.length * p))] : NaN);
  return { median: q(0.5), p90: q(0.9), max: seps.length ? seps[seps.length - 1] : NaN, rows: seps.length };
}

(window as unknown as Record<string, unknown>).__bench = {
  edgeFringe,
  stage,
  part,
  vals,
  measure,
  set(key: string, v: number) {
    setRange(key, v);
  },
  setTint(t: typeof tint) {
    tint = t;
  },
};
