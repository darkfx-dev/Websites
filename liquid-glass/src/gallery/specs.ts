// The ten gallery pieces. Each: input, physics, the glass feature it leans on, and what happens
// when it is interrupted (written in `interrupt`, shown under the tile).

import { makeShape, PALETTE, type Shape } from '../glass/scene';
import { Spring, FEEL, clamp, mix, project, rubberClamp, VelocityTracker } from '../core/spring';
import { clock } from '../core/clock';
import { announce, prefs } from '../core/prefs';
import { C, type Spec, type Tile } from './tile';
import { svg } from '../glass/icons';

const { blue: B, green: G } = PALETTE;

/** Pointer drag with capture on the tile; returns nothing, wires everything. */
function drag(t: Tile, h: { down(p: { x: number; y: number }, e: PointerEvent): boolean | void; move?(p: { x: number; y: number }): void; up?(p: { x: number; y: number }): void }, target: HTMLElement = t.el): void {
  let id: number | null = null;
  target.addEventListener('pointerdown', (e) => {
    if (id !== null || e.button > 0) return;
    if (h.down(t.local(e), e) === false) return;
    id = e.pointerId;
    target.setPointerCapture(e.pointerId);
    t.wake();
  });
  target.addEventListener('pointermove', (e) => {
    if (e.pointerId !== id) return;
    h.move?.(t.local(e));
    t.wake();
  });
  const end = (e: PointerEvent) => {
    if (e.pointerId !== id) return;
    id = null;
    h.up?.(t.local(e));
    t.wake();
  };
  target.addEventListener('pointerup', end);
  target.addEventListener('pointercancel', end);
}

function stepAll(dt: number, ...s: Spring[]): boolean {
  let m = false;
  for (const x of s) m = x.step(dt) || m;
  return m;
}

function capsule(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = h / 2): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

const font = (px: number, wt = 500) => `${wt} ${px}px "Inter Variable", Inter, system-ui, sans-serif`;

// ---------------------------------------------------------------- 1 · Switch
const sw: Spec = {
  id: 'switch',
  title: 'A switch whose knob swells into a lens',
  how: 'Press and hold the knob: it grows into a clear lens and magnifies the track. Tap, drag or press Space to flip it.',
  interrupt: 'Flip it again mid-travel and the knob turns around from where it is, keeping its speed; nothing restarts.',
  init(t) {
    const s = t.s;
    s.k = new Spring(0, FEEL.snappy);
    s.p = new Spring(0, FEEL.quick);
    s.on = false;
    s.vt = new VelocityTracker();
    const b = t.add('button', 'tile-hit sw-hit');
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', 'false');
    b.setAttribute('aria-label', 'Glass switch');
    s.btn = b;
    const set = (on: boolean) => {
      s.on = on;
      s.k.to(on ? 1 : 0, FEEL.snappy);
      b.setAttribute('aria-checked', String(on));
      t.wake();
    };
    s.set = set;
    let x0 = 0;
    let k0 = 0;
    let moved = false;
    drag(
      t,
      {
        down(p) {
          x0 = p.x;
          k0 = s.k.x;
          moved = false;
          s.p.to(1, FEEL.quick);
          s.vt.reset();
          s.vt.add(clock.now(), p.x, 0);
        },
        move(p) {
          if (Math.abs(p.x - x0) > 4) moved = true;
          if (!moved) return;
          s.k.set(clamp(k0 + (p.x - x0) / s.range, -0.08, 1.08));
          s.vt.add(clock.now(), p.x, 0);
        },
        up() {
          s.p.to(0, FEEL.bouncy);
          if (!moved) return set(!s.on);
          const v = s.vt.get().x / s.range;
          s.k.v = v;
          set(s.k.x + project(v * 1000, 0.99) / 1000 > 0.5);
        },
      },
      b,
    );
    b.addEventListener('keydown', (e) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        set(!s.on);
      }
    });
  },
  layout(t) {
    const s = t.s;
    s.tw = 168;
    s.th = 72;
    s.cx = t.w / 2;
    s.cy = t.h / 2;
    s.d = 58;
    s.range = s.tw - s.d - 14;
    Object.assign(s.btn.style, { left: `${s.cx - s.tw / 2}px`, top: `${s.cy - s.th / 2}px`, width: `${s.tw}px`, height: `${s.th}px` });
  },
  paint(t, c) {
    const s = t.s;
    const k = clamp(s.k.x, 0, 1);
    capsule(c, s.cx - s.tw / 2, s.cy - s.th / 2, s.tw, s.th);
    c.fillStyle = C.raised;
    c.fill();
    c.strokeStyle = 'rgba(245,245,247,0.12)';
    c.stroke();
    c.globalAlpha = k;
    capsule(c, s.cx - s.tw / 2 + 4, s.cy - s.th / 2 + 4, s.tw - 8, s.th - 8);
    c.fillStyle = C.dgreen;
    c.fill();
    c.globalAlpha = 1;
    // Fine ticks for the lens to magnify.
    c.fillStyle = 'rgba(245,245,247,0.35)';
    for (let i = 0; i < 9; i++) c.fillRect(s.cx - s.tw / 2 + 24 + i * 15, s.cy - 1, 2, 2);
  },
  step(t, dt) {
    const s = t.s;
    const m = stepAll(dt, s.k, s.p);
    if (m) t.repaint();
    return m;
  },
  shapes(t) {
    const s = t.s;
    const p = clamp(s.p.x, 0, 1.2);
    const x = s.cx - s.range / 2 + s.k.x * s.range;
    const v = Math.abs(s.k.v * s.range);
    return [
      makeShape('clear', {
        x,
        y: s.cy,
        w: s.d * (1 + 0.45 * p),
        h: s.d * (1 + 0.12 * p),
        r: 999,
        mag: 1.03 + 0.17 * p,
        frost: 0.4 * (1 - p),
        fill: 0.12 * (1 - p),
        depth: 14 + 10 * p,
        rim: 12 + 4 * p,
        disp: 0.6 + 0.4 * p,
        lift: p,
        stretch: prefs.reducedMotion ? 0 : Math.min(0.08, v / 9000),
        angle: 0,
      }),
    ];
  },
};

// ---------------------------------------------------------------- 2 · Page dots
const dots: Spec = {
  id: 'dots',
  title: 'Page dots that stretch into a worm',
  how: 'Click a dot, drag along the row, or use the arrow keys. The leading edge leaves first and the trailing edge catches up.',
  interrupt: 'A new page mid-flight retargets both edges from where they are; the worm stretches or folds from its current length.',
  init(t) {
    const s = t.s;
    s.n = 6;
    s.i = 0;
    s.L = new Spring(0, FEEL.snappy);
    s.R = new Spring(0, FEEL.snappy);
    s.placed = false;
    const row = t.add('div', 'dots-row');
    row.setAttribute('role', 'tablist');
    row.setAttribute('aria-label', 'Pages');
    s.btns = Array.from({ length: s.n }, (_, i) => {
      const b = document.createElement('button');
      b.className = 'tile-hit dot-hit';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-label', `Page ${i + 1}`);
      b.setAttribute('aria-selected', String(i === 0));
      b.tabIndex = i === 0 ? 0 : -1;
      b.addEventListener('click', () => go(i));
      row.appendChild(b);
      return b;
    });
    s.label = t.add('p', 'tile-read', 'Page 1 of 6');
    const go = (i: number, focus = false) => {
      i = clamp(i, 0, s.n - 1);
      if (i === s.i) return;
      const right = i > s.i;
      s.i = i;
      const x = s.xs[i];
      // Leading edge snaps, trailing edge follows on a slower spring: the worm.
      s.R.to(x, right ? FEEL.snappy : FEEL.gentle);
      s.L.to(x, right ? FEEL.gentle : FEEL.snappy);
      s.btns.forEach((b: HTMLButtonElement, j: number) => {
        b.setAttribute('aria-selected', String(j === i));
        b.tabIndex = j === i ? 0 : -1;
      });
      if (focus) s.btns[i].focus();
      s.label.textContent = `Page ${i + 1} of ${s.n}`;
      t.wake();
    };
    s.go = go;
    row.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (e.key === 'Home') go(0, true);
      else if (e.key === 'End') go(s.n - 1, true);
      else if (d) go(s.i + d, true);
      else return;
      e.preventDefault();
    });
    drag(
      t,
      {
        down(p) {
          go(nearest(p.x));
        },
        move(p) {
          go(nearest(p.x));
        },
      },
      row,
    );
    const nearest = (x: number) => s.xs.reduce((b: number, v: number, j: number) => (Math.abs(v - x) < Math.abs(s.xs[b] - x) ? j : b), 0);
  },
  layout(t) {
    const s = t.s;
    s.gap = 40;
    s.cy = t.h / 2 - 8;
    s.xs = Array.from({ length: s.n }, (_, i) => t.w / 2 + (i - (s.n - 1) / 2) * s.gap);
    if (!s.placed) {
      s.L.set(s.xs[s.i]);
      s.R.set(s.xs[s.i]);
      s.placed = true;
    } else {
      s.L.to(s.xs[s.i]);
      s.R.to(s.xs[s.i]);
    }
    const row = t.ui.querySelector<HTMLElement>('.dots-row')!;
    Object.assign(row.style, { left: `${s.xs[0] - s.gap / 2}px`, top: `${s.cy - 22}px`, width: `${s.gap * s.n}px` });
  },
  paint(t, c) {
    const s = t.s;
    c.fillStyle = 'rgba(245,245,247,0.45)';
    for (const x of s.xs) {
      c.beginPath();
      c.arc(x, s.cy, 4.5, 0, Math.PI * 2);
      c.fill();
    }
  },
  step(t, dt) {
    return stepAll(dt, t.s.L, t.s.R);
  },
  shapes(t) {
    const s = t.s;
    const a = Math.min(s.L.x, s.R.x);
    const b = Math.max(s.L.x, s.R.x);
    const len = b - a;
    return [
      makeShape('clear', {
        x: (a + b) / 2,
        y: s.cy,
        w: 26 + len,
        h: 26 - Math.min(6, len * 0.05),
        r: 999,
        tint: B,
        tintAmt: 0.16,
        mag: 1.25,
        rim: 8,
        depth: 9,
        disp: 0.7,
      }),
    ];
  },
};

// ---------------------------------------------------------------- 3 · Passcode
const CODE = '2580';
const pass: Spec = {
  id: 'passcode',
  title: 'Passcode dots that shake off a wrong code',
  how: 'Type four digits on the keys or your keyboard. 2580 unlocks; anything else shakes and drains the dots.',
  interrupt: 'Typing during the shake starts a new entry at once; the shake keeps decaying underneath, it is not cut.',
  init(t) {
    const s = t.s;
    s.typed = '';
    s.fill = Array.from({ length: 4 }, () => new Spring(0, FEEL.bouncy));
    s.gx = Array.from({ length: 4 }, () => new Spring(0, FEEL.snappy));
    s.shake = new Spring(0, FEEL.shake);
    s.unlock = new Spring(0, FEEL.bouncy);
    s.busyUntil = 0;
    const pad = t.add('div', 'pc-keys');
    pad.setAttribute('aria-label', 'Passcode keys');
    s.out = t.add('p', 'tile-read', 'Enter passcode');
    s.out.setAttribute('aria-live', 'polite');
    const press = (d: string) => {
      const now = clock.now();
      if (now < s.busyUntil) return;
      if (s.typed.length >= 4) s.typed = '';
      if (s.typed.length === 0) s.fill.forEach((f: Spring) => f.to(0, FEEL.quick));
      s.typed += d;
      s.fill[s.typed.length - 1].to(1, FEEL.bouncy).kick(9);
      s.out.textContent = `${s.typed.length} of 4`;
      if (s.typed.length === 4) {
        if (s.typed === CODE) {
          s.unlock.to(1, FEEL.bouncy);
          s.busyUntil = now + 1700;
          s.out.textContent = 'Unlocked';
          announce('Unlocked');
          s.relock = now + 1500;
        } else {
          s.shake.kick(-520);
          s.out.textContent = 'Wrong code';
          announce('Wrong code');
          s.drainAt = now + 260;
          s.typed = '';
        }
      }
      t.wake();
    };
    for (const d of '1234567890') {
      const b = document.createElement('button');
      b.className = 'pc-key';
      b.type = 'button';
      b.textContent = d;
      b.addEventListener('click', () => press(d));
      pad.appendChild(b);
    }
    t.el.tabIndex = -1;
    t.el.addEventListener('keydown', (e) => {
      if (/^[0-9]$/.test(e.key)) {
        press(e.key);
        e.preventDefault();
      }
    });
  },
  layout(t) {
    const s = t.s;
    s.cy = t.h * 0.36;
    s.xs = [0, 1, 2, 3].map((i) => t.w / 2 + (i - 1.5) * 40);
    s.gx.forEach((g: Spring, i: number) => g.set(s.xs[i]));
  },
  paint(t, c) {
    const s = t.s;
    c.strokeStyle = 'rgba(245,245,247,0.4)';
    c.lineWidth = 1.5;
    for (const x of s.xs) {
      c.beginPath();
      c.arc(x, s.cy, 7, 0, Math.PI * 2);
      c.stroke();
    }
  },
  step(t, dt) {
    const s = t.s;
    const now = clock.now();
    if (s.drainAt && now >= s.drainAt) {
      s.drainAt = 0;
      s.fill.forEach((f: Spring, i: number) => setTimeout(() => (f.to(0, FEEL.smooth), t.wake()), prefs.reducedMotion ? 0 : i * 45));
    }
    if (s.relock && now >= s.relock) {
      s.relock = 0;
      s.unlock.to(0, FEEL.smooth);
      s.fill.forEach((f: Spring) => f.to(0, FEEL.smooth));
      s.typed = '';
      s.out.textContent = 'Enter passcode';
    }
    // Unlock: the dots slide together and merge.
    const u = clamp(s.unlock.x, 0, 1.2);
    s.gx.forEach((g: Spring, i: number) => g.to(mix(s.xs[i], t.w / 2 + (i - 1.5) * 9, clamp(s.unlock.target ?? 0, 0, 1))));
    void u;
    return stepAll(dt, ...s.fill, ...s.gx, s.shake, s.unlock);
  },
  shapes(t) {
    const s = t.s;
    const u = clamp(s.unlock.x, 0, 1.3);
    return s.gx.map((g: Spring, i: number) => {
      const f = clamp(s.fill[i].x, 0, 1.3);
      const d = 16 + 10 * f + 6 * u;
      return makeShape('clear', {
        x: g.x + s.shake.x,
        y: s.cy,
        w: d,
        h: d,
        r: 999,
        tint: u > 0.05 ? G : B,
        tintAmt: 0.2 * clamp(f, 0, 1),
        glow: 0.5 * clamp(f, 0, 1),
        mag: 1.1,
        rim: 6,
        depth: 7,
        alpha: clamp(0.35 + f, 0, 1),
      });
    });
  },
  merges(t) {
    const k = 26 * clamp(t.s.unlock.x, 0, 1);
    return k > 0.5 ? [[0, 1, k], [2, 3, k]] : [];
  },
};

// ---------------------------------------------------------------- 4 · Loupe
const LINES = [
  'Light bends where glass gets thick. A lens that',
  'follows your pointer reads the page twice: once',
  'flat, once magnified, and the edge in between',
  'is where the letters curve. Hold to lift it up',
  'and look closer. Arrow keys move it too.',
];
const loupe: Spec = {
  id: 'loupe',
  title: 'A reading loupe that trails the pointer',
  how: 'Move over the text; press and hold to lift the loupe and zoom closer. With the keyboard, focus the tile and use the arrow keys.',
  interrupt: 'Leave the tile or let go mid-move and the loupe keeps its velocity, then eases back to its resting spot.',
  init(t) {
    const s = t.s;
    s.x = new Spring(0, FEEL.gentle);
    s.y = new Spring(0, FEEL.gentle);
    s.p = new Spring(0, FEEL.quick);
    s.placed = false;
    const h = t.add('div', 'tile-hit loupe-hit');
    h.tabIndex = 0;
    h.setAttribute('role', 'img');
    h.setAttribute('aria-label', 'Reading loupe over a paragraph. Arrow keys move it.');
    h.addEventListener('pointermove', (e) => {
      const p = t.local(e);
      s.x.to(p.x);
      s.y.to(p.y);
      t.wake();
    });
    h.addEventListener('pointerleave', () => {
      s.x.to(s.rx);
      s.y.to(s.ry);
      s.p.to(0, FEEL.bouncy);
      t.wake();
    });
    h.addEventListener('pointerdown', () => (s.p.to(1, FEEL.quick), t.wake()));
    h.addEventListener('pointerup', () => (s.p.to(0, FEEL.bouncy), t.wake()));
    h.addEventListener('keydown', (e) => {
      const d = { ArrowLeft: [-24, 0], ArrowRight: [24, 0], ArrowUp: [0, -18], ArrowDown: [0, 18] }[e.key];
      if (!d) return;
      e.preventDefault();
      s.x.to(clamp(s.x.target + d[0], 40, t.w - 40));
      s.y.to(clamp(s.y.target + d[1], 40, t.h - 40));
      t.wake();
    });
  },
  layout(t) {
    const s = t.s;
    s.rx = t.w / 2;
    s.ry = t.h / 2;
    if (!s.placed) {
      s.x.set(s.rx);
      s.y.set(s.ry);
      s.placed = true;
    }
  },
  paint(t, c) {
    c.font = font(t.w < 420 ? 13 : 15, 450);
    c.fillStyle = 'rgba(245,245,247,0.72)';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const lh = t.w < 420 ? 22 : 26;
    LINES.forEach((l, i) => c.fillText(l, t.w / 2, t.h / 2 + (i - 2) * lh));
  },
  step(t, dt) {
    return stepAll(dt, t.s.x, t.s.y, t.s.p);
  },
  shapes(t) {
    const s = t.s;
    const p = clamp(s.p.x, 0, 1.2);
    const vx = s.x.v;
    const vy = s.y.v;
    const sp = Math.hypot(vx, vy);
    const d = 104 * (1 + 0.1 * p);
    return [
      makeShape('clear', {
        x: s.x.x,
        y: s.y.x,
        w: d,
        h: d,
        r: 999,
        mag: 1.45 + 0.25 * p,
        depth: 20,
        rim: 14,
        disp: 0.8,
        lift: p,
        angle: Math.atan2(vy, vx),
        stretch: prefs.reducedMotion ? 0 : Math.min(0.08, sp / 9000),
      }),
    ];
  },
};

// ---------------------------------------------------------------- 5 · Dock
const GLYPHS = ['circle', 'square', 'tri', 'ring', 'bars', 'plus'];
const dock: Spec = {
  id: 'dock',
  title: 'A dock that swells under the pointer',
  how: 'Sweep the pointer along the row; tab to an icon to swell it with the keyboard. Click to bounce.',
  interrupt: 'Leaving mid-swell retargets every tile to rest from its current size; a click during a bounce adds to it.',
  init(t) {
    const s = t.s;
    s.n = GLYPHS.length;
    s.sc = Array.from({ length: s.n }, () => new Spring(1, FEEL.snappy));
    s.hop = Array.from({ length: s.n }, () => new Spring(0, FEEL.bouncy));
    s.btns = GLYPHS.map((g, i) => {
      const b = t.add('button', 'tile-hit dock-hit');
      b.setAttribute('aria-label', `App ${i + 1}`);
      b.addEventListener('focus', () => swell(s.c0[i]));
      b.addEventListener('blur', () => swell(null));
      b.addEventListener('click', () => {
        s.hop[i].kick(-260);
        t.wake();
      });
      return b;
    });
    const swell = (x: number | null) => {
      s.sc.forEach((sp: Spring, i: number) => sp.to(x === null ? 1 : 1 + 0.65 * Math.exp(-(((s.c0[i] - x) / 74) ** 2))));
      t.wake();
    };
    t.el.addEventListener('pointermove', (e) => swell(t.local(e).x));
    t.el.addEventListener('pointerleave', () => swell(null));
  },
  layout(t) {
    const s = t.s;
    s.base = t.w < 420 ? 40 : 50;
    s.gap = 12;
    s.cy = t.h * 0.62;
    const tot = s.n * s.base + (s.n - 1) * s.gap;
    s.c0 = Array.from({ length: s.n }, (_, i) => t.w / 2 - tot / 2 + s.base / 2 + i * (s.base + s.gap));
    s.btns.forEach((b: HTMLElement, i: number) => Object.assign(b.style, { left: `${s.c0[i] - s.base / 2}px`, top: `${s.cy - s.base / 2}px`, width: `${s.base}px`, height: `${s.base}px` }));
  },
  centers(t: Tile) {
    const s = t.s;
    const ws = s.sc.map((sp: Spring) => s.base * sp.x);
    const tot = ws.reduce((a: number, b: number) => a + b, 0) + (s.n - 1) * s.gap;
    let x = t.w / 2 - tot / 2;
    return ws.map((w: number) => {
      const c = x + w / 2;
      x += w + s.gap;
      return { c, w };
    });
  },
  paint(t, c) {
    const s = t.s;
    const cs = (dock as any).centers(t);
    cs.forEach(({ c: x, w }: { c: number; w: number }, i: number) => {
      const y = s.cy - (w - s.base) / 2 + s.hop[i].x;
      const r = w * 0.2;
      c.fillStyle = i % 2 ? C.green : C.blue;
      c.strokeStyle = c.fillStyle;
      c.lineWidth = 2.5;
      c.beginPath();
      const g = GLYPHS[i];
      if (g === 'circle') c.arc(x, y, r, 0, Math.PI * 2), c.fill();
      if (g === 'square') c.fillRect(x - r, y - r, 2 * r, 2 * r);
      if (g === 'tri') c.moveTo(x, y - r), c.lineTo(x + r, y + r * 0.8), c.lineTo(x - r, y + r * 0.8), c.fill();
      if (g === 'ring') c.arc(x, y, r, 0, Math.PI * 2), c.stroke();
      if (g === 'bars') for (let k = -1; k <= 1; k++) c.fillRect(x + k * r * 0.7 - 2, y - r * (0.5 + 0.25 * (k + 1)), 4, r * (1 + 0.5 * (k + 1)));
      if (g === 'plus') c.fillRect(x - r, y - 2, 2 * r, 4), c.fillRect(x - 2, y - r, 4, 2 * r);
    });
  },
  step(t, dt) {
    const m = stepAll(dt, ...t.s.sc, ...t.s.hop);
    if (m) t.repaint();
    return m;
  },
  shapes(t) {
    const s = t.s;
    return (dock as any).centers(t).map(({ c: x, w }: { c: number; w: number }, i: number) =>
      makeShape('regular', {
        x,
        y: s.cy - (w - s.base) / 2 + s.hop[i].x,
        w,
        h: w,
        r: w * 0.26,
        frost: 0.6,
        fill: 0.05,
        rim: 9,
        depth: 9,
        mag: 1.0 + 0.08 * (w / s.base - 1),
        lift: clamp(w / s.base - 1, 0, 1),
      }),
    );
  },
} as Spec & { centers(t: Tile): { c: number; w: number }[] };

// ---------------------------------------------------------------- 6 · Slide to confirm
const slide: Spec = {
  id: 'slide',
  title: 'Slide to confirm',
  how: 'Drag the glass thumb to the end, or flick it. Short of the end it springs back. Keyboard: focus the thumb and press Enter.',
  interrupt: 'Catch the thumb while it springs back and it stops under your finger, no jump. After confirming, input waits until it resets.',
  init(t) {
    const s = t.s;
    s.k = new Spring(0, FEEL.bouncy);
    s.fill = new Spring(0, FEEL.snappy);
    s.p = new Spring(0, FEEL.quick);
    s.vt = new VelocityTracker();
    s.done = false;
    const b = t.add('button', 'tile-hit slide-hit');
    b.setAttribute('aria-label', 'Slide to confirm');
    s.out = t.add('p', 'tile-read', '');
    s.out.setAttribute('aria-live', 'polite');
    const confirm = () => {
      s.done = true;
      s.k.to(1, FEEL.snappy);
      s.fill.to(1, FEEL.bouncy);
      s.out.textContent = 'Confirmed';
      setTimeout(() => {
        s.done = false;
        s.fill.to(0, FEEL.smooth);
        s.k.to(0, FEEL.smooth);
        s.out.textContent = '';
        t.wake();
      }, 1600);
      t.wake();
    };
    let x0 = 0;
    let k0 = 0;
    drag(t, {
      down(p) {
        if (s.done || Math.abs(p.y - s.cy) > s.th / 2 + 8) return false;
        x0 = p.x;
        k0 = s.k.x; // catches a spring-back where it is
        s.p.to(1, FEEL.quick);
        s.vt.reset();
        s.vt.add(clock.now(), p.x, 0);
      },
      move(p) {
        s.k.set(rubberClamp(k0 + (p.x - x0) / s.range, 0, 1, 0.3));
        s.vt.add(clock.now(), p.x, 0);
        t.repaint();
      },
      up() {
        s.p.to(0, FEEL.bouncy);
        const v = s.vt.get().x / s.range;
        s.k.v = v;
        if (s.k.x > 0.85 || s.k.x + project(v * 1000, 0.99) / 1000 > 1.05) confirm();
        else s.k.to(0, FEEL.bouncy);
      },
    });
    b.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !s.done) {
        e.preventDefault();
        confirm();
      }
    });
    s.btn = b;
  },
  layout(t) {
    const s = t.s;
    s.tw = Math.min(320, t.w - 48);
    s.th = 64;
    s.cx = t.w / 2;
    s.cy = t.h / 2 - 10;
    s.d = 54;
    s.range = s.tw - s.d - 10;
    Object.assign(s.btn.style, { left: `${s.cx - s.tw / 2 + 5}px`, top: `${s.cy - s.d / 2}px`, width: `${s.d}px`, height: `${s.d}px` });
  },
  paint(t, c) {
    const s = t.s;
    capsule(c, s.cx - s.tw / 2, s.cy - s.th / 2, s.tw, s.th);
    c.fillStyle = C.raised;
    c.fill();
    c.strokeStyle = 'rgba(245,245,247,0.12)';
    c.stroke();
    c.font = font(16, 550);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = `rgba(245,245,247,${(0.75 * (1 - clamp(s.k.x * 1.6, 0, 1))).toFixed(3)})`;
    c.fillText('Slide to confirm', s.cx + 20, s.cy);
    c.fillStyle = 'rgba(245,245,247,0.9)';
    const ax = s.cx - s.tw / 2 + 5 + s.d / 2 + clamp(s.k.x, 0, 1) * s.range;
    c.font = font(20, 600);
    c.fillText(s.done ? '✓' : '›', ax, s.cy + 1);
  },
  step(t, dt) {
    const m = stepAll(dt, t.s.k, t.s.fill, t.s.p);
    if (m) t.repaint();
    return m;
  },
  shapes(t) {
    const s = t.s;
    const f = clamp(s.fill.x, 0, 1.1);
    const p = clamp(s.p.x, 0, 1.2);
    const left = s.cx - s.tw / 2 + 5;
    const kx = left + s.d / 2 + s.k.x * s.range;
    const w = mix(s.d, s.tw - 10, f) * (1 + 0.08 * p);
    const x = mix(kx, s.cx, f);
    return [
      makeShape('clear', {
        x,
        y: s.cy,
        w,
        h: s.d * (1 + 0.08 * p),
        r: 999,
        tint: G,
        tintAmt: 0.06 + 0.12 * f,
        mag: 1.08 + 0.06 * p,
        depth: 14 + 6 * p,
        rim: 12,
        lift: p,
      }),
    ];
  },
};

// ---------------------------------------------------------------- 7 · Badge tear-off (original)
const badge: Spec = {
  id: 'badge',
  title: 'A badge you tear off like a droplet',
  original: true,
  how: 'Drag the number off the card. Up to 110 px it stretches a liquid neck; past that the neck snaps and it is a free droplet. Let go of the droplet and it evaporates; the count clears. Keyboard: focus the badge, press Delete.',
  interrupt: 'Let go before the neck snaps and the badge springs home through the neck, which re-forms as it closes; grab it again on the way and it stops under your finger. Once torn and released it is committed and the next badge grows back.',
  init(t) {
    const s = t.s;
    s.x = new Spring(0, FEEL.bouncy);
    s.y = new Spring(0, FEEL.bouncy);
    s.k = new Spring(34, FEEL.snappy);
    s.size = new Spring(1, FEEL.bouncy);
    s.count = 3;
    s.torn = false;
    s.placed = false;
    const b = t.add('button', 'tile-hit badge-hit', '3');
    b.setAttribute('aria-label', '3 unread. Drag off or press Delete to clear');
    s.btn = b;
    const evaporate = () => {
      s.size.to(0, FEEL.smooth);
      s.count = 0;
      announce('Cleared');
      setTimeout(() => {
        s.torn = false;
        s.count = 3;
        s.x.set(s.hx);
        s.y.set(s.hy);
        s.k.set(34);
        s.size.to(1, FEEL.bouncy);
        t.wake();
      }, 1300);
    };
    let ox = 0;
    let oy = 0;
    drag(
      t,
      {
        down(p) {
          if (s.count === 0) return false;
          s.size.to(1.18, FEEL.quick).kick(4); // the press shows on the next frame
          ox = s.x.x - p.x;
          oy = s.y.x - p.y;
        },
        move(p) {
          s.x.set(p.x + ox);
          s.y.set(p.y + oy);
          const d = Math.hypot(s.x.x - s.hx, s.y.x - s.hy);
          if (!s.torn && d > 110) {
            s.torn = true;
            s.k.to(0, FEEL.quick);
            s.size.kick(-3); // the snap
          }
          if (!s.torn) s.k.set(34 + d * 0.32);
        },
        up() {
          if (!s.torn) s.size.to(1, FEEL.bouncy);
          if (s.torn) evaporate();
          else {
            s.x.to(s.hx, FEEL.bouncy);
            s.y.to(s.hy, FEEL.bouncy);
            s.k.to(34, FEEL.snappy);
          }
        },
      },
      b,
    );
    b.addEventListener('keydown', (e) => {
      if ((e.key === 'Delete' || e.key === 'Backspace') && s.count) {
        e.preventDefault();
        s.torn = true;
        s.k.to(0, FEEL.quick);
        s.x.to(s.hx + 140, FEEL.smooth);
        s.y.to(s.hy - 20, FEEL.smooth);
        setTimeout(evaporate, 380);
        t.wake();
      }
    });
  },
  layout(t) {
    const s = t.s;
    s.cw = 190;
    s.ch = 118;
    s.cx = t.w / 2 - 50;
    s.cy = t.h / 2 + 10;
    s.hx = s.cx + s.cw / 2 - 6;
    s.hy = s.cy - s.ch / 2 + 6;
    if (!s.placed || !s.torn) {
      s.x.set(s.hx);
      s.y.set(s.hy);
      s.placed = true;
    }
  },
  paint(t, c) {
    const s = t.s;
    c.fillStyle = 'rgba(245,245,247,0.55)';
    c.font = font(14, 500);
    c.fillText('Inbox', s.cx - s.cw / 2 + 18, s.cy - 14);
    c.fillStyle = 'rgba(245,245,247,0.3)';
    c.fillRect(s.cx - s.cw / 2 + 18, s.cy + 6, 120, 6);
    c.fillRect(s.cx - s.cw / 2 + 18, s.cy + 20, 86, 6);
  },
  step(t, dt) {
    const s = t.s;
    const m = stepAll(dt, s.x, s.y, s.k, s.size);
    const sz = 34 * clamp(s.size.x, 0, 1.3);
    Object.assign(s.btn.style, { left: `${s.x.x - 17}px`, top: `${s.y.x - 17}px`, opacity: String(clamp(s.size.x, 0, 1)) });
    s.btn.textContent = s.count ? String(s.count) : '';
    void sz;
    return m;
  },
  shapes(t) {
    const s = t.s;
    const sz = 34 * clamp(s.size.x, 0, 1.4);
    return [
      makeShape('regular', { x: s.cx, y: s.cy, w: s.cw, h: s.ch, r: 24, rim: 12, depth: 10, frost: 1.2, fill: 0.04 }),
      makeShape('clear', { x: s.x.x, y: s.y.x, w: sz, h: sz, r: 999, tint: B, tintAmt: 0.2, glow: 0.3, mag: 1.1, rim: 8, depth: 9, alpha: clamp(s.size.x * 1.5, 0, 1) }),
    ];
  },
  merges(t) {
    const k = Math.max(0, t.s.k.x);
    return k > 0.5 ? [[0, 1, k]] : [];
  },
};

// ---------------------------------------------------------------- 8 · Waveform scrub (original)
const DUR = 150;
const wave: Spec = {
  id: 'scrub',
  title: 'A scrub loupe over a waveform',
  original: true,
  how: 'Drag anywhere to scrub; the loupe magnifies the waveform under the playhead and stretches with speed. Flick and it coasts. Keyboard: arrows step 1 s, Page keys 10 s.',
  interrupt: 'Touching down while it coasts stops it where it is and hands it back to your finger. Past either end it rubber-bands and settles back.',
  init(t) {
    const s = t.s;
    s.x = new Spring(0, FEEL.smooth);
    s.p = new Spring(0, FEEL.quick);
    s.vt = new VelocityTracker();
    s.placed = false;
    s.amp = Array.from({ length: 120 }, (_, i) => 0.25 + 0.75 * Math.abs(Math.sin(i * 0.37) * Math.cos(i * 0.11) + 0.3 * Math.sin(i * 1.7)));
    const sl = t.add('div', 'tile-hit wave-hit');
    sl.tabIndex = 0;
    sl.setAttribute('role', 'slider');
    sl.setAttribute('aria-label', 'Playback position');
    sl.setAttribute('aria-valuemin', '0');
    sl.setAttribute('aria-valuemax', String(DUR));
    sl.setAttribute('aria-valuenow', '42');
    s.sl = sl;
    s.out = t.add('p', 'tile-read', '0:00 / 2:30');
    let x0 = 0;
    let p0 = 0;
    drag(
      t,
      {
        down(p) {
          x0 = p.x;
          p0 = s.x.x; // catches a coast where it is
          s.x.to(s.x.x);
          s.x.v = 0;
          s.p.to(1, FEEL.quick);
          s.vt.reset();
          s.vt.add(clock.now(), p.x, 0);
        },
        move(p) {
          s.x.set(rubberClamp(p0 + (p.x - x0), s.a, s.b, 80));
          s.vt.add(clock.now(), p.x, 0);
        },
        up() {
          s.p.to(0, FEEL.bouncy);
          const v = s.vt.get().x;
          s.x.v = v;
          s.x.to(clamp(s.x.x + project(v, 0.995), s.a, s.b), FEEL.smooth);
        },
      },
      sl,
    );
    sl.addEventListener('keydown', (e) => {
      const step = (s.b - s.a) / DUR;
      const d = { ArrowRight: step, ArrowLeft: -step, PageUp: 10 * step, PageDown: -10 * step, Home: -1e5, End: 1e5 }[e.key];
      if (d === undefined) return;
      e.preventDefault();
      s.x.to(clamp(s.x.target + d, s.a, s.b), FEEL.snappy);
      t.wake();
    });
  },
  layout(t) {
    const s = t.s;
    s.a = 28;
    s.b = t.w - 28;
    s.cy = t.h / 2 - 8;
    if (!s.placed) {
      s.x.set(s.a + (s.b - s.a) * 0.28);
      s.placed = true;
    }
  },
  paint(t, c) {
    const s = t.s;
    const n = s.amp.length;
    const bw = (s.b - s.a) / n;
    for (let i = 0; i < n; i++) {
      const x = s.a + i * bw;
      const h = 70 * s.amp[i];
      c.fillStyle = x < s.x.x ? C.blue : 'rgba(10,132,255,0.35)';
      c.fillRect(x + bw * 0.2, s.cy - h / 2, Math.max(1, bw * 0.6), h);
    }
    c.fillStyle = 'rgba(245,245,247,0.8)';
    c.fillRect(s.x.x - 0.75, s.cy - 56, 1.5, 112);
  },
  step(t, dt) {
    const s = t.s;
    const m = stepAll(dt, s.x, s.p);
    const sec = Math.round(clamp((s.x.x - s.a) / (s.b - s.a), 0, 1) * DUR);
    const f = (v: number) => `${Math.floor(v / 60)}:${String(v % 60).padStart(2, '0')}`;
    s.out.textContent = `${f(sec)} / ${f(DUR)}`;
    s.sl.setAttribute('aria-valuenow', String(sec));
    s.sl.setAttribute('aria-valuetext', f(sec));
    t.repaint();
    return m;
  },
  shapes(t) {
    const s = t.s;
    const p = clamp(s.p.x, 0, 1.2);
    const v = Math.abs(s.x.v);
    return [
      makeShape('clear', {
        x: s.x.x,
        y: s.cy,
        w: 58 * (1 + 0.1 * p),
        h: 132 * (1 + 0.06 * p),
        r: 29,
        mag: 1.35 + 0.15 * p,
        depth: 16,
        rim: 12,
        disp: 0.8,
        lift: p,
        angle: 0,
        stretch: prefs.reducedMotion ? 0 : Math.min(0.12, v / 6000),
      }),
    ];
  },
};

// ---------------------------------------------------------------- 9 · Lift to reorder (original)
const ITEMS = ['Morning run', 'Read a chapter', 'Water the plants', 'Call home'];
const reorder: Spec = {
  id: 'reorder',
  title: 'Rows that lift off to be reordered',
  original: true,
  how: 'Drag a row up or down: it lifts off the list, magnifies what is under it, and the others slide out of the way. Keyboard: Space picks a row up, arrows move it, Space drops, Escape cancels.',
  interrupt: 'Let go mid-swap and the row lands in the slot nearest where it is; pick up another row while one is still settling and both keep their own springs.',
  init(t) {
    const s = t.s;
    s.order = [0, 1, 2, 3];
    s.y = ITEMS.map(() => new Spring(0, FEEL.snappy));
    s.lift = ITEMS.map(() => new Spring(0, FEEL.quick));
    s.held = -1;
    const list = t.add('ul', 'ro-list');
    list.setAttribute('aria-label', 'Reorderable list');
    s.rows = ITEMS.map((txt, i) => {
      const li = document.createElement('li');
      const b = document.createElement('button');
      b.className = 'ro-row';
      b.textContent = txt;
      b.setAttribute('aria-roledescription', 'reorderable row');
      li.appendChild(b);
      list.appendChild(li);
      let y0 = 0;
      let s0 = 0;
      drag(
        t,
        {
          down(p) {
            s.held = i;
            y0 = p.y;
            s0 = s.y[i].x;
            s.lift[i].to(1, FEEL.quick);
          },
          move(p) {
            s.y[i].set(clamp(s0 + p.y - y0, s.slot(0) - 20, s.slot(3) + 20));
            reflow();
          },
          up() {
            drop(i);
          },
        },
        b,
      );
      b.addEventListener('keydown', (e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault();
          if (s.held === i) drop(i);
          else {
            s.held = i;
            s.lift[i].to(1, FEEL.quick);
            announce(`${txt} lifted, position ${s.order.indexOf(i) + 1} of 4`);
          }
        } else if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && s.held === i) {
          e.preventDefault();
          const at = s.order.indexOf(i);
          const to = clamp(at + (e.key === 'ArrowUp' ? -1 : 1), 0, 3);
          s.order.splice(at, 1);
          s.order.splice(to, 0, i);
          s.y[i].to(s.slot(to), FEEL.snappy);
          s.order.forEach((j: number, k: number) => j !== i && s.y[j].to(s.slot(k), FEEL.snappy));
          announce(`Position ${to + 1} of 4`);
        } else if (e.key === 'Escape' && s.held === i) drop(i);
        t.wake();
      });
      return b;
    });
    const reflow = () => {
      const i = s.held;
      const k = clamp(Math.round((s.y[i].x - s.slot(0)) / s.gap), 0, 3);
      const rest = s.order.filter((j: number) => j !== i);
      rest.splice(k, 0, i);
      s.order = rest;
      s.order.forEach((j: number, n: number) => j !== i && s.y[j].to(s.slot(n), FEEL.snappy));
    };
    const drop = (i: number) => {
      const k = s.order.indexOf(i);
      s.y[i].to(s.slot(k), FEEL.bouncy);
      s.lift[i].to(0, FEEL.bouncy);
      s.held = -1;
      announce(`${ITEMS[i]} dropped at position ${k + 1} of 4`);
      t.wake();
    };
  },
  layout(t) {
    const s = t.s;
    s.rw = Math.min(300, t.w - 48);
    s.rh = 46;
    s.gap = 54;
    s.top = t.h / 2 - 1.5 * s.gap;
    s.slot = (k: number) => s.top + k * s.gap;
    s.order.forEach((j: number, k: number) => s.y[j].set(s.slot(k)));
  },
  paint(t, c) {
    const s = t.s;
    c.strokeStyle = 'rgba(10,132,255,0.25)';
    for (let k = 0; k < 4; k++) {
      c.beginPath();
      c.roundRect(t.w / 2 - s.rw / 2, s.slot(k) - s.rh / 2, s.rw, s.rh, 14);
      c.stroke();
    }
  },
  step(t, dt) {
    const s = t.s;
    const m = stepAll(dt, ...s.y, ...s.lift);
    s.rows.forEach((b: HTMLElement, i: number) => {
      const l = clamp(s.lift[i].x, 0, 1.2);
      b.style.transform = `translate3d(${(t.w / 2 - s.rw / 2).toFixed(1)}px, ${(s.y[i].x - s.rh / 2).toFixed(1)}px, 0) scale(${(1 + 0.04 * l).toFixed(4)})`;
      b.style.width = `${s.rw}px`;
      b.style.height = `${s.rh}px`;
      b.style.zIndex = l > 0.02 ? '3' : '2';
    });
    return m;
  },
  shapes(t) {
    const s = t.s;
    return ITEMS.map((_, i) => {
      const l = clamp(s.lift[i].x, 0, 1.2);
      return makeShape('regular', {
        x: t.w / 2,
        y: s.y[i].x,
        w: s.rw * (1 + 0.04 * l),
        h: s.rh * (1 + 0.04 * l),
        r: 14,
        rim: 10,
        depth: 9 + 6 * l,
        mag: 1 + 0.08 * l,
        frost: 1.2 * (1 - 0.7 * l),
        fill: 0.04,
        lift: l,
        shadow: 0.3 + 0.25 * l,
        level: l > 0.02 ? 2 : 1,
      });
    });
  },
  levels: 2,
};

// ---------------------------------------------------------------- 10 · Bubble level (original)
const level: Spec = {
  id: 'level',
  title: 'A spirit level you tilt with the pointer',
  original: true,
  how: 'Move the pointer left or right across the tile to tilt it; the bubble runs uphill, stretches as it moves and squashes against the end of the vial. Keyboard: arrows tilt, Home levels.',
  interrupt: 'A new tilt mid-run retargets the bubble with its current speed; leave the tile and it settles back to level.',
  levels: 2,
  init(t) {
    const s = t.s;
    s.tilt = new Spring(0, FEEL.gentle);
    s.x = new Spring(0, FEEL.gentle);
    const sl = t.add('div', 'tile-hit level-hit');
    sl.tabIndex = 0;
    sl.setAttribute('role', 'slider');
    sl.setAttribute('aria-label', 'Tilt');
    sl.setAttribute('aria-valuemin', '-6');
    sl.setAttribute('aria-valuemax', '6');
    sl.setAttribute('aria-valuenow', '0');
    s.sl = sl;
    s.out = t.add('p', 'tile-read', '0.0°');
    sl.addEventListener('pointermove', (e) => {
      s.aim = clamp((t.local(e).x / t.w) * 2 - 1, -1, 1);
      s.tilt.to(s.aim);
      t.wake();
    });
    sl.addEventListener('pointerleave', () => ((s.aim = 0), s.tilt.to(0), t.wake()));
    sl.addEventListener('keydown', (e) => {
      const d = { ArrowRight: 1 / 6, ArrowLeft: -1 / 6, Home: -99 }[e.key];
      if (d === undefined) return;
      e.preventDefault();
      s.tilt.to(d === -99 ? 0 : clamp(s.tilt.target + d, -1, 1));
      t.wake();
    });
  },
  layout(t) {
    const s = t.s;
    s.vw = Math.min(340, t.w - 48);
    s.vh = 58;
    s.cx = t.w / 2;
    s.cy = t.h / 2 - 8;
    s.bw = 64;
  },
  paint(t, c) {
    const s = t.s;
    c.strokeStyle = 'rgba(48,209,88,0.55)';
    c.lineWidth = 1.5;
    for (const dx of [-38, 38]) {
      c.beginPath();
      c.moveTo(s.cx + dx, s.cy - s.vh / 2 + 8);
      c.lineTo(s.cx + dx, s.cy + s.vh / 2 - 8);
      c.stroke();
    }
    c.fillStyle = 'rgba(48,209,88,0.12)';
    capsule(c, s.cx - s.vw / 2 + 4, s.cy - s.vh / 2 + 4, s.vw - 8, s.vh - 8);
    c.fill();
  },
  step(t, dt) {
    const s = t.s;
    const half = (s.vw - s.bw) / 2 - 8;
    s.x.to(s.tilt.x * half * 1.25);
    const m = stepAll(dt, s.tilt, s.x);
    const deg = s.tilt.x * 6;
    s.out.textContent = `${Math.abs(deg).toFixed(1)}°${Math.abs(deg) < 0.05 ? ' level' : deg > 0 ? ' right side low' : ' left side low'}`;
    s.sl.setAttribute('aria-valuenow', deg.toFixed(1));
    return m;
  },
  shapes(t) {
    const s = t.s;
    const half = (s.vw - s.bw) / 2 - 8;
    const over = Math.max(0, Math.abs(s.x.x) - half);
    const squash = Math.min(0.35, over / 60);
    const x = s.cx + clamp(s.x.x, -half - 10, half + 10);
    const v = Math.abs(s.x.v);
    const bw = s.bw * (1 - squash) * (1 + (prefs.reducedMotion ? 0 : Math.min(0.12, v / 3000)));
    return [
      // The vial's highlight swings toward the pointer at once: light answers before the bubble moves.
      makeShape('regular', { x: s.cx, y: s.cy, w: s.vw, h: s.vh, r: 999, rim: 12, depth: 10, frost: 0.8, fill: 0.03, tint: G, tintAmt: 0.08, hlOff: 0.9 * (s.aim ?? 0) }),
      makeShape('clear', { x, y: s.cy, w: bw, h: 34 * (1 + squash * 0.4), r: 999, level: 2, mag: 1.12, rim: 10, depth: 12, disp: 0.8, shadow: 0.1 }),
    ];
  },
};

// ---------------------------------------------------------------- 11 · Folding tab bar
const TABS: { icon: 'home' | 'explore' | 'studio' | 'contact'; label: string }[] = [
  { icon: 'home', label: 'Listen' },
  { icon: 'explore', label: 'Find' },
  { icon: 'studio', label: 'Mixes' },
  { icon: 'contact', label: 'Notes' },
];
const CARDS = ['Glass Hours', 'Low Water', 'Prism Kid', 'Night Lens', 'Clear Day', 'Slow Bend', 'Rim Light', 'Blue Hour'];
const fold: Spec = {
  id: 'fold',
  title: 'A tab bar that folds into a button as you scroll',
  original: true,
  how: 'Scroll the feed (wheel, drag or the arrow keys): scrolling down folds the bar into one glass button around the current tab, scrolling up opens it again. Tap the folded button to open it. When open, the bar and the round search button sit close enough that a liquid neck joins them as the bar arrives.',
  interrupt: 'Reverse the scroll mid-fold and the bar turns around from its current width with its speed; tapping a tab while it opens moves the selection without restarting the unfold.',
  levels: 2,
  init(t) {
    const s = t.s;
    s.scroll = new Spring(0, FEEL.smooth);
    s.open = new Spring(1, FEEL.snappy);
    s.sel = new Spring(0, FEEL.snappy);
    s.i = 0;
    s.acc = 0;
    s.vt = new VelocityTracker();
    const feed = t.add('div', 'tile-hit fold-feed');
    feed.tabIndex = 0;
    feed.setAttribute('role', 'region');
    feed.setAttribute('aria-label', 'Feed. Arrow keys scroll it');
    const setOpen = (o: boolean) => {
      if ((s.open.target > 0.5) === o) return;
      s.open.to(o ? 1 : 0, o ? FEEL.snappy : FEEL.smooth);
      bar.setAttribute('aria-expanded', String(o));
      tabs.forEach((b: HTMLElement, i: number) => (b.tabIndex = o && i === s.i ? 0 : -1));
      t.wake();
    };
    const scrollBy = (dy: number) => {
      const max = s.max ?? 400;
      s.scroll.set(rubberClamp(s.scroll.x + dy, 0, max, 80));
      s.scroll.to(clamp(s.scroll.x, 0, max));
      // Direction with a little hysteresis: 24 px down folds, 12 px up opens.
      s.acc = Math.sign(dy) === Math.sign(s.acc) ? s.acc + dy : dy;
      if (s.acc > 24) setOpen(false);
      if (s.acc < -12 || s.scroll.x <= 0) setOpen(true);
      t.repaint();
    };
    feed.addEventListener('wheel', (e) => {
      e.preventDefault();
      scrollBy(e.deltaY);
    }, { passive: false });
    let y0 = 0;
    drag(t, {
      down(p) { y0 = p.y; s.vt.reset(); s.vt.add(clock.now(), 0, p.y); },
      move(p) { scrollBy(y0 - p.y); y0 = p.y; s.vt.add(clock.now(), 0, p.y); },
      up() {
        const v = -s.vt.get().y;
        s.scroll.v = v;
        s.scroll.to(clamp(s.scroll.x + project(v, 0.995), 0, s.max ?? 400), FEEL.smooth);
        t.repaint();
      },
    }, feed);
    feed.addEventListener('keydown', (e) => {
      const d = { ArrowDown: 60, ArrowUp: -60, PageDown: 180, PageUp: -180 }[e.key];
      if (d === undefined) return;
      e.preventDefault();
      scrollBy(d);
    });
    const bar = t.add('div', 'fold-bar');
    bar.setAttribute('role', 'tablist');
    bar.setAttribute('aria-label', 'Sections');
    bar.setAttribute('aria-expanded', 'true');
    const tabs = TABS.map((tb, i) => {
      const b = document.createElement('button');
      b.className = 'fold-tab';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', String(i === 0));
      b.tabIndex = i === 0 ? 0 : -1;
      b.innerHTML = `${svg(tb.icon, { size: 22 })}<span>${tb.label}</span>`;
      b.addEventListener('click', () => {
        if (s.open.target < 0.5) return setOpen(true);
        s.i = i;
        s.sel.to(i, FEEL.snappy);
        tabs.forEach((x: HTMLElement, j: number) => {
          x.setAttribute('aria-selected', String(j === i));
          x.tabIndex = j === i ? 0 : -1;
        });
        t.wake();
      });
      b.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d || s.open.target < 0.5) return;
        e.preventDefault();
        const j = clamp(s.i + d, 0, TABS.length - 1);
        tabs[j].click();
        tabs[j].focus();
      });
      bar.appendChild(b);
      return b;
    });
    s.tabs = tabs;
    const sb = t.add('button', 'tile-hit fold-search', svg('search', { size: 22 }));
    sb.setAttribute('aria-label', 'Search');
    sb.addEventListener('click', () => {
      sb.animate?.([{ transform: 'scale(1)' }, { transform: 'scale(0.92)' }, { transform: 'scale(1)' }], { duration: prefs.reducedMotion ? 1 : 260 });
      s.press = clock.now();
      t.wake();
    });
    s.sb = sb;
  },
  layout(t) {
    const s = t.s;
    s.m = 14;
    s.bh = 56;
    s.cy = t.h - s.m - s.bh / 2;
    s.sx = t.w - s.m - s.bh / 2;
    s.x0 = s.m;
    s.wOpen = t.w - s.m * 2 - s.bh - 10;
    s.cw = Math.min(150, (t.w - 3 * 14) / 2);
    s.max = Math.max(0, Math.ceil(CARDS.length / 2) * (s.cw + 46) + 14 - (t.h - 90));
    const sb = s.sb as HTMLElement;
    Object.assign(sb.style, { left: `${s.sx - s.bh / 2}px`, top: `${s.cy - s.bh / 2}px`, width: `${s.bh}px`, height: `${s.bh}px` });
    const feed = t.ui.querySelector<HTMLElement>('.fold-feed')!;
    Object.assign(feed.style, { left: '0', top: '0', width: `${t.w}px`, height: `${t.h - s.bh - s.m * 2}px`, borderRadius: '22px 22px 0 0' });
  },
  paint(t, c) {
    const s = t.s;
    const gap = 14;
    const x0 = (t.w - (2 * s.cw + gap)) / 2;
    CARDS.forEach((name, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = x0 + col * (s.cw + gap);
      const y = 14 + row * (s.cw + 46) - s.scroll.x;
      if (y > t.h || y + s.cw + 40 < 0) return;
      const blue = (i + row) % 2 === 1;
      c.fillStyle = blue ? C.blue : '#000000';
      c.beginPath();
      c.roundRect(x, y, s.cw, s.cw, 14);
      c.fill();
      if (!blue) {
        c.strokeStyle = 'rgba(245,245,247,0.14)';
        c.stroke();
      }
      c.fillStyle = blue ? 'rgba(245,245,247,0.95)' : C.white;
      if (blue) for (let k = 0; k < 4; k++) c.fillRect(x + s.cw * (0.22 + k * 0.16), y + s.cw * (0.75 - 0.12 * (k + 1)), s.cw * 0.09, s.cw * 0.12 * (k + 1));
      else {
        c.beginPath();
        c.arc(x + s.cw * 0.62, y + s.cw * 0.4, s.cw * 0.24, 0, Math.PI * 2);
        c.fill();
      }
      c.font = font(14, 650);
      c.textAlign = 'left';
      c.textBaseline = 'alphabetic';
      c.fillStyle = C.white;
      c.fillText(name, x + 2, y + s.cw + 20);
      c.font = font(12, 450);
      c.fillStyle = 'rgba(245,245,247,0.6)';
      c.fillText(i % 3 ? 'Studio set' : 'Live take', x + 2, y + s.cw + 36);
    });
  },
  step(t, dt) {
    const s = t.s;
    const m = stepAll(dt, s.scroll, s.open, s.sel);
    if (m) t.repaint();
    // DOM tabs ride the glass: spread along the bar when open, the selected one alone when folded.
    const o = clamp(s.open.x, 0, 1);
    const w = mix(s.bh, s.wOpen, o);
    const tw = s.wOpen / TABS.length;
    const bar = t.ui.querySelector<HTMLElement>('.fold-bar')!;
    Object.assign(bar.style, { left: `${s.x0}px`, top: `${s.cy - s.bh / 2}px`, width: `${w}px`, height: `${s.bh}px` });
    (s.tabs as HTMLElement[]).forEach((b, i) => {
      const openX = tw * (i + 0.5);
      const foldX = s.bh / 2;
      const x = i === s.i ? mix(foldX, openX, o) : openX * o + foldX * (1 - o);
      const a = i === s.i ? 1 : clamp(o * 1.6 - 0.6, 0, 1);
      b.style.transform = `translate3d(${(x - tw / 2).toFixed(1)}px, 0, 0)`;
      b.style.width = `${tw}px`;
      b.style.opacity = a.toFixed(3);
      b.style.visibility = a < 0.02 ? 'hidden' : 'visible';
      b.classList.toggle('only', o < 0.5);
    });
    return m;
  },
  shapes(t) {
    const s = t.s;
    const o = clamp(s.open.x, -0.05, 1.08);
    const w = mix(s.bh, s.wOpen, o);
    const tw = s.wOpen / TABS.length;
    const vel = Math.abs(s.open.v);
    const selX = s.x0 + mix(s.bh / 2, tw * (s.sel.x + 0.5), clamp(o, 0, 1));
    const pressed = s.press && clock.now() - s.press < 160 ? 1 : 0;
    return [
      makeShape('regular', {
        x: s.x0 + w / 2, y: s.cy, w, h: s.bh * (1 - Math.min(0.06, vel * 0.02)), r: s.bh / 2,
        rim: 13, depth: 12, frost: 1.2, fill: 0.04, mag: 1.03, lift: 0.3,
      }),
      makeShape('regular', {
        x: s.sx, y: s.cy, w: s.bh * (1 + 0.06 * pressed), h: s.bh * (1 + 0.06 * pressed), r: s.bh / 2,
        rim: 13, depth: 12, frost: 1.2, fill: 0.04, mag: 1.03, lift: 0.3,
      }),
      makeShape('clear', {
        x: selX, y: s.cy, w: mix(s.bh - 10, tw - 6, clamp(o, 0, 1)), h: s.bh - 10, r: 999, level: 2,
        tint: B, tintAmt: 0.14, mag: 1.08, rim: 9, depth: 10, alpha: 1,
      }),
    ];
  },
  merges(t) {
    // A liquid neck between bar and search button while the bar's end is within reach of it.
    const s = t.s;
    const o = clamp(s.open.x, -0.05, 1.08);
    const gap = s.sx - s.bh / 2 - (s.x0 + mix(s.bh, s.wOpen, o));
    // Smooth-min bridges a gap only below about half its radius: at rest (10 px) the two only
    // lean toward each other; the opening overshoot closes the gap and the neck forms, then lets go.
    const k = clamp(24 - gap, 0, 24);
    return k > 0.5 ? [[0, 1, k]] : [];
  },
};

export const SPECS: Spec[] = [sw, dots, pass, loupe, dock, slide, badge, wave, reorder, level, fold];
