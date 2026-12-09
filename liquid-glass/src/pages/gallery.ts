import { boot } from '../core/boot';
import '../styles/gallery.css';
import { mountTile } from '../gallery/tile';
import { SPECS } from '../gallery/specs';

boot();
const grid = document.querySelector<HTMLElement>('.gal-grid')!;
for (const spec of SPECS) {
  const sec = document.createElement('section');
  sec.className = 'tile';
  sec.id = `g-${spec.id}`;
  sec.setAttribute('aria-labelledby', `h-${spec.id}`);
  sec.innerHTML = `
    <div class="tile-top"><h2 id="h-${spec.id}"></h2>${spec.original ? '<span class="tile-tag">Original</span>' : ''}</div>
    <div class="stage tile-stage" data-stage="g-${spec.id}"><div class="world"></div><div class="ui"></div></div>
    <p class="tile-how"></p>
    <p class="tile-int"><strong>If interrupted:</strong> <span></span></p>`;
  sec.querySelector('h2')!.textContent = spec.title;
  sec.querySelector('.tile-how')!.textContent = spec.how;
  sec.querySelector('.tile-int span')!.textContent = spec.interrupt;
  grid.appendChild(sec);
  mountTile(sec.querySelector<HTMLElement>('.tile-stage')!, spec);
}
