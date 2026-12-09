// Shared page boot: fonts, styles, quality detection, the clock, the reduced-transparency
// toggle, and test hooks for the capture harness.

import '@fontsource-variable/inter';
import '../styles/base.css';
import { detectQuality, quality } from '../glass/quality';
import { startLoop, advance, renderNow, clock, recentFrames, percentile, stats } from './clock';
import { prefs, setSolid, onPrefs } from './prefs';
import { stages } from '../glass/stage';
import { measureBend, measureFringeImage, measureHalo, measureHighlight, paletteAudit, contrast, lumaAt, sdRoundBox } from '../glass/measure';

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
    measureShape(id: string, idx: number) {
      const st = stages.find((s) => s.id === id);
      if (!st || !st.scene) return { error: 'no scene' };
      st.flush();
      const sc = st.scene;
      // Measure the shape as drawn but without squash and stretch, so the round-box
      // metrics below sample the true boundary. Restored on the next frame.
      const saved = sc.shapes[idx].stretch;
      sc.shapes[idx].stretch = 0;
      const sh = { ...sc.shapes[idx] };
      const bend = measureBend(sc, sh);
      const on = sc.read({ glass: true });
      const off = sc.read({ glass: false });
      const rows: number[] = [];
      const cols: number[] = [];
      for (let k = -0.48; k <= 0.481; k += 0.02) {
        rows.push(sh.y + k * sh.h);
        cols.push(sh.x + k * sh.w);
      }
      const fr = measureFringeImage(on, sh, rows, cols);
      const halo = measureHalo(on, off, sh);
      const L = Math.atan2(sc.light.y, sc.light.x) + sh.hlOff;
      const hl = measureHighlight(on, sh, [Math.cos(L), Math.sin(L)]);
      sc.shapes[idx].stretch = saved;
      const r2 = (n: number) => Math.round(n * 100) / 100;
      return {
        shape: { x: r2(sh.x), y: r2(sh.y), w: r2(sh.w), h: r2(sh.h), rim: sh.rim, depth: sh.depth, mag: sh.mag },
        bending: { rimShiftMax: r2(bend.rimShiftMax), rimShiftAt2px: r2(bend.rimShiftAt2px), middleWarpMax: r2(bend.middleWarpMax) },
        rainbow: { geomRim: r2(bend.fringeGeomRim), geomMiddle: r2(bend.fringeGeomMiddle), bandRim: r2(fr.rim), bandMiddle: r2(fr.middle), bands: fr.samples },
        halo: { maxBrighten: r2(halo.maxBrighten), maxDarken: r2(halo.maxDarken) },
        highlight: { lit: r2(hl.lit), opposite: r2(hl.opposite) },
      };
    },
    read(id: string, glass = true) {
      const st = stages.find((s) => s.id === id)!;
      st.flush();
      return st.scene!.read({ glass });
    },
    /** Palette audit of a stage's GL frame; rims (where the rainbow is allowed) are excluded. */
    auditStage(id: string) {
      const st = stages.find((s) => s.id === id);
      if (!st || !st.scene) return { error: 'no scene' };
      st.flush();
      const sc = st.scene;
      const img = sc.read({ glass: true });
      const shapes = sc.shapes.slice();
      const r = paletteAudit(img, (x, y) =>
        shapes.some((s) => {
          const t = -sdRoundBox(x, y, s);
          const pad = s.w * (s.stretch || 0) * 0.6 + 3;
          return t > -pad && t < Math.min(s.rim, s.r, s.w / 2, s.h / 2) + pad;
        }),
      );
      return r;
    },
    paletteAudit,
    contrast,
    lumaAt,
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
