// 1 · Hero prism. A thick clear-glass prism floating over page-owned display type.
// Follows the pointer on the gentle spring, follows a finger when dragged, drifts on a slow
// loop when idle, leans its highlight toward the pointer, stretches along its travel,
// lifts when pressed, and two satellites orbit and merge into it like liquid every 8 s.

import { Stage, driftBlobs, type Part } from '../glass/stage';
import { makeShape, type Shape } from '../glass/scene';
import { SCENE_WORLD } from '../glass/shader';
import { makeLayer, drawTextEl } from '../glass/texture';
import { Spring, Spring2, FEEL, clamp, smoothstep, mix, rubberClamp, project, VelocityTracker } from '../core/spring';
import { clock } from '../core/clock';
import { prefs } from '../core/prefs';

const IDLE_AFTER = 2600;
const VISIT_EVERY = 8000;
const BASE_LIGHT = Math.atan2(-0.83, -0.55);

interface Sat {
  ang: number;
  dir: number;
  dist: Spring;
  el: HTMLElement;
  shape: Shape;
}

function angDiff(a: number, b: number): number {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

class HeroPart implements Part {
  glsl = SCENE_WORLD;
  maxShapes = 3;
  el: HTMLElement;
  prismEl: HTMLElement;
  size = 300;
  pos = new Spring2(0, 0, FEEL.gentle, 0.02);
  press = new Spring(0, FEEL.bouncy);
  lean = new Spring(0, FEEL.smooth);
  stretch = new Spring(0, FEEL.snappy);
  stretchAng = 0;
  // Landing squash after a release: + = wider and shorter. Kicked, never targeted.
  wob = new Spring(0, FEEL.bouncy);
  mode: 'idle' | 'pointer' | 'drag' = 'idle';
  lastActivity = -1e9;
  pointer = { x: 0, y: 0, has: false };
  grab = { x: 0, y: 0 };
  vt = new VelocityTracker();
  placed = false;
  prism: Shape = makeShape('clear');
  sats: Sat[];
  w = 0;
  h = 0;

  constructor(el: HTMLElement) {
    this.el = el;
    this.prismEl = el.querySelector<HTMLElement>('.prism')!;
    const sEls = el.querySelectorAll<HTMLElement>('.sat');
    this.sats = [0, 1].map((i) => ({
      ang: i === 0 ? -0.6 : 2.4,
      dir: i === 0 ? 1 : -1,
      dist: new Spring(0, FEEL.gentle, 0.05),
      el: sEls[i],
      shape: makeShape('clear', { depth: 9, rim: 10, disp: 1.0, mag: 1.05, shadow: 0.28, hl: 1.1 }),
    }));
    for (const s of this.sats) s.el.classList.add('gl-drawn');
  }

  restPos(t: number): { x: number; y: number } {
    if (prefs.reducedMotion) return { x: this.w * 0.56, y: this.h * 0.5 };
    const k = t / 1000;
    const narrow = this.w < 700;
    const ax = narrow ? 0.22 : 0.2;
    return {
      x: this.w * (0.5 + ax * Math.sin(k * 0.33)),
      y: this.h * (0.5 + 0.17 * Math.sin(k * 0.61 + 1.1)),
    };
  }

  bounds(): [number, number, number, number] {
    return [this.size * 0.2, this.w - this.size * 0.2, this.size * 0.25, this.h - this.size * 0.25];
  }

  orbitR(): number {
    return this.size * 0.5 + this.satR() + this.size * 0.2;
  }
  satR(): number {
    return Math.round(this.size * 0.085);
  }

  layout(stage: Stage): void {
    this.w = stage.width;
    this.h = stage.height;
    this.size = Math.round(clamp(Math.min(this.w * 0.5, this.h * 0.36), 200, 340));
    if (!this.placed) {
      const p = this.restPos(clock.now());
      this.pos.set(p.x, p.y);
      for (const s of this.sats) s.dist.set(this.orbitR());
      this.placed = true;
    }
    const sc = stage.scene;
    if (!sc) return;
    sc.world = { blob: 0.085, grid: 40, gridAlpha: 0.075, text: 1 };
    const { canvas, ctx } = makeLayer(this.w, this.h, sc.dpr);
    for (const line of this.el.querySelectorAll<HTMLElement>('.hl')) drawTextEl(ctx, line, this.el, '#F5F5F7');
    for (const line of this.el.querySelectorAll<HTMLElement>('.hbl')) drawTextEl(ctx, line, this.el, 'rgba(245,245,247,0.62)');
    sc.setTexture(0, canvas);
  }

  update(dt: number, t: number, stage: Stage): boolean {
    let target: { x: number; y: number };
    const idle = this.mode === 'idle' || (this.mode === 'pointer' && t - this.lastActivity > IDLE_AFTER);
    const [x0, x1, y0, y1] = this.bounds();
    let moving: boolean;
    if (this.mode === 'drag') {
      // Direct manipulation: the glass stays under the finger, rubber-banding past the edges.
      const tx = rubberClamp(this.pointer.x - this.grab.x, x0, x1, this.size);
      const ty = rubberClamp(this.pointer.y - this.grab.y, y0, y1, this.size);
      const v = this.vt.get();
      this.pos.x.to(tx).x = tx;
      this.pos.y.to(ty).x = ty;
      this.pos.x.v = v.x;
      this.pos.y.v = v.y;
      moving = true;
    } else {
      if (!idle && this.pointer.has) target = { x: this.pointer.x, y: this.pointer.y };
      else target = this.restPos(t);
      target.x = clamp(target.x, x0, x1);
      target.y = clamp(target.y, y0, y1);
      this.pos.to(target.x, target.y, FEEL.gentle);
      moving = this.pos.step(dt);
    }
    moving = this.press.step(dt) || moving;

    // Squash and stretch from velocity: longer along travel, thinner across, area kept.
    const vx = this.pos.x.v;
    const vy = this.pos.y.v;
    const speed = Math.hypot(vx, vy);
    if (speed > 30) this.stretchAng = Math.atan2(vy, vx);
    this.stretch.to(prefs.reducedMotion ? 0 : clamp(speed / 14000, 0, 0.07), FEEL.snappy);
    moving = this.stretch.step(dt) || moving;
    moving = this.wob.step(dt) || moving;

    // Highlight leans toward the pointer and slides opposite to motion.
    let leanT = 0;
    if (this.pointer.has && !idle) {
      const toP = Math.atan2(this.pointer.y - this.pos.y.x, this.pointer.x - this.pos.x.x);
      const dist = Math.hypot(this.pointer.y - this.pos.y.x, this.pointer.x - this.pos.x.x);
      leanT = clamp(angDiff(toP, BASE_LIGHT) * 0.32 * smoothstep(10, 160, dist), -0.75, 0.75);
    }
    leanT += clamp(-vx / 5000, -0.35, 0.35);
    this.lean.to(leanT, FEEL.smooth);
    moving = this.lean.step(dt) || moving;

    // Satellites: slow orbit, one visits (merges in) every 8 s.
    const visitIdx = Math.floor(t / VISIT_EVERY) % 2;
    const phase = (t % VISIT_EVERY) / VISIT_EVERY;
    for (let i = 0; i < this.sats.length; i++) {
      const s = this.sats[i];
      if (!prefs.reducedMotion) s.ang += (dt / 1000) * 0.32 * s.dir;
      // A visit has three beats: drift in until the surfaces touch and a liquid neck forms,
      // sink half way in, then pull away so the neck stretches thin and snaps.
      const mine = !prefs.reducedMotion && i === visitIdx;
      const r = this.satR();
      let d = this.orbitR();
      let feel = FEEL.bouncy;
      if (mine && phase > 0.38 && phase < 0.52) {
        d = this.size * 0.5 + r * 0.35;
        feel = FEEL.gentle;
      } else if (mine && phase >= 0.52 && phase < 0.66) {
        d = this.size * 0.5 - r * 0.45;
        feel = FEEL.gentle;
      } else if (mine && phase >= 0.66 && phase < 0.8) {
        feel = FEEL.gentle;
      }
      s.dist.to(d, feel);
      moving = s.dist.step(dt) || moving;
    }

    // DOM hit areas follow the glass.
    const sc = 1 + 0.06 * this.press.x;
    this.prismEl.style.width = `${this.size}px`;
    this.prismEl.style.height = `${this.size}px`;
    this.prismEl.style.borderRadius = `${this.size * 0.3}px`;
    this.prismEl.style.transform = `translate3d(${this.pos.x.x - this.size / 2}px, ${this.pos.y.x - this.size / 2}px, 0) scale(${sc})`;
    const r = this.satR();
    for (const s of this.sats) {
      const x = this.pos.x.x + Math.cos(s.ang) * s.dist.x;
      const y = this.pos.y.x + Math.sin(s.ang) * s.dist.x;
      s.el.style.width = s.el.style.height = `${r * 2}px`;
      s.el.style.transform = `translate3d(${x - r}px, ${y - r}px, 0)`;
    }

    if (stage.scene) {
      stage.scene.blobs = driftBlobs(
        stage,
        [
          { x: 0.16, y: 0.3, r: 0.32, c: 0 },
          { x: 0.8, y: 0.7, r: 0.3, c: 1 },
          { x: 0.58, y: 0.18, r: 0.2, c: 0.35 },
          { x: 0.36, y: 0.86, r: 0.22, c: 0.05 },
        ],
        t,
      );
    }
    return moving || !prefs.reducedMotion;
  }

  /**
   * Squash and stretch are quadrupoles (stretch along a is the same as along a + pi), so the
   * travel stretch and the landing squash add as vectors at twice the angle.
   */
  deform(): { angle: number; stretch: number } {
    const a2 = this.stretchAng * 2;
    const qx = this.stretch.x * Math.cos(a2) + this.wob.x;
    const qy = this.stretch.x * Math.sin(a2);
    return { angle: Math.atan2(qy, qx) / 2, stretch: Math.hypot(qx, qy) };
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    const p = this.press.x;
    const s = this.size * (1 + 0.06 * p);
    Object.assign(this.prism, {
      x: this.pos.x.x,
      y: this.pos.y.x,
      w: s,
      h: s,
      r: s * 0.3,
      ...this.deform(),
      depth: 26 * (1 + 0.25 * p),
      rim: Math.round(this.size * 0.085) * (1 + 0.15 * p),
      mag: 1.1 + 0.05 * p,
      disp: 0.5 * (1 + 0.1 * p),
      frost: 0.1,
      hl: 1.05,
      lift: 0.25 + 0.75 * p,
      shadow: 0.34,
      hlOff: this.lean.x,
    });
    const shapes: Shape[] = [this.prism];
    const r = this.satR();
    sc.merges[0] = [-1, -1, 0];
    sc.merges[1] = [-1, -1, 0];
    if (!prefs.reducedMotion) {
      this.sats.forEach((st, i) => {
        const x = this.pos.x.x + Math.cos(st.ang) * st.dist.x;
        const y = this.pos.y.x + Math.sin(st.ang) * st.dist.x;
        Object.assign(st.shape, { x, y, w: r * 2, h: r * 2, r, hlOff: this.lean.x * 0.6, lift: 0.3 });
        shapes.push(st.shape);
        const gap = st.dist.x - this.size * 0.5 - r;
        // Polynomial smooth-min bridges a gap g while g < k / 2, so a wide k lets the neck
        // reach out on approach and stretch to ~30 px before it snaps on the way out.
        const k = mix(0, this.size * 0.22, smoothstep(this.size * 0.3, 0, gap));
        sc.merges[i] = [0, i + 1, k];
      });
    }
    sc.shapes = shapes;
  }
}

export function mountHero(el: HTMLElement): { stage: Stage; part: HeroPart } {
  const part = new HeroPart(el);
  const stage = new Stage(el, part);
  const local = (e: PointerEvent) => {
    const r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  el.addEventListener('pointermove', (e) => {
    const p = local(e);
    part.pointer = { ...p, has: true };
    if (e.pointerType !== 'touch' && part.mode !== 'drag') part.mode = 'pointer';
    part.lastActivity = clock.eventNow();
  });
  el.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'touch' && part.mode !== 'drag') part.mode = 'idle';
  });
  const pressDown = () => {
    part.press.to(1, FEEL.quick).kick(5);
    stage.scene?.invalidate();
  };
  // Release: shrink back on the bouncy spring and land with a squash that rebounds once.
  const pressUp = () => {
    part.press.to(0, FEEL.bouncy);
    if (!prefs.reducedMotion) part.wob.kick(1.5);
  };
  // Mouse/pen: the prism is attached to the pointer, so a press anywhere on the hero lifts it.
  el.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'touch') return;
    part.pointer = { ...local(e), has: true };
    part.mode = 'pointer';
    part.lastActivity = clock.eventNow();
    pressDown();
  });
  el.addEventListener('pointerup', (e) => {
    if (e.pointerType !== 'touch') pressUp();
  });
  // Touch: drag starts on the prism only, so the page still scrolls everywhere else.
  part.prismEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return;
    part.prismEl.setPointerCapture(e.pointerId);
    const p = local(e);
    part.pointer = { ...p, has: true };
    part.grab = { x: p.x - part.pos.x.x, y: p.y - part.pos.y.x };
    part.vt.reset();
    part.vt.add(clock.eventNow(), p.x, p.y);
    part.mode = 'drag';
    part.lastActivity = clock.eventNow();
    pressDown();
  });
  part.prismEl.addEventListener('pointermove', (e) => {
    if (part.mode !== 'drag') return;
    const p = local(e);
    part.pointer = { ...p, has: true };
    part.vt.add(clock.eventNow(), p.x, p.y);
    part.lastActivity = clock.eventNow();
  });
  const end = () => {
    if (part.mode !== 'drag') return;
    part.mode = 'pointer';
    part.lastActivity = clock.eventNow();
    // Carry the flick: the gentle spring keeps the finger's velocity and coasts to where the
    // throw would have landed (inside the hero), then holds until the idle loop takes over.
    const v = part.vt.get();
    const [x0, x1, y0, y1] = part.bounds();
    part.pointer = {
      x: clamp(part.pos.x.x + project(v.x, 0.985), x0, x1),
      y: clamp(part.pos.y.x + project(v.y, 0.985), y0, y1),
      has: true,
    };
    pressUp();
  };
  part.prismEl.addEventListener('pointerup', end);
  part.prismEl.addEventListener('pointercancel', end);
  return { stage, part };
}
