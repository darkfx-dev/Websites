// One controllable clock for every animation on the page.
// Live mode: time advances with requestAnimationFrame.
// Test mode (?test=1): time is frozen and only moves through advance(ms),
// so captures land on exact milliseconds instead of whenever the browser painted.

export type StepFn = (dt: number, now: number) => void;
export type RenderFn = () => void;

const steppers = new Set<StepFn>();
const renderers = new Set<RenderFn>();

export const clock = {
  t: 0,
  frozen: false,
  lastReal: 0,
  frame: 0,
  now(): number {
    return this.t;
  },
  /** Time for input events. Between frames in live mode it interpolates real time. */
  eventNow(): number {
    if (this.frozen) return this.t;
    return this.t + Math.min(50, Math.max(0, performance.now() - this.lastReal));
  },
};

/** Frame statistics, used by the quality monitor and the capture harness. */
const RING = 1024;
export const stats = {
  interval: new Float32Array(RING),
  work: new Float32Array(RING),
  busy: new Uint8Array(RING),
  n: 0,
  busyNow: false,
};

export function markBusy(): void {
  stats.busyNow = true;
}

export function onStep(fn: StepFn): () => void {
  steppers.add(fn);
  return () => steppers.delete(fn);
}

export function onRender(fn: RenderFn): () => void {
  renderers.add(fn);
  return () => renderers.delete(fn);
}

function step(dt: number): void {
  for (const fn of steppers) fn(dt, clock.t);
}

function renderAll(): void {
  for (const fn of renderers) fn();
}

let started = false;
export function startLoop(): void {
  if (started) return;
  started = true;
  const params = new URLSearchParams(location.search);
  if (params.has('test')) clock.frozen = true;
  clock.lastReal = performance.now();
  const frame = (now: number) => {
    const real = Math.max(0, now - clock.lastReal);
    clock.lastReal = now;
    clock.frame++;
    const w0 = performance.now();
    stats.busyNow = false;
    if (!clock.frozen) {
      const dt = Math.min(real, 64);
      clock.t += dt;
      step(dt);
    }
    renderAll();
    const i = stats.n % RING;
    stats.interval[i] = real;
    stats.work[i] = performance.now() - w0;
    stats.busy[i] = stats.busyNow ? 1 : 0;
    stats.n++;
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** Test mode: move the frozen clock forward by exact milliseconds, then render once. */
export function advance(ms: number, stepMs = 1000 / 120): void {
  let left = ms;
  while (left > 1e-6) {
    const dt = Math.min(stepMs, left);
    clock.t += dt;
    step(dt);
    left -= dt;
  }
  renderAll();
}

export function renderNow(): void {
  renderAll();
}

export function recentFrames(count: number): { interval: number[]; work: number[] } {
  const n = Math.min(count, stats.n, RING);
  const interval: number[] = [];
  const work: number[] = [];
  for (let k = stats.n - n; k < stats.n; k++) {
    interval.push(stats.interval[k % RING]);
    work.push(stats.work[k % RING]);
  }
  return { interval, work };
}

export function percentile(values: number[], p: number): number {
  if (!values.length) return 0;
  const s = [...values].sort((a, b) => a - b);
  const i = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[i];
}
