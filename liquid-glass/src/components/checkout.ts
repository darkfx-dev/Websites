// 5 · Checkout. One glass shape carries the whole flow, every transition a morph:
//   idle capsule → (press) → 56 px circle with a spinning arc → swell + check + blue-to-green
//   wash → glass receipt card unfolding down over the summary → back to the capsule.
// Failure (Shift while paying, or the switch): the arc stops, the circle shakes on a damped
// spring (about three swings), and it returns as a blue "Try again" capsule. Demo only: fake
// items, no card fields, nothing leaves the page.

import { Stage, driftBlobs, type Part } from '../glass/stage';
import { makeShape, PALETTE, type Shape } from '../glass/scene';
import { makeLayer, drawTextEl, layoutRectIn, type Rect } from '../glass/texture';
import { Spring, FEEL, clamp, mix, type Feel } from '../core/spring';
import { clock } from '../core/clock';
import { prefs, announce } from '../core/prefs';

const PROCESS_MS = 1600;
const SUCCESS_MS = 950;
const SHAKE_MS = 620;
const WASH_MS = 760;
const CIRCLE = 56;
const SWELL = 64;
const RECEIPT_R = 26;
/** Receipt unfold: smooth spring, slightly slower so the fold reads. */
const UNFOLD: Feel = { response: 0.55, damping: 0.95 };

export const SCENE_CHECKOUT = `
// uS[0]: card rect.  uS[1]: card radius, dim, rows slide px, rows alpha.
// uS[2]: rows rect.  uS[3]: wash centre x, y, radius, strength.
vec3 sceneBackdrop(vec2 p) {
  vec3 c = world(p);
  vec4 C = uS[0];
  float d = sdgRoundBox(p - (C.xy + 0.5 * C.zw), 0.5 * C.zw, uS[1].x).x;
  float inCard = fillAA(d);
  vec3 card = RAISED + WHITE * 0.07 * (1.0 - smoothstep(0.0, 1.2, abs(d + 0.6)));
  vec4 R = uS[2];
  float a;
  if (p.x >= R.x && p.x <= R.x + R.z && p.y >= R.y && p.y <= R.y + R.w) {
    // Rows slide down and fade behind the receipt; clipped to their own band.
    vec2 q = p - vec2(0.0, uS[1].z);
    float keep = step(R.y, q.y) * step(q.y, R.y + R.w);
    a = tex1(q).a * keep * uS[1].w;
  } else {
    a = tex1(p).a;
  }
  card = mix(card, WHITE, a) * uS[1].y;
  c = mix(c, card, inCard);
  vec4 W = uS[3];
  if (W.w > 0.001) {
    float r = length(p - W.xy);
    float ring = exp(-pow((r - W.z) / 28.0, 2.0));
    vec3 wc = mix(BLUE, GREEN, clamp((r - W.z + 28.0) / 56.0, 0.0, 1.0));
    c += wc * ring * W.w * 0.42;
    c += mix(BLUE, GREEN, 0.5) * W.w * 0.05 * (1.0 - smoothstep(0.0, max(W.z, 1.0), r));
  }
  return c;
}
vec4 sceneInner(vec2 p, float level, float tag) { return vec4(0.0); }
vec4 sceneOverlay(vec2 p, float level, float dNext) { return vec4(0.0); }
`;

type State = 'idle' | 'processing' | 'success' | 'receipt' | 'failed';

class CheckoutPart implements Part {
  glsl = SCENE_CHECKOUT;
  maxShapes = 1;
  el: HTMLElement;
  cardEl: HTMLElement;
  rowsEl: HTMLElement;
  payEl: HTMLButtonElement;
  labelEl: HTMLElement;
  slotEl: HTMLElement;
  spinEl: SVGSVGElement;
  arcEl: SVGCircleElement;
  headEl: SVGCircleElement;
  checkEl: SVGSVGElement;
  checkPath: SVGPathElement;
  receiptEl: HTMLElement;
  doneEl: HTMLButtonElement;
  failEl: HTMLButtonElement;

  state: State = 'idle';
  since = 0;
  willFail = false;
  label = 'Pay $128.00';

  card: Rect = { x: 0, y: 0, w: 0, h: 0 };
  rows: Rect = { x: 0, y: 0, w: 0, h: 0 };
  slot: Rect = { x: 0, y: 0, w: 0, h: 0 };
  receipt: Rect = { x: 0, y: 0, w: 0, h: 0 };
  /** Offset of the positioned UI box (the overlays' containing block) inside the stage. */
  ui: Rect = { x: 0, y: 0, w: 0, h: 0 };

  // Shape geometry: centre, size, corner blend (0 capsule .. 1 card radius).
  sx = new Spring(0, FEEL.snappy);
  sy = new Spring(0, FEEL.snappy);
  sw = new Spring(0, FEEL.snappy);
  sh = new Spring(0, FEEL.snappy);
  rr = new Spring(0, FEEL.snappy);
  press = new Spring(0, FEEL.quick);
  shake = new Spring(0, FEEL.shake);
  tint = new Spring(0, FEEL.snappy); // 0 green .. 1 blue
  spark = new Spring(0, FEEL.smooth); // rainbow spike on success
  dim = new Spring(1, FEEL.smooth);
  slide = new Spring(0, FEEL.smooth);
  open = new Spring(0, UNFOLD);
  labelO = new Spring(1, FEEL.quick);
  spinO = new Spring(0, FEEL.quick);
  arcAmt = new Spring(0.28, FEEL.snappy);
  checkO = new Spring(0, FEEL.quick);
  checkDraw = new Spring(0, FEEL.snappy);
  focus = new Spring(0, FEEL.quick);
  angle = 0;
  spinRate = 1;
  washT = -1;
  unfolding = false;
  movedFocus = false;
  shape: Shape = makeShape('regular', {
    tint: PALETTE.green.slice() as Shape['tint'],
    tintAmt: 0.2,
    frost: 0.8,
    fill: 0.03,
    rim: 12,
    depth: 12,
    disp: 0.5,
    shadow: 0.34,
    hl: 1.0,
  });
  w = 0;
  h = 0;
  placed = false;

  constructor(el: HTMLElement) {
    this.el = el;
    this.cardEl = el.querySelector<HTMLElement>('.card')!;
    this.rowsEl = el.querySelector<HTMLElement>('.rows')!;
    this.payEl = el.querySelector<HTMLButtonElement>('.pay')!;
    this.labelEl = el.querySelector<HTMLElement>('.pay-label')!;
    this.spinEl = el.querySelector<SVGSVGElement>('.co-spin')!;
    this.arcEl = el.querySelector<SVGCircleElement>('.co-arc')!;
    this.checkEl = el.querySelector<SVGSVGElement>('.co-check')!;
    this.checkPath = this.checkEl.querySelector('path')!;
    this.receiptEl = el.querySelector<HTMLElement>('.receipt')!;
    this.doneEl = el.querySelector<HTMLButtonElement>('.rc-done')!;
    this.failEl = el.querySelector<HTMLButtonElement>('.fail-switch')!;
    // The button floats over a slot that keeps the column's layout while it morphs.
    this.slotEl = document.createElement('div');
    this.slotEl.className = 'pay-slot';
    this.slotEl.setAttribute('aria-hidden', 'true');
    this.payEl.before(this.slotEl);
    const NS = 'http://www.w3.org/2000/svg';
    this.headEl = document.createElementNS(NS, 'circle');
    this.headEl.setAttribute('class', 'co-head');
    this.headEl.setAttribute('r', '2.8');
    this.spinEl.appendChild(this.headEl);
  }

  layout(stage: Stage): void {
    this.w = stage.width;
    this.h = stage.height;
    const root = this.el;
    this.card = layoutRectIn(this.cardEl, root);
    this.rows = layoutRectIn(this.rowsEl, root);
    this.slot = layoutRectIn(this.slotEl, root);
    // Geometry lives in stage coordinates; the button, spinner, check and receipt are positioned
    // inside the UI box, so every DOM write subtracts its offset.
    this.ui = layoutRectIn((this.payEl.offsetParent as HTMLElement) || root, root);
    // The receipt covers the summary card and the button slot, a little proud of both.
    const top = this.card.y - 8;
    const bottom = this.slot.y + this.slot.h + 8;
    this.receipt = { x: this.card.x - 8, y: top, w: this.card.w + 16, h: bottom - top };
    const R = this.receipt;
    Object.assign(this.receiptEl.style, { left: `${R.x - this.ui.x}px`, top: `${R.y - this.ui.y}px`, width: `${R.w}px`, height: `${R.h}px` });
    this.applyTargets(true);
    const sc = stage.scene;
    if (!sc) return;
    // Card text for the glass to bend: drawn at the CSS colours' strength, coloured in GLSL.
    const t = makeLayer(this.w, this.h, sc.dpr);
    for (const e of this.cardEl.querySelectorAll<HTMLElement>('.co-h, .ri, .rp, .ti, .tp')) {
      const a = e.classList.contains('ri') ? 0.72 : e.classList.contains('ti') ? 0.72 : 1;
      drawTextEl(t.ctx, e, root, `rgba(255,255,255,${a})`);
    }
    // Hairline dividers between rows.
    t.ctx.fillStyle = 'rgba(255,255,255,0.1)';
    for (const r of this.rowsEl.querySelectorAll<HTMLElement>('.row')) {
      const rr = layoutRectIn(r, root);
      t.ctx.fillRect(rr.x, rr.y + rr.h - 0.5, rr.w, 1);
    }
    sc.setTexture(1, t.canvas);
    const wl = makeLayer(this.w, this.h, sc.dpr);
    const size = Math.min(this.h * 0.36, 260);
    wl.ctx.font = `700 ${size}px "Inter Variable", Inter, sans-serif`;
    if ('letterSpacing' in wl.ctx) (wl.ctx as unknown as { letterSpacing: string }).letterSpacing = `${-0.05 * size}px`;
    wl.ctx.fillStyle = 'rgba(48, 209, 88, 0.08)';
    wl.ctx.textBaseline = 'middle';
    wl.ctx.textAlign = 'center';
    wl.ctx.fillText('$128.00', this.w / 2, this.slot.y + this.slot.h / 2);
    sc.setTexture(0, wl.canvas);
    sc.world = { blob: 0.09, grid: 32, gridAlpha: 0.07, text: 1 };
  }

  /** Point every geometry spring at the current state's shape. */
  applyTargets(snap = false): void {
    const S = this.slot;
    const R = this.receipt;
    let x = S.x + S.w / 2;
    let y = S.y + S.h / 2;
    let w = S.w;
    let h = S.h;
    let r = 0;
    let feel = FEEL.snappy;
    if (this.state === 'processing' || this.state === 'failed') {
      w = CIRCLE;
      h = CIRCLE;
    } else if (this.state === 'success') {
      w = SWELL;
      h = SWELL;
      feel = FEEL.bouncy;
    } else if (this.state === 'receipt') {
      // Two beats: the circle rises to the top of the summary and widens into a bar, then the
      // bar unfolds downward. Centre and height share one spring, so the top edge holds still.
      x = R.x + R.w / 2;
      w = R.w;
      if (this.unfolding) {
        y = R.y + R.h / 2;
        h = R.h;
        r = 1;
        feel = UNFOLD;
      } else {
        y = R.y + CIRCLE / 2;
        h = CIRCLE;
      }
    }
    const pairs: [Spring, number][] = [
      [this.sx, x],
      [this.sy, y],
      [this.sw, w],
      [this.sh, h],
      [this.rr, r],
    ];
    for (const [s, v] of pairs) snap ? s.set(v) : s.to(v, feel);
  }

  enter(state: State): void {
    this.state = state;
    this.since = clock.now();
    const pay = this.payEl;
    if (state === 'processing') {
      pay.setAttribute('aria-disabled', 'true');
      this.el.setAttribute('aria-busy', 'true');
      this.rowsEl.classList.add('locked');
      this.labelO.to(0, FEEL.quick);
      this.spinO.to(1, FEEL.quick);
      this.arcAmt.to(0.28, FEEL.snappy);
      this.spinRate = 1;
      this.checkO.to(0, FEEL.quick);
      this.checkDraw.set(0);
      this.dim.to(0.8, FEEL.smooth);
      announce('Processing payment');
    } else if (state === 'success') {
      this.arcAmt.to(1, FEEL.snappy);
      this.checkO.to(1, FEEL.quick);
      this.checkDraw.to(1, FEEL.snappy);
      this.spark.set(1);
      this.spark.to(0, FEEL.smooth);
      this.washT = prefs.reducedMotion ? -1 : clock.now();
      if (!prefs.reducedMotion) this.sw.kick(260), this.sh.kick(260);
      try {
        navigator.vibrate?.(12);
      } catch {
        /* not supported */
      }
      announce('Payment complete');
    } else if (state === 'receipt') {
      this.unfolding = false;
      this.movedFocus = false;
      this.spinO.to(0, FEEL.quick);
      this.checkO.to(0, FEEL.quick);
      this.slide.to(1, FEEL.smooth);
      this.open.to(1, UNFOLD);
      this.receiptEl.hidden = false;
      pay.setAttribute('aria-hidden', 'true');
      pay.tabIndex = -1;
      this.el.removeAttribute('aria-busy');
      announce('Receipt. Order RS-20481. Paid $128.00.');
    } else if (state === 'failed') {
      this.spinRate = 0;
      this.spinO.to(0, FEEL.quick);
      if (!prefs.reducedMotion) this.shake.kick(-420);
      announce('Payment failed');
    } else if (state === 'idle') {
      pay.removeAttribute('aria-disabled');
      pay.removeAttribute('aria-hidden');
      pay.tabIndex = 0;
      this.el.removeAttribute('aria-busy');
      this.rowsEl.classList.remove('locked');
      this.labelO.to(1, FEEL.quick);
      this.spinO.to(0, FEEL.quick);
      this.checkO.to(0, FEEL.quick);
      this.dim.to(1, FEEL.smooth);
      this.slide.to(0, FEEL.smooth);
      this.open.to(0, FEEL.snappy);
      this.setLabel(this.tint.target > 0.5 ? 'Try again' : 'Pay $128.00');
    }
    this.applyTargets();
  }

  setLabel(t: string): void {
    this.label = t;
    this.labelEl.textContent = t;
  }

  pay(fail: boolean): void {
    if (this.state === 'processing' || this.state === 'success') return;
    if (this.state === 'receipt') return;
    this.willFail = fail;
    this.enter('processing');
  }

  done(): void {
    if (this.state !== 'receipt') return;
    this.tint.to(0, FEEL.snappy);
    this.enter('idle');
    // The button is hidden while the receipt is open; focus() on a hidden element silently fails.
    this.payEl.style.visibility = 'visible';
    this.payEl.focus({ preventScroll: true });
  }

  update(dt: number, t: number, stage: Stage): boolean {
    const now = clock.now();
    const age = now - this.since;
    if (this.state === 'processing' && age >= PROCESS_MS) this.enter(this.willFail ? 'failed' : 'success');
    else if (this.state === 'success' && age >= SUCCESS_MS) this.enter('receipt');
    else if (this.state === 'failed' && age >= SHAKE_MS) {
      this.tint.to(1, FEEL.snappy);
      this.enter('idle');
      announce('Try again');
    }
    if (this.state === 'receipt' && !this.unfolding && age >= 240) {
      this.unfolding = true;
      this.applyTargets();
    }
    if (this.state === 'receipt' && age > 520 && !this.movedFocus) {
      // Keyboard and screen-reader users land on Done once the receipt is readable.
      this.movedFocus = true;
      const a = document.activeElement;
      if (a === this.payEl || a === document.body || this.el.contains(a)) this.doneEl.focus({ preventScroll: true });
    }

    let moving = this.state === 'processing' || this.state === 'success' || this.washT >= 0;
    for (const s of [this.sx, this.sy, this.sw, this.sh, this.rr, this.press, this.shake, this.tint, this.spark, this.dim, this.slide, this.open, this.labelO, this.spinO, this.arcAmt, this.checkO, this.checkDraw, this.focus])
      moving = s.step(dt) || moving;
    if (this.spinO.x > 0.001 && !prefs.reducedMotion) this.angle += dt * 360 * 1.15 * this.spinRate;
    if (!this.receiptEl.hidden && this.state !== 'receipt' && this.sh.x < this.slot.h + 4) this.receiptEl.hidden = true;
    this.writeDom();
    if (stage.scene) {
      const g = 1 - clamp(this.tint.x, 0, 1);
      stage.scene.blobs = driftBlobs(
        stage,
        [
          { x: 0.5, y: (this.slot.y + this.slot.h / 2) / Math.max(1, this.h), r: 0.2, c: g, ax: 0.02, ay: 0.01 },
          { x: 0.18, y: 0.25, r: 0.28, c: 0 },
          { x: 0.85, y: 0.3, r: 0.26, c: 0.6 },
          { x: 0.3, y: 0.9, r: 0.2, c: 0.2 },
        ],
        t,
      );
    }
    return moving;
  }

  geom() {
    const p = clamp(this.press.x, -0.3, 1.2);
    const squish = this.state === 'processing' ? 0.3 : 1;
    const w = Math.max(8, this.sw.x) * (1 + 0.012 * p * squish);
    const h = Math.max(8, this.sh.x) * (1 - 0.03 * p * squish);
    const r = mix(h / 2, RECEIPT_R, clamp(this.rr.x, 0, 1));
    return { x: this.sx.x + this.shake.x, y: this.sy.x, w, h, r };
  }

  writeDom(): void {
    const g0 = this.geom();
    const g = { ...g0, x: g0.x - this.ui.x, y: g0.y - this.ui.y };
    const pay = this.payEl.style;
    pay.left = `${(g.x - g.w / 2).toFixed(2)}px`;
    pay.top = `${(g.y - g.h / 2).toFixed(2)}px`;
    pay.width = `${g.w.toFixed(2)}px`;
    pay.height = `${g.h.toFixed(2)}px`;
    pay.borderRadius = `${g.r.toFixed(2)}px`;
    pay.visibility = this.state === 'receipt' && this.unfolding ? 'hidden' : 'visible';
    const tb = clamp(this.tint.x, 0, 1);
    this.payEl.classList.toggle('blue', tb > 0.5);
    this.labelEl.style.opacity = clamp(this.labelO.x, 0, 1).toFixed(3);
    // Spinner and check sit on the circle's centre.
    const so = clamp(this.spinO.x, 0, 1);
    const ss = this.spinEl.style;
    ss.opacity = so.toFixed(3);
    ss.visibility = so > 0.005 ? 'visible' : 'hidden';
    ss.transform = `translate3d(${(g.x - 40).toFixed(2)}px, ${(g.y - 40).toFixed(2)}px, 0) rotate(${(this.angle % 360).toFixed(2)}deg)`;
    const L = 2 * Math.PI * 36;
    const f = clamp(this.arcAmt.x, 0, 1);
    this.arcEl.style.strokeDasharray = `${(f * L).toFixed(2)} ${L.toFixed(2)}`;
    const th = f * 2 * Math.PI;
    this.headEl.setAttribute('cx', (40 + 36 * Math.cos(th)).toFixed(2));
    this.headEl.setAttribute('cy', (40 + 36 * Math.sin(th)).toFixed(2));
    this.headEl.style.opacity = f > 0.98 ? '0' : '1';
    const co = clamp(this.checkO.x, 0, 1);
    const cs = this.checkEl.style;
    cs.opacity = co.toFixed(3);
    cs.visibility = co > 0.005 ? 'visible' : 'hidden';
    cs.transform = `translate3d(${(g.x - 15).toFixed(2)}px, ${(g.y - 15).toFixed(2)}px, 0)`;
    const CL = 15.6;
    this.checkPath.style.strokeDasharray = `${CL}`;
    this.checkPath.style.strokeDashoffset = `${(CL * (1 - clamp(this.checkDraw.x, 0, 1))).toFixed(3)}`;
    // Receipt content opens with the glass: clipped to the unfolded height.
    const R = this.receipt;
    const top = clamp((g0.y - g0.h / 2 - R.y) / R.h, 0, 1);
    const bot = clamp((R.y + R.h - (g0.y + g0.h / 2)) / R.h, 0, 1);
    this.receiptEl.style.clipPath = `inset(${(top * 100).toFixed(2)}% 0 ${(bot * 100).toFixed(2)}% 0 round ${g.r.toFixed(1)}px)`;
    // Content appears once the card is mostly open, and goes first when it folds.
    const opened = this.state === 'receipt' && this.unfolding ? clamp((g.h - CIRCLE) / Math.max(1, R.h - CIRCLE), 0, 1) : 0;
    this.receiptEl.style.setProperty('--content', clamp((opened - 0.55) / 0.45, 0, 1).toFixed(3));
    // Summary card (fallback levels): dim and rows sliding away.
    this.cardEl.style.opacity = clamp(this.dim.x, 0, 1).toFixed(3);
    this.rowsEl.style.transform = `translate3d(0, ${(28 * this.slide.x).toFixed(2)}px, 0)`;
    this.rowsEl.style.opacity = clamp(1 - this.slide.x, 0, 1).toFixed(3);
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    const g = this.geom();
    const p = clamp(this.press.x, 0, 1.2) * (this.state === 'processing' ? 0.3 : 1);
    const tb = clamp(this.tint.x, 0, 1);
    const G = PALETTE.green;
    const B = PALETTE.blue;
    Object.assign(this.shape, {
      x: g.x,
      y: g.y,
      w: g.w,
      h: g.h,
      r: g.r,
      tint: [mix(G[0], B[0], tb), mix(G[1], B[1], tb), mix(G[2], B[2], tb)] as Shape['tint'],
      glow: 0.55 * p,
      // Press tightens the rim highlight: thinner bevel, brighter edge.
      rim: 12 - 3 * p + 4 * clamp(this.rr.x, 0, 1),
      hl: 1.0 + 0.45 * p,
      disp: 0.5 + 0.9 * clamp(this.spark.x, 0, 1),
      depth: 12 + 4 * clamp(this.rr.x, 0, 1),
      lift: 0.2 + 0.3 * clamp(this.rr.x, 0, 1),
      focus: this.focus.x,
    });
    sc.shapes = [this.shape];
    const P = sc.params;
    const C = this.card;
    P[0] = C.x;
    P[1] = C.y;
    P[2] = C.w;
    P[3] = C.h;
    P[4] = 22;
    P[5] = clamp(this.dim.x, 0, 1);
    P[6] = 28 * this.slide.x;
    P[7] = clamp(1 - this.slide.x, 0, 1);
    const Rw = this.rows;
    P[8] = Rw.x;
    P[9] = Rw.y;
    P[10] = Rw.w;
    P[11] = Rw.h;
    if (this.washT >= 0) {
      const k = (clock.now() - this.washT) / WASH_MS;
      if (k >= 1) this.washT = -1;
      const e = 1 - Math.pow(1 - clamp(k, 0, 1), 3);
      P[12] = this.sx.x;
      P[13] = this.sy.x;
      P[14] = 30 + 520 * e;
      P[15] = (1 - clamp(k, 0, 1)) * (1 - clamp(k, 0, 1));
    } else P[15] = 0;
  }
}

export function mountCheckout(stageEl: HTMLElement): { stage: Stage; part: CheckoutPart } {
  const part = new CheckoutPart(stageEl);
  const stage = new Stage(stageEl, part);
  const pay = part.payEl;
  let shift = false;
  pay.addEventListener('pointerdown', (e) => {
    shift = e.shiftKey;
    // Disabled while processing: a press only gives a tiny squish.
    part.press.to(1, FEEL.quick);
    if (part.state === 'processing') part.press.kick(2);
    stage.scene?.invalidate();
  });
  const rel = () => {
    part.press.to(0, FEEL.bouncy);
  };
  pay.addEventListener('pointerup', rel);
  pay.addEventListener('pointercancel', rel);
  pay.addEventListener('pointerleave', rel);
  pay.addEventListener('click', (e) => {
    if (part.state === 'success') {
      // Interrupt the celebration: straight to the receipt.
      part.enter('receipt');
      return;
    }
    if (pay.getAttribute('aria-disabled') === 'true') return;
    const fail = e.shiftKey || shift || part.failEl.getAttribute('aria-checked') === 'true';
    shift = false;
    if ((e as MouseEvent).detail === 0 && !prefs.reducedMotion) part.press.kick(8);
    part.pay(fail);
    stage.scene?.invalidate();
  });
  part.doneEl.addEventListener('click', () => {
    part.done();
    stage.scene?.invalidate();
  });
  stageEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && part.state === 'receipt') {
      part.done();
      stage.scene?.invalidate();
    }
  });
  part.failEl.addEventListener('click', () => {
    const on = part.failEl.getAttribute('aria-checked') !== 'true';
    part.failEl.setAttribute('aria-checked', String(on));
  });
  pay.addEventListener('focus', () => part.focus.to(pay.matches(':focus-visible') ? 1 : 0, FEEL.quick));
  pay.addEventListener('blur', () => part.focus.to(0, FEEL.quick));
  return { stage, part };
}
