// 3 · Section selector. A regular-glass bar (level 1) with four sections and a blue-tinted lens
// (level 2). Every icon and label exists twice in the scene:
//   resting  = sceneOverlay level 1: near-white at 60 %, sits on the bar, hidden under the lens;
//   active   = sceneInner level 2: full blue, clipped to the lens's exact rounded shape, and seen
//              *through* the lens, so the lens bends it.
// As the lens covers part of an icon, exactly that part is blue. Within 12 px of the lens rim an
// icon picks up a 0-15 % blue glow and is pulled slightly toward the rim, so contact is gradual.

import { Stage, driftBlobs, type Part } from '../glass/stage';
import { makeShape, PALETTE, type Shape } from '../glass/scene';
import { makeLayer, drawTextEl, drawIcon, layoutRectIn } from '../glass/texture';
import { ICON, svg } from '../glass/icons';
import { Spring, FEEL, clamp, rubberClamp, project, VelocityTracker } from '../core/spring';
import { clock } from '../core/clock';
import { prefs, announce } from '../core/prefs';

export const SCENE_SELECTOR = `
// uS[0]: lens centre x, y, half width, half height.  uS[1]: lens radius, world shift, -, rim pull px.
float lensSD(vec2 p) {
  vec2 q = abs(p - uS[0].xy) - uS[0].zw + uS[1].x;
  return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - uS[1].x;
}
vec2 lensN(vec2 p) {
  vec2 e = vec2(0.75, 0.0);
  vec2 g = vec2(lensSD(p + e.xy) - lensSD(p - e.xy), lensSD(p + e.yx) - lensSD(p - e.yx));
  float l = length(g);
  return l > 1e-4 ? g / l : vec2(0.0);
}
vec3 sceneBackdrop(vec2 p) {
  vec3 c = world(p);
  // Oversized section names drift with the lens (parallax), so the bar has type to bend.
  vec4 t = tex0(p + vec2(uS[1].y, 0.0));
  return overRGB(t, c);
}
// Active layer: icons and labels in full blue, clipped to the lens shape, bent by the lens.
// The labels are read from the screen position, not from the lens's refracted sample: a magnifier
// hides whatever sits under its rim, so a partly covered icon used to vanish instead of turning
// blue. They get their own bend instead: a ripple across the rim that is zero at the outer edge
// and at the rim's inner side (no ink crosses the clip line), plus a zoom about the lens centre
// that only exists while the lens is lifted by a press or drag.
// uS[2]: rim width px, label zoom, ripple px.
vec4 sceneInner(vec2 p, float level, float tag) {
  if (level < 1.5) return vec4(0.0);
  vec2 ps = vec2(gl_FragCoord.x, uRes.y * uDpr - gl_FragCoord.y) / uDpr;
  float din = -lensSD(ps);
  float clip = clamp(0.5 + din * uDpr, 0.0, 1.0);
  if (clip <= 0.0) return vec4(0.0);
  float rimW = max(uS[2].x, 1.0);
  float ripple = sin(3.14159 * clamp(din / rimW, 0.0, 1.0));
  vec2 q = ps - lensN(ps) * uS[2].z * ripple;
  q = mix(q, uS[0].xy + (q - uS[0].xy) / max(uS[2].y, 1.0), smoothstep(0.0, rimW, din));
  float a = tex1(q).a * clip;
  // Icons turn blue; the label under them turns full near-white. Blue text cannot reach 4.5:1
  // on glass this light (the bar's own fill puts the ground above it), white clears 10:1.
  // uS[4].x: top of the label row.
  vec3 c = q.y > uS[4].x ? WHITE : BLUE;
  return vec4(c * a, a);
}
// Resting layer on the bar: 60 % near-white. Near the lens it glows blue (0-15 %) and leans in.
vec4 sceneOverlay(vec2 p, float level, float dNext) {
  if (level < 0.5 || level > 1.5) return vec4(0.0);
  float near = 1.0 - smoothstep(0.0, 12.0, dNext);
  // Anticipation only: once the lens covers this tab's icon the glow hands over to the clip.
  // uS[1].z: left edge of the tab grid, uS[2].w: tab width, uS[3]: covered share per tab.
  float ti = floor((p.x - uS[1].z) / max(uS[2].w, 1.0));
  float ov = ti < 0.5 ? uS[3].x : ti < 1.5 ? uS[3].y : ti < 2.5 ? uS[3].z : uS[3].w;
  near *= 1.0 - smoothstep(0.0, 0.18, ov);
  vec2 q = p + lensN(p) * uS[1].w * near * near;
  float m = tex1(q).a;
  vec3 col = mix(WHITE, BLUE, 0.15 * near);
  float a = m * 0.85;
  return vec4(col * a, a);
}
`;

const NAMES = ['Home', 'Explore', 'Studio', 'Contact'];

class SelectorPart implements Part {
  glsl = SCENE_SELECTOR;
  maxShapes = 2;
  levels = 2 as const;
  el: HTMLElement;
  barEl: HTMLElement;
  lensEl: HTMLElement;
  tabs: HTMLButtonElement[];
  panels: HTMLElement[];
  bar = { x: 0, y: 0, w: 0, h: 0 };
  centers: number[] = [];
  secW = 0;
  lensW = 0;
  lensH = 0;
  pos = new Spring(0, FEEL.snappy, 0.05);
  lift = new Spring(0, FEEL.snappy);
  speed = new Spring(0, FEEL.quick);
  focus = new Spring(0, FEEL.quick);
  index = 0;
  dragging = false;
  grab = 0;
  pointerX = 0;
  vt = new VelocityTracker();
  barShape: Shape = makeShape('regular', { rim: 12, depth: 10, frost: 1.6, fill: 0.045, disp: 0.4, shadow: 0.3, hl: 0.9 });
  lensShape: Shape = makeShape('clear', {
    level: 2,
    // Deep blue at 20 %: the lens reads blue and is dark enough under its blue label for 4.5:1.
    tint: PALETTE.dblue,
    tintAmt: 0.2,
    mag: 1.05,
    rim: 9,
    depth: 12,
    disp: 0.6,
    frost: 0.3,
    shadow: 0.26,
    hl: 1.0,
  });
  w = 0;
  h = 0;
  placed = false;
  maskCanvas!: HTMLCanvasElement;
  ink: number[][] = [];
  labTop = 1e5;

  constructor(el: HTMLElement) {
    this.el = el;
    this.barEl = el.querySelector<HTMLElement>('.sel-bar')!;
    this.lensEl = el.querySelector<HTMLElement>('.sel-lens')!;
    this.tabs = [...el.querySelectorAll<HTMLButtonElement>('.sel-tab')];
    this.panels = [...el.querySelectorAll<HTMLElement>('.panel')];
    for (const t of this.tabs) {
      const ico = t.querySelector<HTMLElement>('.sel-ico')!;
      ico.innerHTML = svg(ico.dataset.icon as keyof typeof ICON, { size: 24 });
    }
  }

  layout(stage: Stage): void {
    this.w = stage.width;
    this.h = stage.height;
    const root = this.el;
    const b = layoutRectIn(this.barEl, root);
    this.bar = b;
    this.secW = b.w / this.tabs.length;
    this.centers = this.tabs.map((t) => {
      const r = layoutRectIn(t, root);
      return r.x + r.w / 2;
    });
    this.lensH = b.h - 8;
    this.lensW = Math.min(this.secW - 6, this.lensH * 1.9);
    if (!this.placed) {
      this.pos.set(this.centers[this.index]);
      this.placed = true;
    } else this.pos.set(this.centers[this.index]);
    const sc = stage.scene;
    if (!sc) return;
    // Mask layer: icons and labels in white; the shader colours resting and active copies.
    const mask = makeLayer(this.w, this.h, sc.dpr);
    this.labTop = 1e5;
    for (const t of this.tabs) {
      const ico = t.querySelector<HTMLElement>('.sel-ico')!;
      const lab = t.querySelector<HTMLElement>('.sel-lab')!;
      drawIcon(mask.ctx, ICON[ico.dataset.icon as keyof typeof ICON], layoutRectIn(ico, root), '#ffffff', { stroke: 1.9 });
      drawTextEl(mask.ctx, lab, root, '#ffffff', layoutRectIn(lab, root));
      this.labTop = Math.min(this.labTop, layoutRectIn(lab, root).y - 1);
    }
    this.maskCanvas = mask.canvas;
    // Horizontal ink extent of each icon, so the glow hands over at true contact, not at the
    // icon's box edge (the box has ~2 px of empty margin).
    this.ink = this.tabs.map((t) => {
      const r = layoutRectIn(t.querySelector<HTMLElement>('.sel-ico')!, root);
      const d = sc.dpr;
      const img = mask.ctx.getImageData(Math.round(r.x * d), Math.round(r.y * d), Math.max(1, Math.round(r.w * d)), Math.max(1, Math.round(r.h * d)));
      let lo = img.width;
      let hi = -1;
      for (let i = 0; i < img.width; i++) {
        for (let j = 0; j < img.height; j++) {
          if (img.data[(j * img.width + i) * 4 + 3] > 8) {
            lo = Math.min(lo, i);
            hi = Math.max(hi, i);
            break;
          }
        }
      }
      return hi < 0 ? [r.x, r.x + r.w] : [r.x + lo / d, r.x + (hi + 1) / d];
    });
    sc.setTexture(1, mask.canvas);
    // World: the section names, oversized and faint, laid out wider than the stage for parallax.
    const wl = makeLayer(this.w, this.h, sc.dpr);
    const size = Math.min(this.h * 0.5, 300);
    wl.ctx.font = `700 ${size}px "Inter Variable", Inter, sans-serif`;
    if ('letterSpacing' in wl.ctx) (wl.ctx as unknown as { letterSpacing: string }).letterSpacing = `${-0.045 * size}px`;
    wl.ctx.fillStyle = 'rgba(10, 132, 255, 0.065)';
    wl.ctx.textBaseline = 'middle';
    const by = b.y + b.h / 2;
    let x = 24;
    const line = NAMES.join('  ');
    wl.ctx.fillText(line, x, by + size * 0.02);
    x += wl.ctx.measureText(line).width;
    sc.setTexture(0, wl.canvas);
    sc.world = { blob: 0.06, grid: 32, gridAlpha: 0.08, text: 0 };
  }

  /** 0..3, fractional while the lens travels: content follows this, not a timer. */
  progress(): number {
    if (this.centers.length < 2) return 0;
    return (this.pos.x - this.centers[0]) / (this.centers[1] - this.centers[0]);
  }

  nearest(x: number): number {
    let best = 0;
    for (let i = 1; i < this.centers.length; i++) if (Math.abs(this.centers[i] - x) < Math.abs(this.centers[best] - x)) best = i;
    return best;
  }

  select(i: number, opts: { focus?: boolean; announce?: boolean } = {}): void {
    i = clamp(i, 0, this.tabs.length - 1);
    const changed = i !== this.index;
    this.index = i;
    this.pos.to(this.centers[i], FEEL.snappy);
    this.tabs.forEach((t, k) => {
      t.setAttribute('aria-selected', k === i ? 'true' : 'false');
      t.tabIndex = k === i ? 0 : -1;
    });
    if (opts.focus) this.tabs[i].focus();
    if (changed && opts.announce !== false) announce(`${NAMES[i]}, tab ${i + 1} of ${NAMES.length}`);
  }

  update(dt: number, t: number, stage: Stage): boolean {
    let moving = false;
    const minX = this.centers[0];
    const maxX = this.centers[this.centers.length - 1];
    if (this.dragging) {
      // The lens follows the finger exactly; past the ends it rubber-bands.
      const raw = this.pointerX - this.grab;
      const x = rubberClamp(raw, minX, maxX, this.secW * 1.4);
      const v = this.vt.get().x;
      this.pos.to(x).x = x;
      this.pos.v = v;
      moving = true;
    } else moving = this.pos.step(dt) || moving;
    // Stretch along travel: up to 12 % wider and 6 % shorter at speed, settling on arrival.
    this.speed.to(prefs.reducedMotion ? 0 : clamp(Math.abs(this.pos.v) / 900, 0, 1), FEEL.quick);
    moving = this.speed.step(dt) || moving;
    moving = this.lift.step(dt) || moving;
    moving = this.focus.step(dt) || moving;

    // DOM: the lens element mirrors the glass (frost/solid levels and hit testing).
    const k = this.speed.x;
    const lw = this.lensW * (1 + 0.12 * k) * (1 + 0.22 * this.lift.x);
    const lh = this.lensH * (1 - 0.06 * k) * (1 + 0.5 * this.lift.x);
    const lx = this.pos.x - this.bar.x - lw / 2;
    this.lensEl.style.width = `${lw.toFixed(2)}px`;
    this.lensEl.style.height = `${lh.toFixed(2)}px`;
    this.lensEl.style.transform = `translate3d(${lx.toFixed(2)}px, ${((this.bar.h - lh) / 2).toFixed(2)}px, 0)`;

    // Content follows the lens: parallax slide plus crossfade, scrubbed by position.
    const pr = this.progress();
    this.panels.forEach((p, i) => {
      const off = i - pr;
      const a = clamp(1 - Math.abs(off) * 1.4, 0, 1);
      p.style.opacity = a.toFixed(3);
      p.style.transform = `translate3d(${(off * 100).toFixed(2)}%, 0, 0)`;
      p.style.visibility = a > 0.001 ? 'visible' : 'hidden';
    });

    if (stage.scene) {
      stage.scene.blobs = driftBlobs(
        stage,
        [
          { x: 0.15, y: 0.3, r: 0.32, c: 0 },
          { x: 0.85, y: 0.7, r: 0.3, c: 1 },
          { x: 0.55, y: 0.1, r: 0.22, c: 0.3 },
          { x: 0.4, y: 0.95, r: 0.2, c: 0.1 },
        ],
        t,
      );
    }
    return moving;
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    const b = this.bar;
    Object.assign(this.barShape, { x: b.x + b.w / 2, y: b.y + b.h / 2, w: b.w, h: b.h, r: b.h / 2, focus: 0 });
    const k = this.speed.x;
    const L = this.lift.x;
    // Lifted, the lens swells out of the bar (64 -> 96 px tall over a 72 px bar) and turns into
    // clear, thick, magnifying glass: a droplet picked up off the surface.
    const lw = this.lensW * (1 + 0.12 * k) * (1 + 0.22 * L);
    const lh = this.lensH * (1 - 0.06 * k) * (1 + 0.5 * L);
    Object.assign(this.lensShape, {
      x: this.pos.x,
      y: b.y + b.h / 2,
      w: lw,
      h: lh,
      r: lh / 2,
      depth: 12 + 14 * L,
      rim: 9 + 7 * L,
      disp: 0.6 + 0.55 * L,
      mag: 1.05 + 0.17 * L,
      tintAmt: 0.2 * (1 - 0.75 * clamp(L, 0, 1)),
      frost: 0.3 * (1 - clamp(L, 0, 1)),
      lift: 0.2 + 0.8 * L,
      shadow: 0.26 + 0.1 * L,
      focus: this.focus.x,
    });
    sc.shapes = [this.barShape, this.lensShape];
    const p = sc.params;
    p[0] = this.pos.x;
    p[1] = b.y + b.h / 2;
    p[2] = lw / 2;
    p[3] = lh / 2;
    p[4] = lh / 2;
    p[5] = this.progress() * this.secW * 0.6;
    p[7] = 2.2;
    p[8] = this.lensShape.rim;
    p[9] = 1 + 0.22 * clamp(this.lift.x, 0, 1);
    p[10] = 1.6;
    p[6] = this.centers[0] - this.secW / 2;
    p[11] = this.secW;
    p[16] = this.labTop;
    // Horizontal share of each icon's ink under the lens (drives the glow hand-over).
    for (let i = 0; i < 4; i++) {
      const [a, b2] = this.ink[i] ?? [-1e4, -1e4 + 1];
      const cov = Math.min(this.pos.x + lw / 2, b2) - Math.max(this.pos.x - lw / 2, a);
      p[12 + i] = clamp(cov / Math.max(1, b2 - a), 0, 1);
    }
  }
}

export function mountSelector(stageEl: HTMLElement): { stage: Stage; part: SelectorPart } {
  const part = new SelectorPart(stageEl);
  const stage = new Stage(stageEl, part);
  const bar = part.barEl;
  const local = (e: PointerEvent) => e.clientX - stageEl.getBoundingClientRect().left;
  let pid: number | null = null;
  let downX = 0;
  let moved = false;
  bar.addEventListener('pointerdown', (e) => {
    if (pid !== null) return;
    pid = e.pointerId;
    bar.setPointerCapture(e.pointerId);
    const x = local(e);
    downX = x;
    moved = false;
    part.pointerX = x;
    part.vt.reset();
    part.vt.add(clock.eventNow(), x, 0);
    const lensHalf = (part.lensW * (1 + 0.12 * part.speed.x)) / 2;
    if (Math.abs(x - part.pos.x) <= lensHalf + 4) {
      // Grab the lens: it lifts, thickens and follows the finger.
      part.dragging = true;
      part.grab = x - part.pos.x;
      part.lift.to(1, FEEL.snappy);
    }
    e.preventDefault();
    stage.scene?.invalidate();
  });
  bar.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pid) return;
    const x = local(e);
    part.pointerX = x;
    part.vt.add(clock.eventNow(), x, 0);
    if (Math.abs(x - downX) > 6) moved = true;
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== pid) return;
    pid = null;
    if (part.dragging) {
      // Release: land where the throw would have gone, carrying the finger's speed.
      part.dragging = false;
      part.lift.to(0, FEEL.bouncy);
      const v = part.vt.get().x;
      const landing = part.pos.x + project(v, 0.99);
      part.select(part.nearest(landing));
    } else if (!moved && e.type === 'pointerup') {
      part.select(part.nearest(local(e)));
    }
  };
  bar.addEventListener('pointerup', end);
  bar.addEventListener('pointercancel', end);

  // Keyboard: roving tabindex tablist; arrows move, Home / End jump.
  part.tabs.forEach((t, i) => {
    t.addEventListener('click', (e) => {
      if ((e as MouseEvent).detail === 0) part.select(i, { focus: true });
    });
    t.addEventListener('keydown', (e) => {
      let to = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (part.index + 1) % part.tabs.length;
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (part.index - 1 + part.tabs.length) % part.tabs.length;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = part.tabs.length - 1;
      if (to < 0) return;
      e.preventDefault();
      part.select(to, { focus: true });
    });
    t.addEventListener('focus', () => part.focus.to(t.matches(':focus-visible') ? 1 : 0, FEEL.quick));
    t.addEventListener('blur', () => part.focus.to(0, FEEL.quick));
  });
  return { stage, part };
}
