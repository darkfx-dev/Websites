import { bayT } from './layout.js';
import { stationT } from './world/shaft.js';
import { contact, projects, stations } from './content.js';
import { clamp, inv, smooth } from './util.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };

export function buildDom(flat) {
  const cards = document.getElementById('cards'), steps = document.getElementById('steps');
  projects.forEach((p, i) => {
    const c = h('article', 'panel card glass'); c.dataset.win = `${bayT(i) - 0.05},${bayT(i) + 0.05}`; c.dataset.glass = 'card';
    c.innerHTML = `${flat ? `<img src="./stills/${p.id}.webp" width="640" height="640" alt="${p.name}: 3D model">` : ''}<p class="n">${i + 1}</p><h3>${p.name}</h3><p class="kind">${p.kind}</p><p class="txt">${p.text}</p><ul>${p.made.map((m) => `<li>${m}</li>`).join('')}</ul>${p.url ? `<a class="clay" href="${p.url}" target="_blank" rel="noopener">Open ${p.name}</a>` : ''}`;
    cards.append(c);
  });
  stations.forEach((s, i) => {
    const c = h('article', 'panel step glass', `<h3>${s.light} <b>${s.bold}</b></h3><p>${s.text}</p>`); c.dataset.win = `${stationT(i) - 0.066},${stationT(i) + 0.066}`; c.dataset.glass = 'step'; steps.append(c);
  });
  const w = document.getElementById('ways');
  if (contact.email) w.append(h('a', 'clay', 'Send an email')), (w.lastChild.href = `mailto:${contact.email}`);
  const gh = h('a', contact.email ? 'clay white' : 'clay', contact.githubLabel); gh.href = contact.github; gh.target = '_blank'; gh.rel = 'noopener'; w.append(gh);
}

export function createUI(ctx) {
  const panels = [...document.querySelectorAll('.panel')].map((el) => {
    const [a, b] = el.dataset.win.split(',').map(Number), tone = el.closest('.stage').classList.contains('blue') ? 'blue' : el.closest('.stage').classList.contains('dark') ? 'dark' : 'light';
    return { el, a, b, glass: el.dataset.glass, tone, alpha: 0, mid: el.matches('.card,.step,.call'), out: b > 8 ? 9 : b, radius: 36 };
  });
  const nav = document.querySelector('.nav'), links = [...nav.querySelectorAll('nav a')], dial = document.querySelector('.dial'), ticks = dial.querySelector('.ticks'), num = dial.querySelector('span');
  let s = '';
  for (let i = 0; i < 60; i++) { const a = (i / 60) * Math.PI * 2, l = i % 10 === 0, r = l ? 42 : i % 5 ? 49 : 46; s += `<line class="${l ? 'l' : ''}" x1="${60 + Math.sin(a) * (l ? 49 : r)}" y1="${60 - Math.cos(a) * (l ? 49 : r)}" x2="${60 + Math.sin(a) * 54}" y2="${60 - Math.cos(a) * 54}"/>`; }
  for (let i = 0; i < 6; i++) s += `<text transform="rotate(${i * 60} 60 60)" x="60" y="22.5">${i * 10}</text>`;
  ticks.innerHTML = s;
  document.querySelectorAll('[data-go]').forEach((e) => e.addEventListener('click', (ev) => { ev.preventDefault(); ctx.sound.pop(); ctx.go(e.dataset.go); }));
  const snd = document.querySelector('.snd'); snd.addEventListener('click', () => snd.setAttribute('aria-pressed', ctx.sound.toggle()));

  const grav = document.getElementById('grav'), out = document.querySelector('.grav output');
  const name = (v) => (v < -0.04 ? 'Falling up' : v < 0.06 ? 'None' : v < 0.3 ? 'Moon' : v < 0.7 ? 'Mars' : v < 1.3 ? 'Earth' : 'Jupiter');
  grav.addEventListener('input', () => { ctx.pit.gravity(+grav.value); out.textContent = name(+grav.value); });
  document.querySelectorAll('[data-pit]').forEach((b) => b.addEventListener('click', () => {
    ctx.sound.pop(); const k = b.dataset.pit;
    if (k === 'lights') { const lit = ctx.pit.lights(); b.setAttribute('aria-pressed', !lit); b.textContent = lit ? 'Lights off' : 'Lights on'; document.body.classList.toggle('night', !lit); } else ctx.pit[k]();
  }));

  // The combination dial scrubs the whole page.
  let da = null; const ang = (e) => { const r = dial.getBoundingClientRect(); return Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2); };
  dial.addEventListener('pointerdown', (e) => { da = ang(e); dial.setPointerCapture(e.pointerId); ctx.sound.unlock(); });
  dial.addEventListener('pointermove', (e) => { if (da === null) return; const a = ang(e); let d = a - da; if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; da = a; ctx.scrub(d / (Math.PI * 2 * 2.5)); });
  for (const n of ['pointerup', 'pointercancel']) dial.addEventListener(n, () => { da = null; });
  dial.addEventListener('keydown', (e) => { const k = { ArrowRight: 0.01, ArrowUp: 0.01, ArrowLeft: -0.01, ArrowDown: -0.01, PageDown: 0.05, PageUp: -0.05 }[e.key]; if (k) { e.preventDefault(); ctx.scrub(k); } });

  let lastTick = 0, cur = -1, dark = null;
  const panes = [{ el: nav, alpha: 1, tone: 'light', tint: 0.34, blur: 5, radius: 30 }];
  return {
    panes,
    update(t, p) {
      const night = ctx.nightK ?? 0;
      panes.length = 1;
      for (const v of panels) {
        const f = v.b - v.a > 0.2 ? 0.035 : 0.022, a = smooth(clamp(inv(v.a, v.a + f, t))) * (v.out > 8 ? 1 : 1 - smooth(inv(v.b - f, v.b, t)));
        if (a !== v.alpha) {
          v.alpha = a; const y = (t < (v.a + v.b) / 2 ? 1 - a : a - 1) * 34;
          v.el.style.opacity = a; v.el.style.visibility = a > 0.01 ? 'visible' : 'hidden';
          const base = v.mid && !ctx.portrait1 ? 'translateY(-50%) ' : '';
          v.el.style.transform = `${base}translateY(${y.toFixed(1)}px)`;
        }
        if (v.glass && a > 0.01) panes.push({ el: v.el, alpha: a, tone: v.tone === 'light' && night > 0.5 ? 'dark' : v.tone, tint: v.tone === 'light' ? (night > 0.5 ? 0.5 : 0.55) : v.tone === 'blue' ? 0.58 : 0.52, blur: 13, radius: ctx.portrait1 ? 30 : 36 });
      }
      const d = (t > 0.66 && t < 3.02) || t > 3.86 || (night > 0.5 && t >= 3.0);
      if (d !== dark) { dark = d; nav.classList.toggle('d', d); document.querySelector('meta[name=theme-color]').content = d ? '#0a0b10' : '#e6eaf1'; }
      panes[0].tone = d ? (t > 2 && t < 3 ? 'blue' : 'dark') : 'light'; panes[0].tint = d ? 0.42 : 0.42;
      const c = t < 0.96 ? -1 : t < 2.05 ? 0 : t < 3.02 ? 1 : t < 4 ? 2 : 3;
      if (c !== cur) { cur = c; links.forEach((l, i) => l.setAttribute('aria-current', i === c)); }
      const rot = -p * 360 * 2.5; ticks.setAttribute('transform', `rotate(${rot.toFixed(2)} 60 60)`);
      const n = Math.round(p * 100); if (num.textContent !== String(n)) { num.textContent = n; dial.setAttribute('aria-valuenow', n); }
      if (Math.abs(rot - lastTick) > 6) { lastTick = rot; ctx.sound.tick(); }
    },
  };
}
