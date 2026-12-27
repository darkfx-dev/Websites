// Every sound is synthesised on the spot. Off until the visitor turns it on.
export function createSound() {
  let ac = null, on = false, out, last = 0;
  const env = (g, t, a, d, v) => { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); };
  const tone = (f, d, v, type = 'sine', to = f, at = 0) => { if (!on || !ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + d); env(g, t, 0.004, d, v); o.connect(g).connect(out); o.start(t); o.stop(t + d + 0.05); };
  const noise = (d, v, f, q = 1, type = 'bandpass') => { if (!on || !ac) return; const t = ac.currentTime, n = ac.sampleRate * d, b = ac.createBuffer(1, n, ac.sampleRate), c = b.getChannelData(0); for (let i = 0; i < n; i++) c[i] = Math.random() * 2 - 1; const s = ac.createBufferSource(), fl = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = b; fl.type = type; fl.frequency.value = f; fl.Q.value = q; env(g, t, 0.003, d, v); s.connect(fl).connect(g).connect(out); s.start(t); };
  return {
    get on() { return on; },
    unlock() { ac?.resume(); },
    toggle() { on = !on; if (on && !ac) { ac = new (window.AudioContext || window.webkitAudioContext)(); out = ac.createGain(); out.gain.value = 0.5; const c = ac.createDynamicsCompressor(); out.connect(c).connect(ac.destination); } ac?.resume(); if (on) this.pop(1); return on; },
    tick() { const n = performance.now(); if (n - last < 28) return; last = n; noise(0.018, 0.16, 3400, 5); },
    clunk() { tone(92, 0.24, 0.5, 'sine', 44); noise(0.09, 0.22, 620, 1.2); },
    pop(v = 1) { tone(330, 0.09, 0.16 * v, 'sine', 170); },
    thud(v) { const n = performance.now(); if (n - last < 34) return; last = n; tone(150 + v * 40, 0.13, 0.34 * v, 'sine', 62); noise(0.03, 0.08 * v, 900); },
    ring() { for (let k = 0; k < 2; k++) for (let i = 0; i < 12; i++) { tone(1180, 0.05, 0.07, 'triangle', 1170, k * 0.72 + i * 0.045); tone(1480, 0.05, 0.05, 'triangle', 1470, k * 0.72 + i * 0.045 + 0.02); } },
  };
}
