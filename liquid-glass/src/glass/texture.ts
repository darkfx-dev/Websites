// Rasterise page-owned content (text, icons) into canvases the glass can bend.
// The DOM is the layout source of truth: we read where each element sits and draw it there.
// This runs only on resize / font load, never per frame.

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function makeLayer(cssW: number, cssH: number, dpr: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(cssW * dpr));
  canvas.height = Math.max(1, Math.round(cssH * dpr));
  const ctx = canvas.getContext('2d')!;
  ctx.setTransform(canvas.width / cssW, 0, 0, canvas.height / cssH, 0, 0);
  return { canvas, ctx };
}

export function rectIn(el: Element, root: Element): Rect {
  const a = el.getBoundingClientRect();
  const b = root.getBoundingClientRect();
  return { x: a.left - b.left, y: a.top - b.top, w: a.width, h: a.height };
}

/** Rect ignoring any transform the element (or ancestors inside root) carries. */
export function layoutRectIn(el: HTMLElement, root: HTMLElement): Rect {
  let x = 0;
  let y = 0;
  let n: HTMLElement | null = el;
  while (n && n !== root) {
    x += n.offsetLeft;
    y += n.offsetTop;
    const parent = n.offsetParent as HTMLElement | null;
    if (parent && parent !== root && !root.contains(parent)) break;
    n = parent;
  }
  if (n !== root) {
    const r = rectIn(el, root);
    return r;
  }
  return { x, y, w: el.offsetWidth, h: el.offsetHeight };
}

export function fontOf(el: Element): string {
  const s = getComputedStyle(el);
  return `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
}

/**
 * Draw an element's text where the browser laid it out. The element must be a single line
 * (white-space: nowrap) sized to its content (inline-block / fit-content).
 */
export function drawTextEl(ctx: CanvasRenderingContext2D, el: HTMLElement, root: HTMLElement, color: string, rect?: Rect): void {
  const text = el.textContent ?? '';
  if (!text.trim()) return;
  const s = getComputedStyle(el);
  const r = rect ?? layoutRectIn(el, root);
  ctx.save();
  ctx.font = fontOf(el);
  ctx.fillStyle = color;
  ctx.textBaseline = 'alphabetic';
  ctx.textAlign = 'left';
  const ls = parseFloat(s.letterSpacing);
  if ('letterSpacing' in ctx) (ctx as unknown as { letterSpacing: string }).letterSpacing = isFinite(ls) ? `${ls}px` : '0px';
  const m = ctx.measureText(text);
  const fs = parseFloat(s.fontSize);
  const asc = m.fontBoundingBoxAscent ?? fs * 0.97;
  const desc = m.fontBoundingBoxDescent ?? fs * 0.24;
  const padT = parseFloat(s.paddingTop) || 0;
  const padB = parseFloat(s.paddingBottom) || 0;
  const padL = parseFloat(s.paddingLeft) || 0;
  const padR = parseFloat(s.paddingRight) || 0;
  const inner = r.h - padT - padB;
  const baseline = r.y + padT + (inner - (asc + desc)) / 2 + asc;
  let x = r.x + padL;
  if (s.textAlign === 'center') x = r.x + padL + (r.w - padL - padR - m.width) / 2;
  else if (s.textAlign === 'right' || s.textAlign === 'end') x = r.x + r.w - padR - m.width;
  ctx.fillText(text, x, baseline);
  ctx.restore();
}

/** Draw a 24-unit icon path into a rect. */
export function drawIcon(
  ctx: CanvasRenderingContext2D,
  paths: string[],
  r: Rect,
  color: string,
  opts: { stroke?: number; fill?: boolean } = {},
): void {
  ctx.save();
  ctx.translate(r.x, r.y);
  ctx.scale(r.w / 24, r.h / 24);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = opts.stroke ?? 1.8;
  for (const d of paths) {
    const p = new Path2D(d);
    if (opts.fill) ctx.fill(p);
    else ctx.stroke(p);
  }
  ctx.restore();
}

let fontsReady: Promise<void> | null = null;
export function whenFonts(): Promise<void> {
  if (!fontsReady) {
    fontsReady = Promise.all([
      document.fonts.load('700 100px "Inter Variable"'),
      document.fonts.load('400 16px "Inter Variable"'),
      document.fonts.load('300 32px "Inter Variable"'),
    ])
      .then(() => document.fonts.ready)
      .then(() => undefined)
      .catch(() => undefined);
  }
  return fontsReady;
}
