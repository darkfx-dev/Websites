import { bayT, stationT } from './timing.js';
import { contact, projects, stations } from './content.js';

const h = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const arrow = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d < 0 ? 'M14.5 5.5 8 12l6.5 6.5' : 'M9.5 5.5 16 12l-6.5 6.5'}"/></svg>`;
const pager = (what) => `<div class="pager"><button type="button" data-step="-1" aria-label="Previous ${what}">${arrow(-1)}</button><button type="button" data-step="1" aria-label="Next ${what}">${arrow(1)}</button></div>`;
const seg = (i, n) => `<div class="seg" aria-hidden="true">${Array.from({ length: n }, (_, k) => `<i${k <= i ? ' class="on"' : ''}></i>`).join('')}</div>`;

// Every word of a heading gets its own little window to rise through.
function split(el) {
  let i = 0;
  const walk = (n) => [...n.childNodes].forEach((c) => {
    if (c.nodeType === 3) {
      const f = document.createDocumentFragment();
      c.data.split(/(\s+)/).forEach((w) => { if (!w) return; if (!w.trim()) { f.append(' '); return; } const o = h('span', 'w'), s = h('span'); s.textContent = w; s.style.setProperty('--i', i++); o.append(s); f.append(o); });
      c.replaceWith(f);
    } else if (c.nodeType === 1 && !c.classList.contains('w')) walk(c);
  });
  walk(el);
}

export function clearDom() { for (const id of ['cards', 'steps', 'ways']) document.getElementById(id).textContent = ''; }

export function buildDom(flat) {
  const cards = document.getElementById('cards'), steps = document.getElementById('steps');
  projects.forEach((p, i) => {
    const c = h('article', 'panel card glass'); c.dataset.win = `${bayT(i) - 0.056},${bayT(i) + 0.056}`; c.dataset.glass = 'card'; c.dataset.solid = '';
    c.innerHTML = `${flat ? `<img src="./stills/${p.id}.webp" width="640" height="640" loading="lazy" alt="${p.name}: 3D model">` : seg(i, projects.length)}<p class="n">${i + 1}</p><div class="ttl"><h3>${p.name}</h3><p class="kind">${p.kind}</p></div>${flat ? '' : pager('project')}<p class="txt">${p.text}</p><ul>${p.made.map((m) => `<li>${m}</li>`).join('')}</ul>${p.url ? `<a class="clay" href="${p.url}" target="_blank" rel="noopener">Open ${p.name}</a>` : ''}`;
    cards.append(c);
  });
  stations.forEach((s, i) => {
    const c = h('article', 'panel step glass', `${flat ? '' : seg(i, stations.length)}<p class="n">${i + 1}</p><h3 class="ttl">${s.light} <b>${s.bold}</b></h3>${flat ? '' : pager('step')}<p class="txt">${s.text}</p>`); c.dataset.win = `${stationT(i) - 0.07},${stationT(i) + 0.07}`; c.dataset.glass = 'step'; c.dataset.solid = ''; steps.append(c);
  });
  const w = document.getElementById('ways');
  if (contact.email) { const m = h('a', 'clay', 'Send an email'); m.href = `mailto:${contact.email}`; w.append(m); }
  const gh = h('a', contact.email ? 'clay white' : 'clay', contact.githubLabel); gh.href = contact.github; gh.target = '_blank'; gh.rel = 'noopener'; w.append(gh);
  if (!flat) document.querySelectorAll('.panel h1, .panel h2, .panel h3').forEach(split);
}
