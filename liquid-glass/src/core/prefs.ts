// User preferences that change how the glass behaves:
// reduced motion (springs become 120 ms fades, no drift, no animated fringe)
// reduced transparency (everything drops to the solid surface), OS setting or manual toggle.

type Listener = () => void;
const listeners = new Set<Listener>();

const mqMotion = matchMedia('(prefers-reduced-motion: reduce)');
const mqTransp = matchMedia('(prefers-reduced-transparency: reduce)');
const stored = (() => {
  try {
    return localStorage.getItem('rs-solid') === '1';
  } catch {
    return false;
  }
})();
const params = new URLSearchParams(location.search);

export const prefs = {
  reducedMotion: mqMotion.matches || params.get('motion') === 'reduce',
  reducedTransparencyOS: mqTransp.matches,
  solidManual: stored || params.get('solid') === '1',
  get solid(): boolean {
    return this.reducedTransparencyOS || this.solidManual;
  },
};

function emit(): void {
  document.documentElement.toggleAttribute('data-reduced-motion', prefs.reducedMotion);
  for (const l of listeners) l();
}

mqMotion.addEventListener('change', () => {
  prefs.reducedMotion = mqMotion.matches;
  emit();
});
mqTransp.addEventListener('change', () => {
  prefs.reducedTransparencyOS = mqTransp.matches;
  emit();
});

export function setSolid(on: boolean): void {
  prefs.solidManual = on;
  try {
    localStorage.setItem('rs-solid', on ? '1' : '0');
  } catch {
    /* private mode */
  }
  emit();
}

export function onPrefs(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

document.documentElement.toggleAttribute('data-reduced-motion', prefs.reducedMotion);

// Screen reader announcements.
let live: HTMLElement | null = null;
export function announce(text: string): void {
  if (!live) {
    live = document.createElement('div');
    live.className = 'sr-only';
    live.setAttribute('aria-live', 'polite');
    live.setAttribute('role', 'status');
    document.body.appendChild(live);
  }
  live.textContent = '';
  // Next tick so repeated identical messages are still announced.
  setTimeout(() => {
    if (live) live.textContent = text;
  }, 30);
}
