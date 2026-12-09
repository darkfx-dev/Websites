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
      const bend = measureBend(sc, sh, sc.shapes.filter((o, j) => j !== idx && o.level >= sh.level));
      const on = sc.read({ glass: true });
      const off = sc.read({ glass: false });
      const ref = sc.read({ glass: true, disp: false });
      const rows: number[] = [];
      const cols: number[] = [];
      for (let k = -0.48; k <= 0.481; k += 0.02) {
        rows.push(sh.y + k * sh.h);
        cols.push(sh.x + k * sh.w);
      }
      const fr = measureFringeImage(on, sh, rows, cols, ref);
      const others = sc.shapes.filter((_, j) => j !== idx);
      const halo = measureHalo(on, off, sh, others);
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
    read(id: string, glass = true, debug = 0, rect?: { x: number; y: number; w: number; h: number }) {
      const st = stages.find((s) => s.id === id)!;
      st.flush();
      return st.scene!.read({ glass, debug, rect });
    },
    /** Where a stage pixel sampled from (debug pass): displacement in CSS px at (x, y). */
    sampledAt(id: string, x: number, y: number) {
      const st = stages.find((s) => s.id === id)!;
      st.flush();
      const out: number[] = [];
      for (const mode of [1, 2]) {
        const img = st.scene!.read({ debug: mode });
        const i = Math.round(x * img.dpr);
        const j = Math.round(y * img.dpr);
        const k = (j * img.w + i) * 4;
        const v = img.data[k + 2] > 250 ? img.data[k] * 16 + (img.data[k + 1] / 255) * 16 - 8 : NaN;
        out.push(v);
      }
      return { sx: out[0], sy: out[1], dx: out[0] - x, dy: out[1] - y };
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
    /**
     * Worst-case contrast of text of colour `rgba` (0-255, alpha 0-1) against the rendered,
     * bent background inside `rect` (stage CSS px). `blank` removes texture unit 0 or 1 first, so
     * text the glass draws itself is not counted as its own background.
     */
    textContrast(id: string, rect: { x: number; y: number; w: number; h: number }, rgba: [number, number, number, number], blank = -1) {
      const st = stages.find((s) => s.id === id);
      if (!st || !st.scene) return { error: 'no scene' };
      st.flush();
      const sc = st.scene;
      const keep = blank >= 0 ? sc.texSrc[blank] : null;
      // With the text drawn by the glass itself, find its ink (frame with text minus frame
      // without) and judge only the background within 2 px of a glyph: a label's line box can
      // reach over a rim highlight that no letter touches.
      const withText = blank === 0 || blank === 1 ? sc.read({ glass: true, rect }) : null;
      if (blank === 0 || blank === 1) sc.setTexture(blank, null);
      const img = sc.read({ glass: true, rect });
      if (blank === 0 || blank === 1) sc.setTexture(blank, keep);
      sc.invalidate();
      const lin = (c: number) => {
        const v = c / 255;
        return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
      };
      const L = (r: number, g: number, b: number) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
      const ratios: number[] = [];
      const [tr, tg, tb, ta] = rgba;
      let near: Uint8Array | null = null;
      if (withText) {
        const W = img.w;
        const H = img.h;
        const ink = new Uint8Array(W * H);
        let any = false;
        for (let i = 0; i < W * H; i++) {
          const k = i * 4;
          const d = Math.abs(withText.data[k] - img.data[k]) + Math.abs(withText.data[k + 1] - img.data[k + 1]) + Math.abs(withText.data[k + 2] - img.data[k + 2]);
          if (d > 24) (ink[i] = 1), (any = true);
        }
        if (any) {
          const r = Math.max(1, Math.round(2 * img.dpr));
          near = new Uint8Array(W * H);
          for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
              if (!ink[y * W + x]) continue;
              for (let j = Math.max(0, y - r); j <= Math.min(H - 1, y + r); j++)
                for (let i = Math.max(0, x - r); i <= Math.min(W - 1, x + r); i++) near[j * W + i] = 1;
            }
        }
      }
      for (let k = 0; k < img.data.length; k += 4) {
        if (near && !near[k >> 2]) continue;
        const br = img.data[k];
        const bg = img.data[k + 1];
        const bb = img.data[k + 2];
        const Lt = L(ta * tr + (1 - ta) * br, ta * tg + (1 - ta) * bg, ta * tb + (1 - ta) * bb);
        const Lb = L(br, bg, bb);
        ratios.push((Math.max(Lt, Lb) + 0.05) / (Math.min(Lt, Lb) + 0.05));
      }
      ratios.sort((a, b) => a - b);
      const q = (p: number) => ratios[Math.min(ratios.length - 1, Math.floor(ratios.length * p))];
      return { min: +q(0).toFixed(2), p1: +q(0.01).toFixed(2), median: +q(0.5).toFixed(2), n: ratios.length };
    },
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
