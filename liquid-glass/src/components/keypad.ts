// 2 · Dialer keypad. Twelve circular regular-glass keys and a green call button in one scene.
// Digits and letter groups are page-owned text rasterised into an inner layer that each key's
// glass refracts, so a pressed key magnifies its own digit. Dragging hands the light from key to
// key through a liquid bridge (smooth-min merge). The display is DOM text animated on the shared
// clock: digits enter small and blurred, neighbours spring aside, deletions shrink out.

import { Stage, driftBlobs, type Part } from '../glass/stage';
import { makeShape, PALETTE, type Shape } from '../glass/scene';
import { makeLayer, drawTextEl, drawIcon, layoutRectIn } from '../glass/texture';
import { ICON, svg } from '../glass/icons';
import { Spring, FEEL, clamp, type Feel } from '../core/spring';
import { clock } from '../core/clock';
import { prefs, announce } from '../core/prefs';

/** Light fade after release: critically damped, ~2 % left after 370 ms. */
const LINGER: Feel = { response: 0.4, damping: 1.0 };
const PLUS_AFTER = 400;
const CALL_MS = 1500;
const MAX_DIGITS = 20;
const CALL_TAG = 20;

export const SCENE_KEYPAD = `
vec3 sceneBackdrop(vec2 p) { return world(p); }
// tex1 channels: r = digits and the handset, g = "Calling..." label, b = letter groups.
vec4 sceneInner(vec2 p, float level, float tag) {
  vec4 t = tex1(p);
  float c = uS[0].x;
  float isCall = step(${CALL_TAG - 0.5}, tag);
  float a = mix(t.r + t.b * 0.62, t.r * (1.0 - c) + t.g * c, isCall);
  a = clamp(a, 0.0, 1.0);
  return vec4(WHITE * a, a);
}
vec4 sceneOverlay(vec2 p, float level, float dNext) { return vec4(0.0); }
`;

interface Key {
  el: HTMLButtonElement;
  k: string;
  cx: number;
  cy: number;
  r: number;
  lift: Spring;
  glow: Spring;
  pop: Spring;
  focus: Spring;
  shape: Shape;
}

interface Digit {
  ch: string;
  el: HTMLSpanElement;
  x: Spring;
  s: Spring;
  o: Spring;
  w: number;
  dying: boolean;
}

const LABELS: Record<string, string> = { '*': 'star', '#': 'pound', '+': 'plus' };

class KeypadPart implements Part {
  glsl = SCENE_KEYPAD;
  maxShapes = 13;
  el: HTMLElement;
  keysEl: HTMLElement;
  keys: Key[] = [];
  callEl: HTMLButtonElement;
  callLabel: HTMLElement;
  callIcon: HTMLElement;
  call = {
    cx: 0,
    cy: 0,
    d: 80,
    wide: 196,
    press: new Spring(0, FEEL.quick),
    amt: new Spring(0, FEEL.snappy),
    focus: new Spring(0, FEEL.quick),
    until: -1,
    shape: makeShape('regular', {
      tint: PALETTE.green,
      tintAmt: 0.2,
      frost: 0.8,
      fill: 0.02,
      rim: 12,
      depth: 12,
      disp: 0.5,
      shadow: 0.34,
      hl: 1.0,
      tag: CALL_TAG,
    }),
  };
  delEl: HTMLButtonElement;
  delVis = new Spring(0, FEEL.snappy);
  delPress = new Spring(0, FEEL.quick);
  rowEl: HTMLElement;
  srEl: HTMLElement;
  displayW = 288;
  rowScale = new Spring(1, FEEL.snappy);
  digits: Digit[] = [];
  widthCache = new Map<string, number>();
  measurer: HTMLSpanElement;
  active = -1;
  landed = -1;
  landedAt = 0;
  plusDone = false;
  bridge: { a: number; b: number } | null = null;
  tapRelease: { i: number; at: number }[] = [];
  lastRel = { i: -1, at: 0 };
  w = 0;
  h = 0;
  texDirty = true;

  constructor(el: HTMLElement) {
    this.el = el;
    this.keysEl = el.querySelector<HTMLElement>('.keys')!;
    this.callEl = el.querySelector<HTMLButtonElement>('.call')!;
    this.callLabel = el.querySelector<HTMLElement>('.call-label')!;
    this.callIcon = el.querySelector<HTMLElement>('.call-icon')!;
    this.callIcon.innerHTML = svg('handset', { fill: true, size: 32 });
    this.delEl = el.querySelector<HTMLButtonElement>('.del')!;
    this.delEl.innerHTML = svg('backspace', { size: 30 });
    this.rowEl = el.querySelector<HTMLElement>('.digits-row')!;
    this.srEl = el.querySelector<HTMLElement>('.digits-text')!;
    this.measurer = document.createElement('span');
    this.measurer.className = 'dg';
    this.measurer.style.visibility = 'hidden';
    this.rowEl.appendChild(this.measurer);
    for (const b of el.querySelectorAll<HTMLButtonElement>('.key')) {
      this.keys.push({
        el: b,
        k: b.dataset.k!,
        cx: 0,
        cy: 0,
        r: 40,
        lift: new Spring(0, FEEL.quick),
        glow: new Spring(0, LINGER),
        pop: new Spring(0, FEEL.bouncy),
        focus: new Spring(0, FEEL.quick),
        shape: makeShape('regular', { frost: 1.4, fill: 0.05, disp: 0.65, hl: 0.9, shadow: 0.3, rim: 11, depth: 10 }),
      });
    }
  }

  get number(): string {
    return this.digits.filter((d) => !d.dying).map((d) => d.ch).join('');
  }

  layout(stage: Stage): void {
    this.w = stage.width;
    this.h = stage.height;
    const root = this.el;
    for (const k of this.keys) {
      const r = layoutRectIn(k.el, root);
      k.cx = r.x + r.w / 2;
      k.cy = r.y + r.h / 2;
      k.r = r.w / 2;
    }
    const c = layoutRectIn(this.callEl, root);
    this.call.cx = c.x + c.w / 2;
    this.call.cy = c.y + c.h / 2;
    this.call.d = c.h;
    this.call.wide = Math.max(c.h * 2.45, 190);
    const disp = this.el.querySelector<HTMLElement>('.display')!;
    this.displayW = disp.offsetWidth;
    this.widthCache.clear();
    this.relayoutDigits(true);
    this.texDirty = true;
    this.drawLayers(stage);
  }

  drawLayers(stage: Stage): void {
    const sc = stage.scene;
    if (!sc) return;
    this.texDirty = false;
    const root = this.el;
    // Inner layer: each channel is a separate mask so the shader can style and fade them.
    const inner = makeLayer(this.w, this.h, sc.dpr);
    const ctx = inner.ctx;
    ctx.globalCompositeOperation = 'lighter';
    for (const k of this.keys) {
      const kd = k.el.querySelector<HTMLElement>('.kd')!;
      const kl = k.el.querySelector<HTMLElement>('.kl')!;
      drawTextEl(ctx, kd, root, '#ff0000', layoutRectIn(kd, root));
      drawTextEl(ctx, kl, root, '#0000ff', layoutRectIn(kl, root));
    }
    const ir = layoutRectIn(this.callIcon, root);
    drawIcon(ctx, ICON.handset, ir, '#ff0000', { fill: true });
    drawTextEl(ctx, this.callLabel, root, '#00ff00', layoutRectIn(this.callLabel, root));
    sc.setTexture(1, inner.canvas);
    this.drawWorld(stage);
  }

  /** World layer: the dialled number, oversized and faint blue, so the keys have type to bend. */
  drawWorld(stage: Stage): void {
    const sc = stage.scene;
    if (!sc) return;
    const { canvas, ctx } = makeLayer(this.w, this.h, sc.dpr);
    const text = this.number || '0';
    let size = Math.min(this.h * 0.62, 420);
    ctx.font = `700 ${size}px "Inter Variable", Inter, sans-serif`;
    const wmax = this.w * 0.94;
    const m = ctx.measureText(text);
    if (m.width > wmax) {
      size *= wmax / m.width;
      ctx.font = `700 ${size}px "Inter Variable", Inter, sans-serif`;
    }
    if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = `${-0.04 * size}px`;
    ctx.fillStyle = 'rgba(10, 132, 255, 0.12)';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, this.w / 2, this.h * 0.52);
    sc.setTexture(0, canvas);
    sc.world = { blob: 0.09, grid: 36, gridAlpha: 0.08, text: 1 };
  }

  // ---------- display ----------

  charW(ch: string): number {
    let w = this.widthCache.get(ch);
    if (w === undefined) {
      this.measurer.textContent = ch;
      w = this.measurer.getBoundingClientRect().width || 24;
      this.widthCache.set(ch, w);
    }
    return w;
  }

  relayoutDigits(jump = false): void {
    const live = this.digits.filter((d) => !d.dying);
    let total = 0;
    for (const d of live) {
      d.w = this.charW(d.ch);
      total += d.w;
    }
    let x = -total / 2;
    for (const d of live) {
      if (jump) d.x.set(x);
      else d.x.to(x, FEEL.snappy);
      x += d.w;
    }
    const fit = total > this.displayW - 8 ? (this.displayW - 8) / total : 1;
    if (jump) this.rowScale.set(fit);
    else this.rowScale.to(fit, FEEL.snappy);
    this.srEl.textContent = this.number;
    this.delVis.to(live.length ? 1 : 0, FEEL.snappy);
    if (live.length) this.delEl.hidden = false;
  }

  addDigit(ch: string, pop = false): void {
    if (this.number.length >= MAX_DIGITS) return;
    const el = document.createElement('span');
    el.className = 'dg';
    el.textContent = ch;
    this.rowEl.appendChild(el);
    const d: Digit = {
      ch,
      el,
      x: new Spring(0, FEEL.snappy),
      s: new Spring(pop ? 0.62 : 0.45, pop ? FEEL.bouncy : FEEL.quick),
      o: new Spring(0, FEEL.quick),
      w: this.charW(ch),
      dying: false,
    };
    // The newcomer starts flush against the current right edge of the row and travels with it,
    // so it never sits on top of a digit that is still sliding aside.
    const prev = [...this.digits].reverse().find((q) => !q.dying);
    this.digits.push(d);
    const live = this.digits.filter((q) => !q.dying);
    const total = live.reduce((a, q) => a + this.charW(q.ch), 0);
    d.x.set(prev ? prev.x.x + prev.w : total / 2 - d.w);
    d.s.to(1, pop ? FEEL.bouncy : FEEL.quick);
    if (pop) d.s.kick(2.2);
    d.o.to(1, FEEL.quick);
    this.relayoutDigits();
    this.applyDigit(d);
    this.onNumberChanged();
  }

  removeLast(silent = false): string | null {
    for (let i = this.digits.length - 1; i >= 0; i--) {
      const d = this.digits[i];
      if (d.dying) continue;
      d.dying = true;
      d.s.to(0.4, FEEL.quick);
      d.o.to(0, FEEL.quick);
      this.relayoutDigits();
      this.onNumberChanged();
      if (!silent) announce(`Deleted ${LABELS[d.ch] ?? d.ch}`);
      return d.ch;
    }
    return null;
  }

  onNumberChanged(): void {
    this.texDirty = true;
  }

  applyDigit(d: Digit): void {
    const o = clamp(d.o.x, 0, 1);
    d.el.style.transform = `translate3d(${d.x.x.toFixed(2)}px,0,0) scale(${Math.max(0, d.s.x).toFixed(4)})`;
    d.el.style.opacity = o.toFixed(3);
    const blur = (1 - o) * 7;
    d.el.style.filter = blur > 0.05 && !prefs.reducedMotion ? `blur(${blur.toFixed(2)}px)` : 'none';
  }

  // ---------- keys ----------

  hit(x: number, y: number, slack = 13): number {
    let best = -1;
    let bestD = 1e9;
    for (let i = 0; i < this.keys.length; i++) {
      const k = this.keys[i];
      const d = Math.hypot(x - k.cx, y - k.cy);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    if (best < 0) return -1;
    // Voronoi inside the grid: the nearest key owns the point up to `slack` past its rim. A press
    // needs to land near a key; a drag already in progress keeps ownership across the whole gap,
    // so the light never drops out between two keys.
    return bestD < this.keys[best].r + slack ? best : -1;
  }

  activate(i: number, landing: boolean): void {
    const k = this.keys[i];
    k.lift.to(1, FEEL.quick);
    k.glow.set(1);
    this.active = i;
    if (landing) {
      this.landed = i;
      this.landedAt = clock.now();
      this.plusDone = false;
      this.addDigit(k.k);
      announce(LABELS[k.k] ?? k.k);
      try {
        navigator.vibrate?.(4);
      } catch {
        /* not supported */
      }
    }
  }

  release(i: number): void {
    const k = this.keys[i];
    this.lastRel = { i, at: clock.now() };
    k.lift.to(0, FEEL.bouncy);
    k.glow.to(0, LINGER);
    if (this.active === i) this.active = -1;
  }

  handoff(to: number): void {
    // A finger that slid off a key a moment ago still bridges to the next one.
    const from = this.active >= 0 ? this.active : this.lastRel.i >= 0 && clock.now() - this.lastRel.at < 180 ? this.lastRel.i : -1;
    if (from === to) return;
    if (this.active >= 0) this.release(this.active);
    if (to >= 0) {
      this.activate(to, false);
      if (from >= 0) this.bridge = { a: from, b: to };
    }
    this.landed = -1;
  }

  /** Keyboard or assistive tech: press, enter, release a moment later on the shared clock. */
  tap(i: number): void {
    if (this.active >= 0 && this.active !== i) this.release(this.active);
    this.activate(i, true);
    this.tapRelease.push({ i, at: clock.now() + 110 });
  }

  // ---------- call ----------

  startCall(): void {
    if (this.call.until > 0) return;
    this.call.amt.to(1, FEEL.snappy);
    this.call.until = clock.now() + CALL_MS;
    this.callEl.setAttribute('aria-label', 'Calling');
    announce(this.number ? `Calling ${this.number.split('').join(' ')}` : 'Calling');
  }

  // ---------- frame ----------

  update(dt: number, t: number, stage: Stage): boolean {
    let moving = false;
    if (this.texDirty) this.drawLayers(stage);

    // Keyboard taps release after a short hold.
    for (let j = this.tapRelease.length - 1; j >= 0; j--) {
      const q = this.tapRelease[j];
      if (t >= q.at) {
        if (this.active === q.i) this.release(q.i);
        this.tapRelease.splice(j, 1);
      }
    }

    // Holding 0 turns the entered 0 into a plus, with a pop.
    if (this.active >= 0 && this.active === this.landed && !this.plusDone) {
      const k = this.keys[this.active];
      if (k.k === '0' && t - this.landedAt >= PLUS_AFTER) {
        this.plusDone = true;
        const last = this.digits.filter((d) => !d.dying).pop();
        if (last && last.ch === '0') {
          this.removeLast(true);
          this.addDigit('+', true);
          announce('plus');
        }
        if (!prefs.reducedMotion) k.pop.kick(2.6);
        k.glow.set(1);
      }
    }

    for (const k of this.keys) {
      moving = k.lift.step(dt) || moving;
      moving = k.glow.step(dt) || moving;
      moving = k.pop.step(dt) || moving;
      moving = k.focus.step(dt) || moving;
      const s = 1 + 0.08 * k.lift.x + 0.07 * k.pop.x;
      k.el.style.transform = Math.abs(s - 1) > 1e-4 ? `scale(${s.toFixed(4)})` : '';
      k.el.style.setProperty('--lit', clamp(k.glow.x, 0, 1).toFixed(3));
    }

    // Call button: deep squish on press, capsule while "calling".
    const c = this.call;
    if (c.until > 0 && t >= c.until) {
      c.until = -1;
      c.amt.to(0, FEEL.snappy);
      this.callEl.setAttribute('aria-label', 'Call');
      announce('Call ended');
    }
    moving = c.press.step(dt) || moving;
    moving = c.amt.step(dt) || moving;
    moving = c.focus.step(dt) || moving;
    const amt = clamp(c.amt.x, 0, 1.2);
    const cw = c.d + (c.wide - c.d) * amt;
    const squish = 1 - 0.1 * c.press.x;
    this.callEl.style.width = `${cw.toFixed(2)}px`;
    this.callEl.style.transform = Math.abs(squish - 1) > 1e-4 ? `scale(${squish.toFixed(4)})` : '';
    this.callLabel.style.opacity = clamp(amt, 0, 1).toFixed(3);
    this.callIcon.style.opacity = clamp(1 - amt * 1.4, 0, 1).toFixed(3);

    // Delete control appears with the first digit and steps aside during a call.
    moving = this.delVis.step(dt) || moving;
    moving = this.delPress.step(dt) || moving;
    const dv = clamp(this.delVis.x * (1 - clamp(amt, 0, 1)), 0, 1);
    this.delEl.style.opacity = dv.toFixed(3);
    this.delEl.style.transform = `scale(${((0.7 + 0.3 * dv) * (1 - 0.04 * this.delPress.x)).toFixed(4)})`;
    if (this.delVis.target === 0 && this.delVis.x < 0.02 && !this.delEl.hidden) {
      if (document.activeElement === this.delEl) this.callEl.focus();
      this.delEl.hidden = true;
    }

    // Display digits.
    moving = this.rowScale.step(dt) || moving;
    this.rowEl.style.transform = `scale(${this.rowScale.x.toFixed(4)})`;
    for (let j = this.digits.length - 1; j >= 0; j--) {
      const d = this.digits[j];
      let m = d.x.step(dt);
      m = d.s.step(dt) || m;
      m = d.o.step(dt) || m;
      this.applyDigit(d);
      if (d.dying && d.o.x < 0.02) {
        d.el.remove();
        this.digits.splice(j, 1);
        continue;
      }
      moving = m || moving;
    }

    if (stage.scene) {
      stage.scene.blobs = driftBlobs(
        stage,
        [
          { x: 0.2, y: 0.25, r: 0.34, c: 0 },
          { x: 0.5, y: 0.86, r: 0.16, c: 1, ax: 0.02, ay: 0.02 },
          { x: 0.85, y: 0.4, r: 0.3, c: 0.2 },
          { x: 0.7, y: 0.9, r: 0.2, c: 0.8 },
        ],
        t,
      );
    }
    return moving || c.until > 0;
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    const shapes: Shape[] = [];
    for (const k of this.keys) {
      const l = k.lift.x;
      const g = clamp(k.glow.x, 0, 1.2);
      const s = 1 + 0.08 * l + 0.07 * k.pop.x;
      Object.assign(k.shape, {
        x: k.cx,
        y: k.cy,
        w: k.r * 2 * s,
        h: k.r * 2 * s,
        r: k.r * s,
        rim: 11 + 4 * l,
        depth: 10 + 6 * l,
        mag: 1 + 0.13 * l,
        disp: 0.65 + 0.3 * l,
        glow: 1.55 * g,
        lift: 0.12 + 0.88 * clamp(l, 0, 1.2),
        shadow: 0.3 + 0.08 * l,
        focus: k.focus.x,
      });
      shapes.push(k.shape);
    }
    const c = this.call;
    const amt = clamp(c.amt.x, 0, 1.2);
    const sq = 1 - 0.1 * c.press.x;
    const cw = (c.d + (c.wide - c.d) * amt) * sq;
    const ch = c.d * sq;
    Object.assign(c.shape, {
      x: c.cx,
      y: c.cy,
      w: cw,
      h: ch,
      r: ch / 2,
      rim: 12 + 5 * c.press.x,
      depth: 12 + 8 * c.press.x,
      glow: 0.5 * c.press.x,
      lift: 0.2 + 0.5 * amt,
      focus: c.focus.x,
    });
    shapes.push(c.shape);
    sc.shapes = shapes;
    sc.params[0] = clamp(amt, 0, 1);

    // Liquid bridge while the light hands off between two keys.
    sc.merges[0] = [-1, -1, 0];
    sc.merges[1] = [-1, -1, 0];
    const b = this.bridge;
    if (b) {
      const A = this.keys[b.a];
      const B = this.keys[b.b];
      const la = clamp(A.lift.x, 0, 1);
      const lb = clamp(B.lift.x, 0, 1);
      const amtB = clamp(4 * la * lb, 0, 1);
      if (amtB < 0.01 && la < 0.05) this.bridge = null;
      else {
        const gap = Math.hypot(A.cx - B.cx, A.cy - B.cy) - A.shape.w / 2 - B.shape.w / 2;
        const k = Math.min(2.3 * Math.max(gap, 0) + 16, 96) * amtB;
        sc.merges[0] = [b.a, b.b, k];
      }
    }
  }
}

export function mountKeypad(stageEl: HTMLElement): { stage: Stage; part: KeypadPart } {
  const part = new KeypadPart(stageEl);
  const stage = new Stage(stageEl, part);
  const keysEl = part.keysEl;
  let pid: number | null = null;
  const local = (e: PointerEvent) => {
    const r = stageEl.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  keysEl.addEventListener('pointerdown', (e) => {
    if (pid !== null) return;
    const p = local(e);
    const i = part.hit(p.x, p.y);
    if (i < 0) return;
    pid = e.pointerId;
    keysEl.setPointerCapture(e.pointerId);
    e.preventDefault();
    if (part.active >= 0) part.release(part.active);
    part.activate(i, true);
    stage.scene?.invalidate();
  });
  keysEl.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const p = local(e);
    const i = part.hit(p.x, p.y, 34);
    if (i !== part.active) {
      if (i < 0) {
        if (part.active >= 0) part.release(part.active);
        part.landed = -1;
      } else part.handoff(i);
    }
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (part.active >= 0) part.release(part.active);
    part.landed = -1;
  };
  keysEl.addEventListener('pointerup', up);
  keysEl.addEventListener('pointercancel', up);
  // Keyboard activation of a focused key (Enter / Space) arrives as a click with detail 0.
  part.keys.forEach((k, i) => {
    k.el.addEventListener('click', (e) => {
      if ((e as MouseEvent).detail === 0) part.tap(i);
    });
    k.el.addEventListener('focus', () => k.focus.to(k.el.matches(':focus-visible') ? 1 : 0, FEEL.quick));
    k.el.addEventListener('blur', () => k.focus.to(0, FEEL.quick));
  });

  // Call button.
  const call = part.callEl;
  call.addEventListener('pointerdown', (e) => {
    if (part.call.until > 0) return;
    call.setPointerCapture(e.pointerId);
    part.call.press.to(1, FEEL.quick).kick(4);
    stage.scene?.invalidate();
  });
  const callUp = () => part.call.press.to(0, FEEL.bouncy);
  call.addEventListener('pointerup', callUp);
  call.addEventListener('pointercancel', callUp);
  call.addEventListener('click', (e) => {
    // Keyboard activation gets the same squish as a press, as a pulse.
    if ((e as MouseEvent).detail === 0 && !prefs.reducedMotion) part.call.press.kick(7);
    part.startCall();
  });
  call.addEventListener('focus', () => part.call.focus.to(call.matches(':focus-visible') ? 1 : 0, FEEL.quick));
  call.addEventListener('blur', () => part.call.focus.to(0, FEEL.quick));

  // Delete.
  const del = part.delEl;
  del.addEventListener('pointerdown', () => part.delPress.to(1, FEEL.quick));
  const delUp = () => part.delPress.to(0, FEEL.bouncy);
  del.addEventListener('pointerup', delUp);
  del.addEventListener('pointercancel', delUp);
  del.addEventListener('pointerleave', delUp);
  del.addEventListener('click', () => part.removeLast());

  // Hardware keyboard: digits, star, pound, plus, Backspace. Only while the keypad owns focus,
  // or nothing on the page has focus and the keypad is on screen.
  const keyIndex = new Map(part.keys.map((k, i) => [k.k, i]));
  const held = new Set<string>();
  const ours = () => {
    const a = document.activeElement;
    if (a && a !== document.body) return stageEl.contains(a);
    return stage.visible;
  };
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey || !ours()) return;
    const key = e.key;
    if (keyIndex.has(key)) {
      e.preventDefault();
      if (e.repeat || held.has(key)) return;
      held.add(key);
      const i = keyIndex.get(key)!;
      if (part.active >= 0 && part.active !== i) part.release(part.active);
      part.activate(i, true);
    } else if (key === '+') {
      e.preventDefault();
      part.addDigit('+', true);
      announce('plus');
      const z = part.keys[keyIndex.get('0')!];
      z.glow.set(1);
      z.glow.to(0, LINGER);
      if (!prefs.reducedMotion) z.pop.kick(2.6);
    } else if (key === 'Backspace') {
      e.preventDefault();
      part.delPress.to(1, FEEL.quick);
      part.removeLast();
    }
  });
  document.addEventListener('keyup', (e) => {
    const key = e.key;
    if (held.has(key)) {
      held.delete(key);
      const i = keyIndex.get(key)!;
      if (part.active === i) part.release(i);
      part.landed = -1;
    }
    if (key === 'Backspace') part.delPress.to(0, FEEL.bouncy);
  });
  return { stage, part };
}
