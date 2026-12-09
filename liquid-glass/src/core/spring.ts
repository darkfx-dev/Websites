// Spring physics. Every moving value on the page goes through this file.
// Springs are integrated analytically (closed form), so any frame time is stable,
// a retarget keeps the current velocity (interruptible), and velocity can be injected
// from a finger on release.

import { prefs } from './prefs';

export interface Feel {
  /** Seconds to (roughly) arrive. Equivalent to SwiftUI's `response`. */
  response: number;
  /** Damping ratio. 1 = no overshoot, lower = more bounce. */
  damping: number;
}

// Tuned values. See notes/DECISIONS.md for the history behind them.
export const FEEL = {
  smooth: { response: 0.5, damping: 1.0 },
  snappy: { response: 0.38, damping: 0.86 },
  bouncy: { response: 0.42, damping: 0.72 },
  gentle: { response: 0.7, damping: 0.9 },
  // Utility feels built from the same physics.
  track: { response: 0.12, damping: 1.0 }, // finger catch-up, effectively instant
  quick: { response: 0.22, damping: 0.9 }, // press-in
  shake: { response: 0.3, damping: 0.32 }, // damped failure shake (~3 visible swings)
} satisfies Record<string, Feel>;

const TWO_PI = Math.PI * 2;
const FADE_MS = 120;

export class Spring {
  x: number;
  v = 0;
  target: number;
  feel: Feel;
  eps: number;
  // reduced-motion tween state
  private from = 0;
  private tweenT = -1;

  constructor(x: number, feel: Feel = FEEL.snappy, eps = 0.0005) {
    this.x = x;
    this.target = x;
    this.feel = feel;
    this.eps = eps;
  }

  /** Retarget. Keeps current position and velocity, so it is always interruptible. */
  to(target: number, feel?: Feel): this {
    if (feel) this.feel = feel;
    if (target !== this.target) {
      this.target = target;
      if (prefs.reducedMotion) {
        this.from = this.x;
        this.tweenT = 0;
      }
    }
    return this;
  }

  /** Jump without animation. */
  set(x: number): this {
    this.x = x;
    this.target = x;
    this.v = 0;
    this.tweenT = -1;
    return this;
  }

  /** Add velocity (units per second), e.g. a finger's speed on release or a press kick. */
  kick(v: number): this {
    if (!prefs.reducedMotion) this.v += v;
    return this;
  }

  get settled(): boolean {
    return this.x === this.target && this.v === 0;
  }

  step(dtMs: number): boolean {
    if (this.x === this.target && this.v === 0) return false;
    if (prefs.reducedMotion) {
      if (this.tweenT < 0) {
        this.from = this.x;
        this.tweenT = 0;
      }
      this.tweenT += dtMs;
      const u = Math.min(1, this.tweenT / FADE_MS);
      const e = 1 - (1 - u) * (1 - u);
      this.x = this.from + (this.target - this.from) * e;
      this.v = 0;
      if (u >= 1) {
        this.x = this.target;
        this.tweenT = -1;
        return false;
      }
      return true;
    }
    const dt = dtMs / 1000;
    const w0 = TWO_PI / Math.max(0.02, this.feel.response);
    const z = this.feel.damping;
    const x0 = this.x - this.target;
    const v0 = this.v;
    let x: number;
    let v: number;
    if (z < 0.999) {
      const wd = w0 * Math.sqrt(1 - z * z);
      const a = z * w0;
      const e = Math.exp(-a * dt);
      const c = Math.cos(wd * dt);
      const s = Math.sin(wd * dt);
      const B = (v0 + a * x0) / wd;
      x = e * (x0 * c + B * s);
      v = e * ((B * wd - a * x0) * c - (x0 * wd + a * B) * s);
    } else if (z <= 1.001) {
      const e = Math.exp(-w0 * dt);
      const B = v0 + w0 * x0;
      x = (x0 + B * dt) * e;
      v = (B - w0 * (x0 + B * dt)) * e;
    } else {
      const sq = Math.sqrt(z * z - 1);
      const r1 = -w0 * (z - sq);
      const r2 = -w0 * (z + sq);
      const c2 = (v0 - r1 * x0) / (r2 - r1);
      const c1 = x0 - c2;
      const e1 = Math.exp(r1 * dt);
      const e2 = Math.exp(r2 * dt);
      x = c1 * e1 + c2 * e2;
      v = c1 * r1 * e1 + c2 * r2 * e2;
    }
    if (Math.abs(x) < this.eps && Math.abs(v) < this.eps * 10) {
      this.x = this.target;
      this.v = 0;
      return false;
    }
    this.x = this.target + x;
    this.v = v;
    return true;
  }
}

/** A 2D spring pair sharing one feel. */
export class Spring2 {
  x: Spring;
  y: Spring;
  constructor(x: number, y: number, feel: Feel = FEEL.snappy, eps = 0.01) {
    this.x = new Spring(x, feel, eps);
    this.y = new Spring(y, feel, eps);
  }
  to(x: number, y: number, feel?: Feel): this {
    this.x.to(x, feel);
    this.y.to(y, feel);
    return this;
  }
  set(x: number, y: number): this {
    this.x.set(x);
    this.y.set(y);
    return this;
  }
  step(dt: number): boolean {
    const a = this.x.step(dt);
    const b = this.y.step(dt);
    return a || b;
  }
}

/** Apple-style rubber band. `offset` past the limit, `dim` the control's size. */
export function rubberband(offset: number, dim: number, c = 0.55): number {
  const s = Math.sign(offset);
  const o = Math.abs(offset);
  return s * (1 - 1 / ((o * c) / dim + 1)) * dim;
}

/** Clamp `x` into [min, max], rubber-banding the overshoot. */
export function rubberClamp(x: number, min: number, max: number, dim: number): number {
  if (x < min) return min + rubberband(x - min, dim);
  if (x > max) return max + rubberband(x - max, dim);
  return x;
}

/** Where a flick would come to rest (UIScrollView-style projection). v in px/s. */
export function project(v: number, rate = 0.99): number {
  return ((v / 1000) * rate) / (1 - rate);
}

/** Finger velocity from recent samples (px/s), measured on the shared clock. */
export class VelocityTracker {
  private s: { t: number; x: number; y: number }[] = [];
  reset(): void {
    this.s.length = 0;
  }
  add(t: number, x: number, y: number): void {
    this.s.push({ t, x, y });
    if (this.s.length > 12) this.s.shift();
  }
  get(): { x: number; y: number } {
    const s = this.s;
    if (s.length < 2) return { x: 0, y: 0 };
    const last = s[s.length - 1];
    let first = s[0];
    for (let i = s.length - 2; i >= 0; i--) {
      if (last.t - s[i].t > 100) break;
      first = s[i];
    }
    const dt = (last.t - first.t) / 1000;
    if (dt <= 0.001) return { x: 0, y: 0 };
    return { x: (last.x - first.x) / dt, y: (last.y - first.y) / dt };
  }
}

export const clamp = (x: number, a: number, b: number): number => Math.min(b, Math.max(a, x));
export const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
