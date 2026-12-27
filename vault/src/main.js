import { buildDom } from './ui.js';
import { reduced } from './util.js';

const q = new URLSearchParams(location.search);
const canGL = (() => { try { return !!document.createElement('canvas').getContext('webgl2'); } catch { return false; } })();
const $ = (s) => document.querySelector(s);

// The still page promises nothing it can't do, so a few lines change with it.
const stillCopy = {
  '.hero p': '3D sites and interactive front ends. This is the still version. The full one is a vault you scroll through.',
  '#work .head p': 'What is inside each deposit box, one picture at a time.',
};
let undo = null;

function goFlat(note) {
  const off = new AbortController(), was = {};
  document.documentElement.classList.remove('lenis');
  document.body.classList.add('flat'); $('#loader').classList.add('done');
  for (const [s, t] of Object.entries(stillCopy)) { was[s] = $(s).textContent; $(s).textContent = t; }
  const n = $('#flat-note'); $('main').before(n); n.hidden = !note;
  n.querySelector('button').addEventListener('click', () => { undo(); start3d(); }, { signal: off.signal });
  const im = new Image(1600, 900); im.src = './stills/door.webp'; im.className = 'hero-still';
  im.alt = 'A vault door in a white wall with a blue wheel and a clay hand holding a marble'; $('#door .stage').append(im);
  document.querySelectorAll('[data-go]').forEach((e) => e.addEventListener('click', (ev) => {
    ev.preventDefault(); const k = e.dataset.go; document.getElementById(k === '0' ? 'door' : k === 'open' ? 'work' : k).scrollIntoView();
  }, { signal: off.signal }));
  undo = () => {
    off.abort(); im.remove(); n.hidden = true; document.body.classList.remove('flat'); scrollTo(0, 0);
    for (const s in was) $(s).textContent = was[s];
    $('#loader').classList.remove('done'); empty();
  };
}

const empty = () => ['cards', 'steps', 'ways'].forEach((id) => { document.getElementById(id).textContent = ''; });

function start3d() {
  buildDom(false);
  import('./app.js').then((m) => m.start(q)).catch((e) => { console.error(e); empty(); buildDom(true); goFlat(false); });
}

if (q.has('flat') || !canGL || (reduced && !q.has('motion'))) { buildDom(true); goFlat(canGL && reduced); }
else start3d();
