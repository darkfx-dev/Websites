// 4 · Volume. A raised-black capsule track with a blue fill, drawn in the backdrop so the glass
// thumb (a clear capsule, 56 × 36) bends it: through the thumb's rounded ends the fill's edges
// curve, and the middle magnifies. A glass bubble above the thumb shows the value while dragging,
// digits rolling. Two pill keys step the level by 6.25 % and repeat, accelerating, when held.
// The speaker icon is drawn in the page: arcs draw on as the level crosses each third, a slash
// draws on at zero, and every crossing gives the icon a quick pulse.

import { Stage, driftBlobs, type Part } from '../glass/stage';
import { makeShape, type Shape } from '../glass/scene';
import { makeLayer, drawIcon, layoutRectIn } from '../glass/texture';
import { ICON, svg } from '../glass/icons';
import { Spring, FEEL, clamp, rubberClamp, type Feel } from '../core/spring';
import { clock } from '../core/clock';
import { prefs } from '../core/prefs';

const STEP = 0.0625;
/** Threshold pulse: up and back in roughly 120 ms. */
const PULSE: Feel = { response: 0.12, damping: 0.55 };
const KEY_TAG = 1;
const THUMB_W = 56;
const THUMB_H = 36;
const RAIL_H = 8;

export const SCENE_VOLUME = `
// uS[0]: track left, right, centre y, half thickness.  uS[1]: fill end x.
vec3 sceneBackdrop(vec2 p) {
  vec3 c = world(p);
  vec4 T = uS[0];
  float r = T.w;
  float halfLen = 0.5 * (T.y - T.x) - r;
  float d = sdCapsuleH(p, vec2(0.5 * (T.x + T.y), T.z), max(halfLen, 0.0), r);
  float inTrack = fillAA(d);
  // Raised black with a faint hairline so the capsule reads on pure black.
  vec3 track = RAISED + WHITE * 0.07 * (1.0 - smoothstep(0.0, 1.2, abs(d + 0.6)));
  float fill = clamp(0.5 - (p.x - uS[1].x) * uDpr, 0.0, 1.0) * inTrack;
  c = mix(c, track, inTrack);
  c = mix(c, BLUE, fill);
  return c;
}
vec4 sceneInner(vec2 p, float level, float tag) {
  if (tag < ${KEY_TAG - 0.5}) return vec4(0.0);
  float a = tex1(p).a;
  return vec4(WHITE * a, a);
}
vec4 sceneOverlay(vec2 p, float level, float dNext) { return vec4(0.0); }
`;

interface VKey {
  el: HTMLButtonElement;
  dir: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
  press: Spring;
  focus: Spring;
  shape: Shape;
}

class VolumePart implements Part {
  glsl = SCENE_VOLUME;
  maxShapes = 4;
  el: HTMLElement;
  trackEl: HTMLElement;
  railEl: HTMLElement;
  fillEl: HTMLElement;
  thumbEl: HTMLElement;
  bubbleEl: HTMLElement;
  rollEl: HTMLElement;
  spkEl: HTMLElement;
  arcEls: SVGPathElement[] = [];
  slashEl!: SVGPathElement;
  arcLen: number[] = [];
  slashLen = 0;
  keys: VKey[] = [];

  /** Logical level 0..1 (what aria reports). */
  value = 0.5;
  /** Visual thumb centre along the track, px (stage coordinates). */
  pos = new Spring(0, FEEL.snappy);
  lift = new Spring(0, FEEL.snappy);
  squeeze = new Spring(0, FEEL.snappy);
  bubble = new Spring(0, FEEL.snappy);
  focus = new Spring(0, FEEL.quick);
  pulse = new Spring(0, PULSE);
  arcs = [new Spring(1, FEEL.snappy), new Spring(1, FEEL.snappy), new Spring(0, FEEL.snappy)];
  slash = new Spring(0, FEEL.snappy);
  slots = [0, 1, 2].map(() => ({ y: new Spring(0, FEEL.snappy), o: new Spring(0, FEEL.quick), col: null as HTMLElement | null, el: null as HTMLElement | null }));
  rollShift = new Spring(0, FEEL.snappy);

  rail = { x: 0, y: 0, w: 0, h: RAIL_H };
  trackR = { x: 0, y: 0, w: 0, h: 0 };
  min = 0;
  max = 0;
  dragging = false;
  catching = false;
  grab = 0;
  pointerX = 0;
  over = 0;
  hold: { key: VKey; next: number; started: number } | null = null;
  thumbShape: Shape = makeShape('clear', { rim: 13, depth: 16, mag: 1.12, disp: 0.5, frost: 0.2, shadow: 0.3, hl: 1.0, fill: 0.015 });
  bubbleShape: Shape = makeShape('regular', { rim: 10, depth: 10, mag: 1.0, disp: 0.45, frost: 1.4, fill: 0.05, shadow: 0.3, hl: 0.9 });
  w = 0;
  h = 0;
  maskCanvas!: HTMLCanvasElement;

  constructor(el: HTMLElement) {
    this.el = el;
    this.trackEl = el.querySelector<HTMLElement>('.vtrack')!;
    this.railEl = el.querySelector<HTMLElement>('.vrail')!;
    this.fillEl = el.querySelector<HTMLElement>('.vfill')!;
    this.thumbEl = el.querySelector<HTMLElement>('.vthumb')!;
    this.bubbleEl = el.querySelector<HTMLElement>('.vbubble')!;
    this.rollEl = el.querySelector<HTMLElement>('.vroll')!;
    this.spkEl = el.querySelector<HTMLElement>('.spk')!;
    // Speaker: body + three arcs + slash, each arc drawn on by its dash offset.
    const paths = [...ICON.speaker, ...ICON.arc1, ...ICON.arc2, ...ICON.arc3, ...ICON.slash];
    this.spkEl.innerHTML = `<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${paths.map((d) => `<path d="${d}"/>`).join('')}</svg>`;
    const ps = [...this.spkEl.querySelectorAll<SVGPathElement>('path')];
    this.arcEls = ps.slice(1, 4);
    this.slashEl = ps[4];
    // Rolling readout: three digit columns.
    this.rollEl.innerHTML = this.slots.map(() => `<span class="vslot"><span class="vcol">${[...'0123456789'].map((d) => `<span>${d}</span>`).join('')}</span></span>`).join('');
    const slotEls = [...this.rollEl.querySelectorAll<HTMLElement>('.vslot')];
    this.slots.forEach((s, i) => {
      s.el = slotEls[i];
      s.col = slotEls[i].querySelector<HTMLElement>('.vcol');
    });
    for (const b of el.querySelectorAll<HTMLButtonElement>('.vkey')) {
      const ico = b.querySelector<HTMLElement>('.vk-ico')!;
      ico.innerHTML = svg(ico.dataset.icon as keyof typeof ICON, { size: 22 });
      this.keys.push({
        el: b,
        dir: Number(b.dataset.dir),
        cx: 0,
        cy: 0,
        w: 0,
        h: 0,
        press: new Spring(0, FEEL.quick),
        focus: new Spring(0, FEEL.quick),
        shape: makeShape('regular', { rim: 11, depth: 10, frost: 1.4, fill: 0.05, disp: 0.45, shadow: 0.3, hl: 0.9, tag: KEY_TAG }),
      });
    }
    this.setValue(0.5, { snap: true });
  }

  layout(stage: Stage): void {
    this.w = stage.width;
    this.h = stage.height;
    const root = this.el;
    const r = layoutRectIn(this.railEl, root);
    this.rail = r;
    this.trackR = layoutRectIn(this.trackEl, root);
    // The thumb centre runs from 14 px inside each end: it overhangs the track a little, as a
    // capsule resting on a capsule does.
    this.min = r.x + 14;
    this.max = r.x + r.w - 14;
    this.pos.set(this.xOf(this.value));
    this.arcLen = this.arcEls.map((p) => p.getTotalLength());
    this.slashLen = this.slashEl.getTotalLength();
    for (const k of this.keys) {
      const kr = layoutRectIn(k.el, root);
      k.cx = kr.x + kr.w / 2;
      k.cy = kr.y + kr.h / 2;
      k.w = kr.w;
      k.h = kr.h;
    }
    const sc = stage.scene;
    if (!sc) return;
    const mask = makeLayer(this.w, this.h, sc.dpr);
    for (const k of this.keys) {
      const ico = k.el.querySelector<HTMLElement>('.vk-ico')!;
      drawIcon(mask.ctx, ICON[ico.dataset.icon as keyof typeof ICON], layoutRectIn(ico, root), '#ffffff', { stroke: 2 });
    }
    this.maskCanvas = mask.canvas;
    sc.setTexture(1, mask.canvas);
    // World: an oversized, faint word across the stage for the glass to bend.
    const wl = makeLayer(this.w, this.h, sc.dpr);
    const size = Math.min(this.h * 0.62, 320);
    wl.ctx.font = `700 ${size}px "Inter Variable", Inter, sans-serif`;
    if ('letterSpacing' in wl.ctx) (wl.ctx as unknown as { letterSpacing: string }).letterSpacing = `${-0.05 * size}px`;
    wl.ctx.fillStyle = 'rgba(10, 132, 255, 0.1)';
    wl.ctx.textBaseline = 'middle';
    wl.ctx.textAlign = 'center';
    wl.ctx.fillText('Louder', this.w / 2, this.h * 0.5);
    sc.setTexture(0, wl.canvas);
    sc.world = { blob: 0.08, grid: 32, gridAlpha: 0.07, text: 1 };
  }

  xOf(v: number): number {
    return this.min + (this.max - this.min) * v;
  }
  vOf(x: number): number {
    return clamp((x - this.min) / Math.max(1, this.max - this.min), 0, 1);
  }

  setValue(v: number, opts: { snap?: boolean; glide?: boolean } = {}): void {
    v = clamp(Math.round(v * 1600) / 1600, 0, 1);
    const prev = this.value;
    this.value = v;
    if (opts.snap) this.pos.set(this.xOf(v));
    else if (opts.glide !== false) this.pos.to(this.xOf(v), FEEL.snappy);
    const pct = Math.round(v * 100);
    this.trackEl.setAttribute('aria-valuenow', String(pct));
    this.trackEl.setAttribute('aria-valuetext', pct === 0 ? 'Muted' : `${pct} percent`);
    // Icon: arcs at > 0, > 1/3, > 2/3; slash only at zero. Each crossing pulses the icon.
    const band = (x: number) => (x <= 0 ? 0 : x <= 1 / 3 ? 1 : x <= 2 / 3 ? 2 : 3);
    const nb = band(v);
    this.arcs.forEach((a, i) => a.to(nb > i ? 1 : 0, FEEL.snappy));
    this.slash.to(nb === 0 ? 1 : 0, FEEL.snappy);
    if (band(prev) !== nb && !opts.snap && !prefs.reducedMotion) this.pulse.kick(9);
    // Readout digits.
    const s = String(pct);
    const n = s.length;
    this.slots.forEach((sl, i) => {
      const di = i - (3 - n);
      const on = di >= 0;
      sl.o.to(on ? 1 : 0, FEEL.quick);
      if (on) sl.y.to(Number(s[di]), FEEL.snappy);
      if (opts.snap) {
        sl.o.set(on ? 1 : 0);
        if (on) sl.y.set(Number(s[di]));
      }
    });
    this.rollShift.to(-(3 - n) / 2, FEEL.snappy);
    if (opts.snap) this.rollShift.set(-(3 - n) / 2);
  }

  step(dir: number): void {
    this.setValue(this.value + dir * STEP);
  }

  update(dt: number, t: number, stage: Stage): boolean {
    let moving = false;
    if (this.dragging) {
      const raw = this.pointerX - this.grab;
      const x = rubberClamp(raw, this.min, this.max, 60);
      this.over = x < this.min ? x - this.min : x > this.max ? x - this.max : 0;
      if (this.catching) {
        // Started off the thumb: glide to the finger, then lock on.
        this.pos.to(x, FEEL.snappy);
        moving = this.pos.step(dt) || moving;
        if (Math.abs(this.pos.x - x) < 1.5) this.catching = false;
      } else {
        this.pos.to(x).x = x;
        this.pos.v = 0;
      }
      const v = this.vOf(x);
      if (Math.round(v * 100) !== Math.round(this.value * 100) || (v === 0) !== (this.value === 0)) this.setValue(v, { glide: false });
      this.squeeze.to(Math.min(6, Math.abs(this.over) * 0.32), FEEL.snappy);
      moving = true;
    } else {
      this.over = 0;
      this.squeeze.to(0, FEEL.bouncy);
      moving = this.pos.step(dt) || moving;
    }
    // Hold-to-repeat on the keys: first repeat at 380 ms, then accelerating from 200 ms to 55 ms
    // over about a second.
    if (this.hold) {
      const now = clock.now();
      if (now >= this.hold.next) {
        this.step(this.hold.key.dir);
        const held = now - this.hold.started - 380;
        const gap = 200 - 145 * clamp(held / 1000, 0, 1);
        this.hold.next = now + gap;
      }
      moving = true;
    }
    for (const s of [this.lift, this.squeeze, this.bubble, this.focus, this.pulse, this.slash, this.rollShift, ...this.arcs]) moving = s.step(dt) || moving;
    for (const sl of this.slots) {
      moving = sl.y.step(dt) || moving;
      moving = sl.o.step(dt) || moving;
    }
    for (const k of this.keys) {
      moving = k.press.step(dt) || moving;
      moving = k.focus.step(dt) || moving;
    }
    this.writeDom();
    if (stage.scene) {
      stage.scene.blobs = driftBlobs(
        stage,
        [
          { x: 0.2, y: 0.35, r: 0.3, c: 0 },
          { x: 0.8, y: 0.65, r: 0.28, c: 0.8 },
          { x: 0.55, y: 0.2, r: 0.2, c: 0.2 },
          { x: 0.35, y: 0.85, r: 0.18, c: 0.5 },
        ],
        t,
      );
    }
    return moving;
  }

  /** Geometry shared by the DOM (fallback levels, hit areas) and the glass. */
  geom() {
    const L = clamp(this.lift.x, -0.2, 1.3);
    const sq = this.squeeze.x;
    const r = this.rail;
    const thick = RAIL_H * (1 + 0.35 * L);
    // The control squeezes along its length at the limits: both ends move in.
    const x0 = r.x + sq * 0.5;
    const x1 = r.x + r.w - sq * 0.5;
    const s = 1 + 0.15 * L;
    const tw = THUMB_W * s * (1 - (0.6 * sq) / THUMB_W);
    const th = THUMB_H * s * (1 + (0.4 * sq) / THUMB_W);
    // The fill ends at the thumb centre, never past the track ends.
    const fx = clamp(this.pos.x, x0, x1);
    return { x0, x1, cy: r.y + r.h / 2, thick, tw, th, fx };
  }

  /** Bubble centre y: it rises from behind the thumb to sit 14 px above it. */
  bubbleY(): number {
    const g = this.geom();
    return g.cy - g.th / 2 - 17 - 14 * this.bubble.x + 10 * (1 - this.bubble.x);
  }

  writeDom(): void {
    const g = this.geom();
    const r = this.rail;
    this.railEl.style.transform = `translate3d(${(g.x0 - r.x).toFixed(2)}px,0,0) scale(${((g.x1 - g.x0) / r.w).toFixed(4)}, ${(g.thick / RAIL_H).toFixed(4)})`;
    this.fillEl.style.width = `${Math.max(0, g.fx - g.x0).toFixed(2)}px`;
    // Thumb and bubble are children of the track element: convert from stage coordinates.
    const T = this.trackR;
    const tl = this.pos.x - T.x - g.tw / 2;
    const tt = g.cy - T.y - g.th / 2;
    this.thumbEl.style.width = `${g.tw.toFixed(2)}px`;
    this.thumbEl.style.height = `${g.th.toFixed(2)}px`;
    this.thumbEl.style.transform = `translate3d(${tl.toFixed(2)}px, ${tt.toFixed(2)}px, 0)`;
    const b = this.bubble.x;
    const bs = 0.6 + 0.4 * b;
    this.bubbleEl.style.opacity = clamp(b, 0, 1).toFixed(3);
    this.bubbleEl.style.transform = `translate3d(${(this.pos.x - T.x - 28).toFixed(2)}px, ${(this.bubbleY() - T.y - 17).toFixed(2)}px, 0) scale(${bs.toFixed(4)})`;
    this.bubbleEl.style.visibility = b > 0.01 ? 'visible' : 'hidden';
    this.slots.forEach((sl) => {
      sl.col!.style.transform = `translate3d(0, ${(-sl.y.x).toFixed(4)}em, 0)`;
      sl.el!.style.opacity = clamp(sl.o.x, 0, 1).toFixed(3);
    });
    this.rollEl.style.transform = `translate3d(${(this.rollShift.x * 0.62).toFixed(4)}em, 0, 0)`;
    // Speaker.
    this.arcEls.forEach((p, i) => {
      const L = this.arcLen[i] || 10;
      const a = clamp(this.arcs[i].x, 0, 1);
      p.style.strokeDasharray = `${L} ${L}`;
      p.style.strokeDashoffset = `${(L * (1 - a)).toFixed(3)}`;
      p.style.opacity = a > 0.01 ? '1' : '0';
    });
    {
      const L = this.slashLen || 24;
      const a = clamp(this.slash.x, 0, 1);
      this.slashEl.style.strokeDasharray = `${L} ${L}`;
      this.slashEl.style.strokeDashoffset = `${(L * (1 - a)).toFixed(3)}`;
      this.slashEl.style.opacity = a > 0.01 ? '1' : '0';
    }
    this.spkEl.style.transform = `scale(${(1 + 0.14 * this.pulse.x).toFixed(4)})`;
    for (const k of this.keys) {
      const p = k.press.x;
      k.el.style.transform = `scale(${(1 + 0.05 * p).toFixed(4)}, ${(1 - 0.1 * p).toFixed(4)})`;
    }
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    const g = this.geom();
    const L = clamp(this.lift.x, -0.2, 1.3);
    Object.assign(this.thumbShape, {
      x: this.pos.x,
      y: g.cy,
      w: g.tw,
      h: g.th,
      r: g.th / 2,
      rim: 13 + 3 * L,
      depth: 16 + 6 * L,
      disp: 0.5 + 0.35 * L,
      lift: 0.15 + 0.85 * L,
      shadow: 0.3 + 0.1 * L,
      focus: this.focus.x,
    });
    const b = this.bubble.x;
    Object.assign(this.bubbleShape, {
      x: this.pos.x,
      y: this.bubbleY(),
      w: 56 * (0.6 + 0.4 * b),
      h: 34 * (0.6 + 0.4 * b),
      r: 17 * (0.6 + 0.4 * b),
      alpha: clamp(b, 0, 1),
      lift: 0.6,
    });
    const shapes: Shape[] = [];
    for (const k of this.keys) {
      const p = k.press.x;
      Object.assign(k.shape, {
        x: k.cx,
        y: k.cy,
        w: k.w * (1 + 0.05 * p),
        h: k.h * (1 - 0.1 * p),
        r: (k.h * (1 - 0.1 * p)) / 2,
        rim: 11 + 5 * p,
        depth: 10 + 10 * p,
        mag: 1 + 0.1 * p,
        disp: 0.45 + 0.35 * p,
        glow: 0.9 * clamp(p, 0, 1),
        lift: 0.15 + 0.5 * p,
        focus: k.focus.x,
      });
      shapes.push(k.shape);
    }
    shapes.push(this.thumbShape);
    if (b > 0.01) shapes.push(this.bubbleShape);
    sc.shapes = shapes;
    const P = sc.params;
    P[0] = g.x0;
    P[1] = g.x1;
    P[2] = g.cy;
    P[3] = g.thick / 2;
    P[4] = g.fx;
  }
}

export function mountVolume(stageEl: HTMLElement): { stage: Stage; part: VolumePart } {
  const part = new VolumePart(stageEl);
  const stage = new Stage(stageEl, part);
  const track = part.trackEl;
  const local = (e: PointerEvent) => e.clientX - stageEl.getBoundingClientRect().left;
  let pid: number | null = null;
  track.addEventListener('pointerdown', (e) => {
    if (pid !== null) return;
    pid = e.pointerId;
    track.setPointerCapture(e.pointerId);
    e.preventDefault();
    const x = local(e);
    part.pointerX = x;
    const onThumb = Math.abs(x - part.pos.x) <= THUMB_W / 2 + 4;
    part.dragging = true;
    part.catching = !onThumb;
    part.grab = onThumb ? x - part.pos.x : 0;
    part.lift.to(1, FEEL.snappy);
    part.bubble.to(1, FEEL.snappy);
    if (!onThumb) part.setValue(part.vOf(x));
    stage.scene?.invalidate();
  });
  track.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    part.pointerX = local(e);
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    part.dragging = false;
    part.catching = false;
    part.lift.to(0, FEEL.bouncy);
    part.bubble.to(0, FEEL.snappy);
    // Settle on the logical value (out of a rubber-band, back to the end).
    part.setValue(part.value);
  };
  track.addEventListener('pointerup', end);
  track.addEventListener('pointercancel', end);
  track.addEventListener('keydown', (e) => {
    const v = part.value;
    const to: Record<string, number> = {
      ArrowRight: v + STEP,
      ArrowUp: v + STEP,
      ArrowLeft: v - STEP,
      ArrowDown: v - STEP,
      PageUp: v + 0.1,
      PageDown: v - 0.1,
      Home: 0,
      End: 1,
    };
    if (!(e.key in to)) return;
    e.preventDefault();
    part.setValue(to[e.key]);
    stage.scene?.invalidate();
  });
  track.addEventListener('focus', () => part.focus.to(track.matches(':focus-visible') ? 1 : 0, FEEL.quick));
  track.addEventListener('blur', () => part.focus.to(0, FEEL.quick));

  for (const k of part.keys) {
    let kp: number | null = null;
    k.el.addEventListener('pointerdown', (e) => {
      if (kp !== null) return;
      kp = e.pointerId;
      k.el.setPointerCapture(e.pointerId);
      e.preventDefault();
      k.press.to(1, FEEL.quick).kick(5);
      part.step(k.dir);
      part.hold = { key: k, started: clock.now(), next: clock.now() + 380 };
      stage.scene?.invalidate();
    });
    const up = (e: PointerEvent) => {
      if (e.pointerId !== kp) return;
      kp = null;
      k.press.to(0, FEEL.bouncy);
      if (part.hold?.key === k) part.hold = null;
    };
    k.el.addEventListener('pointerup', up);
    k.el.addEventListener('pointercancel', up);
    // Keyboard (Enter / Space) arrives as a click with detail 0.
    k.el.addEventListener('click', (e) => {
      if ((e as MouseEvent).detail !== 0) return;
      part.step(k.dir);
      if (!prefs.reducedMotion) k.press.kick(9);
      stage.scene?.invalidate();
    });
    k.el.addEventListener('focus', () => k.focus.to(k.el.matches(':focus-visible') ? 1 : 0, FEEL.quick));
    k.el.addEventListener('blur', () => k.focus.to(0, FEEL.quick));
  }
  return { stage, part };
}
