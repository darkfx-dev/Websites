// Stage: binds one component to one canvas + GlassScene, the shared clock, visibility,
// resizing and the quality ladder. Components implement the Part interface.

import { GlassScene, type Blob } from './scene';
import { quality, onQuality, monitorFrame } from './quality';
import { onStep, onRender, clock, markBusy } from '../core/clock';
import { prefs, onPrefs } from '../core/prefs';
import { whenFonts } from './texture';

export interface Part {
  /** GLSL providing sceneBackdrop / sceneInner / sceneOverlay. */
  glsl: string;
  maxShapes: number;
  levels?: 1 | 2;
  /** Layout changed: recompute rest geometry from the DOM, rebuild textures. */
  layout(stage: Stage): void;
  /** Advance springs. Return true while anything is still moving. Write DOM transforms here. */
  update(dt: number, t: number, stage: Stage): boolean;
  /** Copy motion state into the scene's shapes (GL levels only). */
  draw(stage: Stage): void;
}

export const stages: Stage[] = [];

let frameParity = 0;
onRender(() => {
  frameParity ^= 1;
  monitorFrame();
});

export class Stage {
  readonly el: HTMLElement;
  readonly canvas: HTMLCanvasElement;
  readonly part: Part;
  readonly id: string;
  scene: GlassScene | null = null;
  width = 0;
  height = 0;
  visible = false;
  active = true;
  ambient = true;
  private needLayout = true;
  private fontsOk = false;

  constructor(el: HTMLElement, part: Part) {
    this.el = el;
    this.part = part;
    this.id = el.dataset.stage || el.id || `stage${stages.length}`;
    let canvas = el.querySelector<HTMLCanvasElement>(':scope > canvas.gl');
    if (!canvas) {
      canvas = document.createElement('canvas');
      canvas.className = 'gl';
      canvas.setAttribute('aria-hidden', 'true');
      el.prepend(canvas);
    }
    this.canvas = canvas;
    stages.push(this);
    this.setupGL();
    new ResizeObserver(() => {
      this.needLayout = true;
    }).observe(el);
    new IntersectionObserver(
      (entries) => {
        for (const e of entries) this.visible = e.isIntersecting;
        if (this.visible) this.scene?.invalidate();
      },
      { rootMargin: '120px 0px' },
    ).observe(el);
    whenFonts().then(() => {
      this.fontsOk = true;
      this.needLayout = true;
    });
    onQuality(() => this.setupGL());
    onPrefs(() => {
      this.needLayout = true;
      this.scene?.invalidate();
    });
    onStep((dt, t) => this.step(dt, t));
    onRender(() => this.render());
  }

  get gl(): boolean {
    return !!this.scene && quality.level <= 2;
  }

  private setupGL(): void {
    if (quality.level <= 2 && !this.scene) {
      try {
        this.scene = new GlassScene(this.canvas, this.part.glsl, {
          maxShapes: this.part.maxShapes,
          levels: this.part.levels ?? 1,
          dprCap: quality.dprCap,
        });
      } catch (e) {
        console.warn('Stage fell back to CSS glass:', e);
        this.scene = null;
      }
    }
    if (this.scene) {
      this.scene.dispersion = quality.dispersion;
      this.scene.dprCap = quality.dprCap;
    }
    if (quality.level > 2) this.el.removeAttribute('data-ready');
    this.needLayout = true;
  }

  private doLayout(): void {
    this.needLayout = false;
    const r = this.el.getBoundingClientRect();
    this.width = r.width;
    this.height = r.height;
    if (this.scene) this.scene.resize(r.width, r.height);
    this.part.layout(this);
    this.scene?.invalidate();
  }

  private step(dt: number, t: number): void {
    if (!this.visible && !this.needLayout) return;
    if (this.needLayout && this.fontsOk) this.doLayout();
    const moving = this.part.update(dt, t, this);
    if (moving) {
      markBusy();
      this.scene?.invalidate();
    } else if (this.ambient && !prefs.reducedMotion && frameParity === 0) {
      // Ambient drift is slow: half-rate redraws are invisible and halve idle GPU cost.
      this.scene?.invalidate();
    }
  }

  private render(): void {
    const s = this.scene;
    if (!s || !this.visible || quality.level > 2 || !this.fontsOk) return;
    if (this.needLayout) this.doLayout();
    if (!s.dirty) return;
    this.part.draw(this);
    if (s.render(clock.now()) && !this.el.hasAttribute('data-ready')) this.el.setAttribute('data-ready', '');
  }

  /** Force layout + draw + render now (test harness). */
  flush(): void {
    if (this.needLayout || !this.width) this.doLayout();
    if (this.scene) {
      this.part.draw(this);
      this.scene.render(clock.now());
      this.el.setAttribute('data-ready', '');
    }
  }
}

/** Ambient world: slow-drifting blobs on looping paths, parameterised by the shared clock. */
export function driftBlobs(stage: Stage, seeds: { x: number; y: number; r: number; c: number; ax?: number; ay?: number; p?: number }[], t: number): Blob[] {
  const w = stage.width;
  const h = stage.height;
  const k = prefs.reducedMotion ? 0 : t / 1000;
  return seeds.map((s, i) => {
    const ph = s.p ?? i * 1.7;
    const ax = s.ax ?? 0.08;
    const ay = s.ay ?? 0.08;
    return {
      x: (s.x + Math.sin(k * 0.11 + ph) * ax) * w,
      y: (s.y + Math.cos(k * 0.083 + ph * 1.3) * ay) * h,
      r: s.r * Math.max(w, h),
      c: s.c,
    };
  });
}
