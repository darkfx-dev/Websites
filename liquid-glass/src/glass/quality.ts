// Quality ladder. Decided by testing what actually renders, never by browser name.
//   1  refract+   WebGL refraction of page-owned content, per-channel dispersion (rainbow rim)
//   2  refract    same refraction, single sample, no dispersion, lower pixel density
//   3  frost      CSS backdrop blur with a painted rim and highlight
//   4  solid      dark surface with a thin light border (also: reduced transparency)
// If sustained frame time slips: rainbow off first, then pixel density, then one level down.

import { GlassScene, makeShape } from './scene';
import { prefs, onPrefs } from '../core/prefs';
import { clock, stats } from '../core/clock';

export type Level = 1 | 2 | 3 | 4;

type Listener = () => void;
const listeners = new Set<Listener>();
const params = new URLSearchParams(location.search);
const pinned = params.get('quality');

export const quality = {
  level: 3 as Level,
  detected: 3 as Level,
  dispersion: true,
  dprCap: 2,
  webgl2: false,
  probe: { ok: false, bend: 0, fringe: 0, reason: '' },
  history: [] as string[],
};

const PROBE_GLSL = `
vec3 sceneBackdrop(vec2 p) {
  float s = step(0.5, fract(p.x / 6.0));
  return vec3(s);
}
vec4 sceneInner(vec2 p, float level, float tag) { return vec4(0.0); }
vec4 sceneOverlay(vec2 p, float level, float dNext) { return vec4(0.0); }
`;

/** Render a striped backdrop through a probe lens and check bending and fringing in the pixels. */
function probeGL(): typeof quality.probe & { webgl2: boolean } {
  const c = document.createElement('canvas');
  try {
    const scene = new GlassScene(c, PROBE_GLSL, { maxShapes: 1, dprCap: 1 });
    scene.resize(96, 48, 1);
    scene.shapes = [makeShape('clear', { x: 48, y: 24, w: 80, h: 36, r: 18, depth: 12, rim: 12, disp: 1.2, hl: 0, shadow: 0, frost: 0 })];
    let tries = 0;
    while (!scene.poll() && tries++ < 2000) {
      /* parallel compile: spin briefly; a few ms at most */
    }
    if (!scene.ready) return { ok: false, bend: 0, fringe: 0, reason: 'shader not ready', webgl2: scene.webgl2 };
    const off = scene.read({ glass: false });
    const on = scene.read({ glass: true });
    let bend = 0;
    let fringe = 0;
    const y = 24;
    for (let x = 10; x < 86; x++) {
      const i = (y * 96 + x) * 4;
      bend += Math.abs(on.data[i + 1] - off.data[i + 1]) > 60 ? 1 : 0;
      fringe += Math.abs(on.data[i] - on.data[i + 2]) > 40 ? 1 : 0;
    }
    const webgl2 = scene.webgl2;
    scene.dispose();
    const ok = bend >= 6;
    return { ok, bend, fringe, reason: ok ? '' : 'no measurable bending', webgl2 };
  } catch (e) {
    return { ok: false, bend: 0, fringe: 0, reason: String((e as Error).message || e), webgl2: false };
  }
}

function cssFrost(): boolean {
  return CSS.supports('backdrop-filter', 'blur(2px)') || CSS.supports('-webkit-backdrop-filter', 'blur(2px)');
}

function applyAttr(): void {
  const root = document.documentElement;
  const mode = quality.level <= 2 ? 'gl' : quality.level === 3 ? 'frost' : 'solid';
  root.dataset.glass = mode;
  root.dataset.quality = String(quality.level);
}

function emit(): void {
  applyAttr();
  for (const l of listeners) l();
}

export function onQuality(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function effectiveLevel(): Level {
  if (prefs.solid) return 4;
  return quality.detected;
}

export function detectQuality(): void {
  const p = probeGL();
  quality.probe = p;
  quality.webgl2 = p.webgl2;
  let lvl: Level;
  if (p.ok) lvl = p.fringe >= 2 ? 1 : 2;
  else lvl = cssFrost() ? 3 : 4;
  if (pinned && /^[1-4]$/.test(pinned)) lvl = Number(pinned) as Level;
  quality.detected = lvl;
  quality.level = effectiveLevel();
  quality.dispersion = quality.level === 1;
  quality.dprCap = quality.level === 1 ? 2 : 1.5;
  quality.history.push(`detected L${lvl} (bend ${p.bend}px, fringe ${p.fringe}px, webgl2 ${p.webgl2}) ${p.reason}`);
  applyAttr();
}

onPrefs(() => {
  quality.level = effectiveLevel();
  emit();
});

/** Step one rung down the ladder. Never steps back up during a session (no oscillation). */
export function degrade(reason: string): void {
  if (quality.level === 1 && quality.dispersion) {
    quality.dispersion = false;
    quality.history.push('rainbow off: ' + reason);
  } else if (quality.level <= 2 && quality.dprCap > 1.25) {
    quality.level = 2;
    quality.dprCap = 1.25;
    quality.history.push('L2 + density 1.25: ' + reason);
  } else if (quality.level <= 2) {
    quality.level = 3;
    quality.detected = 3;
    quality.history.push('L3 frost: ' + reason);
  } else return;
  emit();
}

// Frame-time monitor: only judges frames where something was actually animating.
let lastCheck = 0;
let strikes = 0;
export function monitorFrame(): void {
  if (clock.frozen || pinned || quality.level >= 3) return;
  if (stats.n - lastCheck < 90) return;
  lastCheck = stats.n;
  const RING = stats.interval.length;
  const all: number[] = [];
  const busy: number[] = [];
  for (let k = Math.max(0, stats.n - 180); k < stats.n; k++) {
    const v = stats.interval[k % RING];
    all.push(v);
    if (stats.busy[k % RING]) busy.push(v);
  }
  if (busy.length < 60) return;
  all.sort((a, b) => a - b);
  const period = Math.min(17.5, Math.max(6.5, all[Math.floor(all.length * 0.25)]));
  busy.sort((a, b) => a - b);
  const p95 = busy[Math.floor(busy.length * 0.95)];
  if (p95 > period * 1.6 + 2) {
    strikes++;
    if (strikes >= 2) {
      strikes = 0;
      degrade(`p95 ${p95.toFixed(1)}ms vs period ${period.toFixed(1)}ms`);
    }
  } else strikes = 0;
}
