// Gallery tile framework: one stage per tile, the shared glass shader over the world plus a
// painted content layer the glass bends. A spec supplies input handling, physics and shapes.
// Every glass shape also gets a DOM `.g` twin, so the frost and solid levels still show it.

import { Stage, type Part } from '../glass/stage';
import { type Shape } from '../glass/scene';
import { SCENE_WORLD } from '../glass/shader';
import { makeLayer } from '../glass/texture';
import { markBusy } from '../core/clock';

export type Merge = [number, number, number];

export interface Tile {
  el: HTMLElement;
  ui: HTMLElement;
  stage: Stage;
  w: number;
  h: number;
  /** Something changed: keep the frame loop running. */
  wake(): void;
  /** Repaint the content layer on the next frame. */
  repaint(): void;
  local(e: { clientX: number; clientY: number }): { x: number; y: number };
  add<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, html?: string): HTMLElementTagNameMap[K];
  /** Free-form state owned by the spec. */
  s: Record<string, any>;
}

export interface Spec {
  id: string;
  title: string;
  original?: boolean;
  how: string;
  interrupt: string;
  levels?: 1 | 2;
  init(t: Tile): void;
  layout?(t: Tile): void;
  paint?(t: Tile, c: CanvasRenderingContext2D): void;
  step(t: Tile, dt: number): boolean;
  shapes(t: Tile): Shape[];
  merges?(t: Tile): Merge[];
}

export const C = { blue: '#0A84FF', green: '#30D158', white: '#F5F5F7', raised: '#0B0B0E', dblue: '#0040DD', dgreen: '#248A3D' };

class TilePart implements Part {
  glsl = SCENE_WORLD;
  maxShapes = 8;
  levels: 1 | 2;
  t: Tile;
  spec: Spec;
  dirty = true;
  paintC: HTMLCanvasElement | null = null;
  fb: HTMLElement[] = [];

  constructor(el: HTMLElement, spec: Spec) {
    this.spec = spec;
    this.levels = spec.levels ?? 1;
    const ui = el.querySelector<HTMLElement>('.ui')!;
    const self = this;
    this.t = {
      el,
      ui,
      stage: null as unknown as Stage,
      w: 0,
      h: 0,
      s: {},
      wake() {
        self.t.stage?.scene?.invalidate();
        markBusy();
      },
      repaint() {
        self.dirty = true;
        this.wake();
      },
      local(e) {
        const r = el.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
      },
      add(tag, cls, html) {
        const n = document.createElement(tag);
        n.className = cls;
        if (html !== undefined) n.innerHTML = html;
        ui.appendChild(n);
        return n;
      },
    };
  }

  layout(stage: Stage): void {
    this.t.stage = stage;
    this.t.w = stage.width;
    this.t.h = stage.height;
    this.spec.layout?.(this.t);
    if (stage.scene) stage.scene.world = { blob: 0.08, grid: 32, gridAlpha: 0.08, text: 1 };
    this.paint(stage);
  }

  paint(stage: Stage): void {
    this.dirty = false;
    if (!this.spec.paint || !this.t.w) return;
    const dpr = stage.scene?.dpr ?? Math.min(2, window.devicePixelRatio || 1);
    const L = makeLayer(this.t.w, this.t.h, dpr);
    this.spec.paint(this.t, L.ctx);
    stage.scene?.setTexture(0, L.canvas);
    if (!this.paintC) {
      this.paintC = document.createElement('canvas');
      this.paintC.className = 'tile-paint gl-drawn';
      this.paintC.setAttribute('aria-hidden', 'true');
      this.t.el.insertBefore(this.paintC, this.t.ui);
    }
    this.paintC.width = L.canvas.width;
    this.paintC.height = L.canvas.height;
    this.paintC.getContext('2d')!.drawImage(L.canvas, 0, 0);
  }

  update(dt: number, _t: number, stage: Stage): boolean {
    this.t.stage = stage;
    const moving = this.spec.step(this.t, dt);
    if (this.dirty) this.paint(stage);
    this.syncFallback();
    return moving;
  }

  /** DOM twins for the frost / solid levels (transparent while the GL frame is up). */
  syncFallback(): void {
    const sh = this.spec.shapes(this.t);
    while (this.fb.length < sh.length) {
      const d = document.createElement('div');
      d.className = 'g tile-g';
      d.setAttribute('aria-hidden', 'true');
      this.t.ui.prepend(d);
      this.fb.push(d);
    }
    this.fb.forEach((d, i) => {
      const s = sh[i];
      if (!s || s.alpha < 0.02) {
        d.style.display = 'none';
        return;
      }
      d.style.display = '';
      const st = d.style;
      st.width = `${s.w.toFixed(1)}px`;
      st.height = `${s.h.toFixed(1)}px`;
      st.borderRadius = `${Math.min(s.r, s.w / 2, s.h / 2).toFixed(1)}px`;
      st.transform = `translate3d(${(s.x - s.w / 2).toFixed(1)}px, ${(s.y - s.h / 2).toFixed(1)}px, 0)`;
      st.opacity = s.alpha.toFixed(3);
      st.zIndex = String(s.level);
    });
  }

  draw(stage: Stage): void {
    const sc = stage.scene!;
    sc.shapes = this.spec.shapes(this.t).slice(0, this.maxShapes);
    const m = this.spec.merges?.(this.t) ?? [];
    sc.merges = [m[0] ?? [-1, -1, 0], m[1] ?? [-1, -1, 0]];
  }
}

export function mountTile(el: HTMLElement, spec: Spec): Tile {
  const part = new TilePart(el, spec);
  const stage = new Stage(el, part);
  part.t.stage = stage;
  spec.init(part.t);
  return part.t;
}
