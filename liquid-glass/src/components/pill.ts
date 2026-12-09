// 6 · Yes / No pill. A raised-black capsule track with two labels and one glass thumb.
// Labels use the selector's clip-and-bend technique: the resting copy (55 %) lives in the
// backdrop, the bright copy is the thumb's inner layer, clipped to the thumb's exact shape and
// refracted by it, so a half-covered label is half bright. The thumb's tint is a continuous
// mix of green (Yes end) and blue (No end) by position; the track picks up 12 % of that colour.

import { Stage, driftBlobs, type Part } from '../glass/stage';
import { makeShape, PALETTE, type Shape } from '../glass/scene';
import { makeLayer, drawTextEl, layoutRectIn, type Rect } from '../glass/texture';
import { Spring, FEEL, clamp, mix, rubberClamp, project, VelocityTracker } from '../core/spring';
import { clock } from '../core/clock';
import { prefs } from '../core/prefs';

export const SCENE_PILL = `
// uS[0]: track centre x, y, half w, half h.  uS[1]: thumb centre x, y, half w, half h.
// uS[2]: thumb radius, position 0 (Yes) .. 1 (No).
float thumbSD(vec2 p) {
  return sdgRoundBox(p - uS[1].xy, uS[1].zw, uS[2].x).x;
}
vec3 chosen() { return mix(GREEN, BLUE, clamp(uS[2].y, 0.0, 1.0)); }
vec3 sceneBackdrop(vec2 p) {
  vec3 c = world(p);
  float d = sdgRoundBox(p - uS[0].xy, uS[0].zw, uS[0].w).x;
  float inT = fillAA(d);
  vec3 track = mix(RAISED, chosen(), 0.12) + WHITE * 0.07 * (1.0 - smoothstep(0.0, 1.2, abs(d + 0.6)));
  c = mix(c, track, inT);
  // Resting labels: near-white at 55 %, except under the thumb, where the covered copy on top
  // replaces them (seen through the glass they would ghost beside it).
  vec2 ps = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  float a = tex1(p).a * 0.85 * (1.0 - clamp(0.5 - thumbSD(ps) * uDpr, 0.0, 1.0));
  return mix(c, WHITE, a);
}
vec4 sceneInner(vec2 p, float level, float tag) { return vec4(0.0); }
// Covered labels sit on top of the thumb, full near-white, clipped to its exact shape, so they
// brighten exactly where the glass covers them and the rim's shading cannot dim them. A ripple
// across the rim, zero at both of its sides, bends them. uS[2].z: rim width, uS[2].w: ripple px.
vec4 sceneOverlay(vec2 p, float level, float dNext) {
  if (level < 0.5 || level > 1.5) return vec4(0.0);
  float din = -thumbSD(p);
  float clip = clamp(0.5 + din * uDpr, 0.0, 1.0);
  if (clip <= 0.0) return vec4(0.0);
  vec2 e = vec2(0.75, 0.0);
  vec2 n = vec2(thumbSD(p + e.xy) - thumbSD(p - e.xy), thumbSD(p + e.yx) - thumbSD(p - e.yx));
  n = length(n) > 1e-4 ? normalize(n) : vec2(0.0);
  float rimW = max(uS[2].z, 1.0);
  vec2 q = p - n * uS[2].w * sin(3.14159 * clamp(din / rimW, 0.0, 1.0));
  float a = tex1(q).a * clip;
  return vec4(WHITE * a, a);
}
`;

class PillPart implements Part {
  glsl = SCENE_PILL;
  maxShapes = 1;
  el: HTMLElement;
  pillEl: HTMLElement;
  opts: HTMLButtonElement[];
  thumbEl: HTMLElement;
  rollEl: HTMLElement;
  track: Rect = { x: 0, y: 0, w: 0, h: 0 };
  ends: [number, number] = [0, 0];
  thumbW = 0;
  thumbH = 0;
  pos = new Spring(0, FEEL.snappy, 0.02);
  lift = new Spring(0, FEEL.snappy);
  wob = new Spring(0, FEEL.bouncy);
  speed = new Spring(0, FEEL.quick);
  focus = new Spring(0, FEEL.quick);
  roll = new Spring(0, FEEL.snappy);
  value = 1; // 1 yes, 0 no
  dragging = false;
  grab = 0;
  pointerX = 0;
  vt = new VelocityTracker();
  shape: Shape = makeShape('regular', { rim: 11, depth: 12, mag: 1.04, disp: 0.55, frost: 1.0, fill: 0.04, shadow: 0.3, hl: 1.0, tintAmt: 0.2 });
  w = 0;
  h = 0;
  lines: HTMLElement[] = [];

  constructor(el: HTMLElement) {
    this.el = el;
    this.pillEl = el.querySelector<HTMLElement>('.pill')!;
    this.opts = [...el.querySelectorAll<HTMLButtonElement>('.pill-opt')];
    this.thumbEl = el.querySelector<HTMLElement>('.pill-thumb')!;
    this.rollEl = el.querySelector<HTMLElement>('.pr-roll')!;
    // Result roller: the current line and the incoming one.
    const cur = this.rollEl.querySelector<HTMLElement>('.pr-line')!;
    const nxt = document.createElement('span');
    nxt.className = 'pr-line';
    nxt.setAttribute('aria-hidden', 'true');
    this.rollEl.appendChild(nxt);
    this.lines = [cur, nxt];
  }

  /** 0 at the Yes end, 1 at the No end. */
  t(): number {
    return clamp((this.pos.x - this.ends[0]) / Math.max(1, this.ends[1] - this.ends[0]), 0, 1);
  }

  layout(stage: Stage): void {
    this.w = stage.width;
    this.h = stage.height;
    const root = this.el;
    const r = layoutRectIn(this.pillEl, root);
    this.track = r;
    const pad = 5;
    this.thumbW = r.w / 2 - pad;
    this.thumbH = r.h - pad * 2;
    this.ends = [r.x + pad + this.thumbW / 2, r.x + r.w - pad - this.thumbW / 2];
    this.pos.set(this.value === 1 ? this.ends[0] : this.ends[1]);
    const sc = stage.scene;
    if (!sc) return;
    const m = makeLayer(this.w, this.h, sc.dpr);
    for (const o of this.opts) {
      const lab = o.querySelector<HTMLElement>('.pill-lab')!;
      drawTextEl(m.ctx, lab, root, '#ffffff', layoutRectIn(lab, root));
    }
    sc.setTexture(1, m.canvas);
    const wl = makeLayer(this.w, this.h, sc.dpr);
    const size = Math.min(this.h * 0.55, 280);
    wl.ctx.font = `700 ${size}px "Inter Variable", Inter, sans-serif`;
    if ('letterSpacing' in wl.ctx) (wl.ctx as unknown as { letterSpacing: string }).letterSpacing = `${-0.05 * size}px`;
    wl.ctx.textBaseline = 'middle';
    wl.ctx.textAlign = 'center';
    wl.ctx.fillStyle = 'rgba(48, 209, 88, 0.08)';
    wl.ctx.fillText('Yes', this.w * 0.27, r.y + r.h / 2);
    wl.ctx.fillStyle = 'rgba(10, 132, 255, 0.1)';
    wl.ctx.fillText('No', this.w * 0.76, r.y + r.h / 2);
    sc.setTexture(0, wl.canvas);
    sc.world = { blob: 0.08, grid: 32, gridAlpha: 0.07, text: 1 };
  }

  choose(v: number, opts: { focus?: boolean; silent?: boolean } = {}): void {
    const changed = v !== this.value;
    this.value = v;
    this.pos.to(v === 1 ? this.ends[0] : this.ends[1], FEEL.snappy);
    this.opts.forEach((o, i) => {
      const on = (i === 0) === (v === 1);
      o.setAttribute('aria-checked', String(on));
      o.tabIndex = on ? 0 : -1;
    });
    if (opts.focus) this.opts[v === 1 ? 0 : 1].focus();
    if (changed) this.setResult(v === 1 ? 'Answer: yes' : 'Answer: no', !!opts.silent);
  }

  setResult(text: string, silent: boolean): void {
    // The incoming line takes the text and rolls up into place; the old one rolls out above.
    const [cur, nxt] = this.lines;
    nxt.textContent = text;
    nxt.removeAttribute('aria-hidden');
    cur.setAttribute('aria-hidden', 'true');
    this.lines = [nxt, cur];
    this.roll.set(1);
    this.roll.to(0, FEEL.snappy);
    if (silent) this.roll.set(0);
  }

  update(dt: number, t: number, stage: Stage): boolean {
    let moving = false;
    const [a, b] = this.ends;
    if (this.dragging) {
      const raw = this.pointerX - this.grab;
      const x = rubberClamp(raw, a, b, this.thumbW * 0.6);
      this.pos.to(x).x = x;
      this.pos.v = this.vt.get().x;
      moving = true;
    } else moving = this.pos.step(dt) || moving;
    this.speed.to(prefs.reducedMotion ? 0 : clamp(Math.abs(this.pos.v) / 900, 0, 1), FEEL.quick);
    for (const s of [this.speed, this.lift, this.wob, this.focus, this.roll]) moving = s.step(dt) || moving;
    const g = this.geom();
    // DOM mirror: fallback levels and hit area.
    const ts = this.thumbEl.style;
    ts.width = `${g.w.toFixed(2)}px`;
    ts.height = `${g.h.toFixed(2)}px`;
    ts.transform = `translate3d(${(g.x - this.track.x - g.w / 2).toFixed(2)}px, ${(g.y - this.track.y - g.h / 2).toFixed(2)}px, 0)`;
    const k = this.t();
    ts.setProperty('--mix', k.toFixed(3));
    const r = this.roll.x;
    this.lines[0].style.transform = `translate3d(0, ${(r * 100).toFixed(2)}%, 0)`;
    this.lines[0].style.opacity = clamp(1 - r, 0, 1).toFixed(3);
    this.lines[1].style.transform = `translate3d(0, ${((r - 1) * 100).toFixed(2)}%, 0)`;
    this.lines[1].style.opacity = clamp(r, 0, 1).toFixed(3);
    if (stage.scene) {
      stage.scene.blobs = driftBlobs(
        stage,
        [
          { x: 0.3, y: 0.45, r: 0.26, c: 1 },
          { x: 0.72, y: 0.55, r: 0.26, c: 0 },
          { x: 0.5, y: 0.1, r: 0.2, c: 0.5 },
          { x: 0.5, y: 0.95, r: 0.2, c: 0.3 },
        ],
        t,
      );
    }
    return moving;
  }

  geom() {
    const L = this.lift.x;
    const k = this.speed.x;
    const w0 = this.wob.x;
    const s = 1 + 0.15 * L;
    const w = this.thumbW * s * (1 + 0.12 * k) * (1 + 0.06 * w0);
    const h = this.thumbH * s * (1 - 0.06 * k) * (1 - 0.08 * w0);
    return { x: this.pos.x, y: this.track.y + this.track.h / 2, w, h };
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    const g = this.geom();
    const L = clamp(this.lift.x, -0.2, 1.2);
    const k = this.t();
    const G = PALETTE.dgreen;
    const B = PALETTE.blue;
    Object.assign(this.shape, {
      x: g.x,
      y: g.y,
      w: g.w,
      h: g.h,
      r: g.h / 2,
      tint: [mix(G[0], B[0], k), mix(G[1], B[1], k), mix(G[2], B[2], k)] as Shape['tint'],
      // Pressed: closer to clear glass, and it bends harder.
      tintAmt: 0.2 - 0.08 * L,
      frost: Math.max(0, 1.0 - 0.9 * L),
      fill: 0.02 * (1 - L),
      depth: 12 + 10 * L,
      rim: 11 + 5 * L,
      mag: 1.04 + 0.08 * L,
      disp: 0.55 + 0.4 * L,
      lift: 0.15 + 0.85 * L,
      focus: this.focus.x,
    });
    sc.shapes = [this.shape];
    const T = this.track;
    const P = sc.params;
    P[0] = T.x + T.w / 2;
    P[1] = T.y + T.h / 2;
    P[2] = T.w / 2;
    P[3] = T.h / 2;
    P[4] = g.x;
    P[5] = g.y;
    P[6] = g.w / 2;
    P[7] = g.h / 2;
    P[8] = g.h / 2;
    P[9] = k;
    P[10] = this.shape.rim;
    P[11] = 1.6;
  }
}

export function mountPill(stageEl: HTMLElement): { stage: Stage; part: PillPart } {
  const part = new PillPart(stageEl);
  const stage = new Stage(stageEl, part);
  const pill = part.pillEl;
  const local = (e: PointerEvent) => e.clientX - stageEl.getBoundingClientRect().left;
  let pid: number | null = null;
  let downX = 0;
  let moved = false;
  pill.addEventListener('pointerdown', (e) => {
    if (pid !== null) return;
    pid = e.pointerId;
    pill.setPointerCapture(e.pointerId);
    e.preventDefault();
    const x = local(e);
    downX = x;
    moved = false;
    part.pointerX = x;
    part.vt.reset();
    part.vt.add(clock.eventNow(), x, 0);
    part.lift.to(1, FEEL.quick);
    if (Math.abs(x - part.pos.x) <= part.thumbW / 2) {
      part.dragging = true;
      part.grab = x - part.pos.x;
    }
    stage.scene?.invalidate();
  });
  pill.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const x = local(e);
    part.pointerX = x;
    part.vt.add(clock.eventNow(), x, 0);
    if (Math.abs(x - downX) > 5) moved = true;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    part.lift.to(0, FEEL.bouncy);
    if (!prefs.reducedMotion) part.wob.kick(1.6);
    const mid = (part.ends[0] + part.ends[1]) / 2;
    if (part.dragging) {
      // Position plus speed: where the throw would land decides, so a flick beats a slow half-drag.
      part.dragging = false;
      const landing = part.pos.x + project(part.vt.get().x, 0.99);
      part.choose(landing < mid ? 1 : 0);
    } else if (!moved && e.type === 'pointerup') {
      part.choose(local(e) < mid ? 1 : 0);
    }
  };
  pill.addEventListener('pointerup', end);
  pill.addEventListener('pointercancel', end);
  part.opts.forEach((o, i) => {
    o.addEventListener('keydown', (e) => {
      let v = -1;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') v = 1;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown') v = 0;
      else if (e.key === ' ' || e.key === 'Enter') v = i === 0 ? 1 : 0;
      if (v < 0) return;
      e.preventDefault();
      part.choose(v, { focus: true });
      if (!prefs.reducedMotion) part.wob.kick(1.2);
      stage.scene?.invalidate();
    });
    o.addEventListener('click', (e) => {
      if ((e as MouseEvent).detail === 0) part.choose(i === 0 ? 1 : 0, { focus: true });
    });
    o.addEventListener('focus', () => part.focus.to(o.matches(':focus-visible') ? 1 : 0, FEEL.quick));
    o.addEventListener('blur', () => part.focus.to(0, FEEL.quick));
  });
  return { stage, part };
}
