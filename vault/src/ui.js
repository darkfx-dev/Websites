import { bayT, stationT } from './timing.js';
import { clamp } from './util.js';

const HALF = { card: 0.0715, step: 0.0935 };

export function createUI(ctx) {
  const $ = (s) => document.querySelector(s), $$ = (s) => [...document.querySelectorAll(s)];
  const nth = { card: 0, step: 0 };
  const panels = $$('.panel').map((el) => {
    const stage = el.closest('.stage').classList, glass = el.dataset.glass, i = glass in nth ? nth[glass]++ : -1, [a, b] = el.dataset.win.split(',').map(Number);
    return { el, glass, i, kind: glass ?? el.dataset.kind, wide: [a, b], a, b, on: false, s: 0, v: 0, tone: stage.contains('blue') ? 'blue' : stage.contains('dark') ? 'dark' : 'light', pane: { x: 0, y: 0, w: 0, h: 0, alpha: 0, scale: 1, tone: 'light', tint: 0.5, blur: 13, radius: 36 } };
  });
  const nav = $('.nav'), logo = $('.logo'), snd = $('.snd'), dock = $('.dock'), links = $$('.nav nav a'), tabs = [...dock.querySelectorAll('a')], dial = $('.dial'), ticks = dial.querySelector('.ticks'), num = dial.querySelector('span'), theme = $('meta[name=theme-color]');
  const bar = () => ({ x: 0, y: 0, w: 0, h: 0, alpha: 0, scale: 1, tone: 'light', tint: 0.42, blur: 5, radius: 30 }), bars = [bar(), bar(), bar()];
  let barCount = 1;

  let s = '';
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, l = i % 10 === 0, r = l ? 49 : i % 5 ? 49 : 46; s += `<line class="${l ? 'l' : ''}" x1="${60 + Math.sin(a) * r}" y1="${60 - Math.cos(a) * r}" x2="${60 + Math.sin(a) * 54}" y2="${60 - Math.cos(a) * 54}"/>`; }
  for (let i = 0; i < 6; i++) s += `<text transform="rotate(${i * 60} 60 60)" x="60" y="22.5">${i * 10}</text>`;
  ticks.innerHTML = s;

  $$('[data-go]').forEach((e) => e.addEventListener('click', (ev) => { ev.preventDefault(); ctx.sound.pop(); ctx.go(e.dataset.go); }));
  snd.addEventListener('click', () => snd.setAttribute('aria-pressed', ctx.sound.toggle()));

  // Previous / next, by button or by swiping the sheet sideways.
  const hop = (kind, i, d) => {
    const at = kind === 'card' ? bayT : stationT, n = kind === 'card' ? 6 : 4, j = i + d; ctx.sound.pop(0.6);
    if (j < 0) ctx.go(kind === 'card' ? 'work' : 'process'); else if (j >= n) ctx.go(kind === 'card' ? 'process' : 'pit'); else ctx.glide(at(j));
  };
  for (const p of panels) {
    if (p.i < 0) continue;
    p.el.querySelectorAll('[data-step]').forEach((b) => b.addEventListener('click', () => hop(p.kind, p.i, +b.dataset.step)));
    let x0 = null, y0 = 0; // the hop waits a tick: Lenis stops every running scroll on touchend
    p.el.addEventListener('touchstart', (e) => { x0 = e.touches.length === 1 ? e.touches[0].clientX : null; y0 = e.touches[0].clientY; }, { passive: true });
    p.el.addEventListener('touchend', (e) => { if (x0 === null) return; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null; if (Math.abs(dx) > 44 && Math.abs(dx) > Math.abs(dy) * 1.6) setTimeout(hop, 0, p.kind, p.i, dx < 0 ? 1 : -1); }, { passive: true });
  }

  const grav = $('#grav'), out = $('.grav output');
  const name = (v) => (v < -0.04 ? 'Falling up' : v < 0.06 ? 'None' : v < 0.3 ? 'Moon' : v < 0.7 ? 'Mars' : v < 1.3 ? 'Earth' : 'Jupiter');
  grav.addEventListener('input', () => { ctx.pit?.gravity(+grav.value); out.textContent = name(+grav.value); });
  $$('[data-pit]').forEach((b) => b.addEventListener('click', () => {
    if (!ctx.pit) return; ctx.sound.pop(); const k = b.dataset.pit;
    if (k === 'lights') { const lit = ctx.pit.lights(); b.setAttribute('aria-pressed', !lit); b.textContent = lit ? 'Lights off' : 'Lights on'; document.body.classList.toggle('night', !lit); } else ctx.pit[k]();
  }));

  // The combination dial scrubs the whole page.
  let da = null; const ang = (e) => { const r = dial.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  dial.addEventListener('pointerdown', (e) => { da = ang(e); dial.setPointerCapture(e.pointerId); ctx.sound.unlock(); });
  dial.addEventListener('pointermove', (e) => { if (da === null) return; const a = ang(e); let d = a - da; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; da = a; ctx.scrub(d / (Math.PI * 2 * 2.5)); });
  for (const n of ['pointerup', 'pointercancel']) dial.addEventListener(n, () => { da = null; });
  dial.addEventListener('keydown', (e) => { const k = { ArrowRight: 0.01, ArrowUp: 0.01, ArrowLeft: -0.01, ArrowDown: -0.01, PageDown: 0.05, PageUp: -0.05 }[e.key]; if (k) { e.preventDefault(); ctx.scrub(k); } });

  const spring = (o, to, dt, k = 150, c = 17) => { for (let h = Math.min(dt, 0.05); h > 0; h -= 1 / 90) { const d = Math.min(h, 1 / 90); o.v += ((to - o.s) * k - o.v * c) * d; o.s += o.v * d; } };
  const box = (o, el, dx = 0, dy = 0) => { o.x = el.offsetLeft + dx; o.y = el.offsetTop + dy; o.w = el.offsetWidth; o.h = el.offsetHeight; };
  let lastTick = 0, cur = null, dark = null, lastT = 0, dir = 1;
  const panes = [], navState = { s: 0, v: 0 };

  return {
    panes,
    // Everything the shader needs to know about the page is read here, once per layout, never per frame.
    measure() {
      const P = ctx.portrait1;
      for (const kind of ['card', 'step']) { // sheets of one kind share one height, so nothing jumps when the text changes
        const set = panels.filter((p) => p.kind === kind); set.forEach((p) => { p.el.style.minHeight = ''; });
        if (P) { const h = Math.max(...set.map((p) => p.el.offsetHeight)); set.forEach((p) => { p.el.style.minHeight = `${h}px`; }); }
      }
      for (const p of panels) {
        // on phones the sheet stays put from one box to the next and only its content changes
        const c = p.kind === 'card' ? bayT(p.i) : p.kind === 'step' ? stationT(p.i) : 0, h = HALF[p.kind];
        [p.a, p.b] = P && h ? [c - h, c + h + (p.kind === 'card' && p.i === 5 ? -0.012 : 0)] : P && p.kind === 'head' ? (p.wide[0] < 2 ? [0.975, bayT(0) - HALF.card] : [2.07, stationT(0) - HALF.step]) : p.wide;
        if (p.glass) { box(p.pane, p.el); p.pane.radius = parseFloat(getComputedStyle(p.el).borderTopLeftRadius) || 30; }
      }
      if (P) { barCount = 3; box(bars[0], logo, nav.offsetLeft, nav.offsetTop); box(bars[1], snd, nav.offsetLeft, nav.offsetTop); box(bars[2], dock); bars.forEach((b) => { b.radius = b.h / 2; }); bars[2].radius = parseFloat(getComputedStyle(dock).borderTopLeftRadius); } else { barCount = 1; box(bars[0], nav); bars[0].radius = bars[0].h / 2; }
    },
    // The empty part of an upright screen while a given kind of sheet is up: [top, bottom].
    free(kind) {
      const top = nav.offsetTop + nav.offsetHeight + 12, set = panels.filter((p) => p.kind === kind);
      return [top, (set.length ? Math.min(...set.map((p) => p.el.offsetTop)) : dock.offsetTop) - 14];
    },
    update(t, p, dt) {
      const night = ctx.nightK ?? 0, P = ctx.portrait1, shown = ctx.ready && ctx.cover < 0.5;
      if (Math.abs(t - lastT) > 1e-4) { dir = t > lastT ? 1 : -1; lastT = t; }
      panes.length = 0;
      spring(navState, ctx.ready && ctx.intro > 0.55 ? 1 : 0, dt);
      for (let i = 0; i < barCount; i++) { const b = bars[i]; b.alpha = clamp(navState.s * 1.3); b.scale = 0.86 + 0.14 * navState.s; panes.push(b); }
      for (const v of panels) {
        const on = shown && t >= v.a && t < v.b && (v.kind !== 'hero' || ctx.intro > 0.7);
        if (on !== v.on) { v.on = on; v.el.style.setProperty('--dir', dir); v.el.classList.toggle('in', on); }
        if (!v.glass) continue;
        if (on || v.s > 0.004) {
          if (on) spring(v, 1, dt); else { v.v = 0; v.s *= Math.exp(-13 * Math.min(dt, 0.05)); }
          const n = v.pane, light = v.tone === 'light'; n.alpha = clamp(v.s * 1.25); n.scale = P ? 1 : 0.93 + 0.07 * v.s;
          n.tone = light && night > 0.5 ? 'dark' : v.tone; n.tint = light ? 0.55 : v.tone === 'blue' ? 0.84 : 0.62; if (panes.length < 7) panes.push(n);
        } else v.s = 0;
      }
      const d = ctx.cover > 0.6 && ctx.coverDark !== undefined ? ctx.coverDark : (t > 0.66 && t < 3.02) || t > 3.86 || (night > 0.5 && t >= 3.0);
      if (d !== dark) { dark = d; nav.classList.toggle('d', d); dock.classList.toggle('d', d); theme.content = d ? '#0a0b10' : '#e6eaf1'; }
      for (const b of bars) { b.tone = d ? (t > 2 && t < 3 ? 'blue' : 'dark') : 'light'; b.tint = d ? (P ? 0.84 : t > 2 && t < 3 ? 0.8 : 0.6) : P ? 0.5 : 0.42; b.blur = P ? 9 : 5; }
      const c = ctx.heading !== undefined ? ctx.heading - 1 : t < 0.96 ? -1 : t < 2.05 ? 0 : t < 3.02 ? 1 : t < 4 ? 2 : 3;
      if (c !== cur) { cur = c; links.forEach((l, i) => l.setAttribute('aria-current', i === c)); tabs.forEach((l, i) => l.setAttribute('aria-current', i === c + 1)); dock.style.setProperty('--at', c + 1); }
      const rot = -p * 900; if (!P) ticks.style.transform = `rotate(${rot.toFixed(2)}deg)`;
      const n = Math.round(p * 100); if (num.textContent !== String(n)) { num.textContent = n; dial.setAttribute('aria-valuenow', n); }
      if (Math.abs(rot - lastTick) > 6) { lastTick = rot; ctx.sound.tick(); }
    },
  };
}
