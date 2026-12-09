// Shared page boot: fonts, styles, quality detection, the clock, the reduced-transparency
// toggle, and test hooks for the capture harness.

import '@fontsource-variable/inter';
import '../styles/base.css';
import { detectQuality, quality } from '../glass/quality';
import { startLoop, advance, renderNow, clock, recentFrames, percentile, stats } from './clock';
import { prefs, setSolid, onPrefs } from './prefs';
import { stages } from '../glass/stage';

export function boot(): void {
  detectQuality();
  startLoop();
  if (clock.frozen) document.documentElement.setAttribute('data-test', '');
  wireSolidToggle();
  (window as unknown as Record<string, unknown>).__glass = {
    advance,
    renderNow,
    clock,
    stats,
    stages,
    quality,
    prefs,
    recentFrames,
    percentile,
    flush: () => stages.forEach((s) => s.flush()),
    stage: (id: string) => stages.find((s) => s.id === id),
  };
}

function wireSolidToggle(): void {
  const btn = document.querySelector<HTMLButtonElement>('[data-solid-toggle]');
  if (!btn) return;
  const sync = () => btn.setAttribute('aria-checked', String(prefs.solid));
  btn.addEventListener('click', () => setSolid(!prefs.solidManual));
  onPrefs(sync);
  sync();
}
