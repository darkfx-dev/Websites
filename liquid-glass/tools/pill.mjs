// Yes / No pill captures and measurements.
//   node tools/pill.mjs <iter> desktop|phone
import { launch, open, advance, outDir, shot, writeJSON } from './lib.mjs';
const tag = process.argv[2] || 'iter1';
const vp = process.argv[3] || 'desktop';
const browser = await launch();
const page = await open(browser, '/?test=1', vp);
const dir = outDir('pill', tag);
const R = {};
await page.locator('.pill-stage').scrollIntoViewIfNeeded();
await page.waitForFunction(() => window.__glass.stage('pill')?.visible, null, { timeout: 10000 });
await advance(page, 400);
const box = await page.locator('.pill-stage').boundingBox();
const geo = await page.evaluate(() => { const p = window.__glass.stage('pill').part; return { track: p.track, ends: p.ends, tw: p.thumbW, th: p.thumbH }; });
R.geo = geo;
const cy = geo.track.y + geo.track.h / 2;
const S = () => page.evaluate(() => {
  const p = window.__glass.stage('pill').part;
  const g = p.geom();
  const sh = window.__glass.stage('pill').scene.shapes[0];
  return { x: +g.x.toFixed(2), w: +g.w.toFixed(2), h: +g.h.toFixed(2), t: +p.t().toFixed(3), value: p.value, lift: +p.lift.x.toFixed(3), tint: sh.tint.map((v) => +v.toFixed(3)), tintAmt: +sh.tintAmt.toFixed(3), frost: +sh.frost.toFixed(2), depth: +sh.depth.toFixed(1), roll: +p.roll.x.toFixed(3), lines: p.lines.map((l) => [l.textContent, l.style.transform, l.getAttribute('aria-hidden')]), checked: p.opts.map((o) => o.getAttribute('aria-checked')), focus: document.activeElement?.textContent?.trim() };
});
await shot(page, `${dir}/${vp}-rest.jpg`, box);
R.rest = await page.evaluate(() => window.__glass.measureShape('pill', 0));
R.palette = await page.evaluate(() => window.__glass.auditStage('pill'));

const place = async (x) => {
  await page.evaluate((x) => { const p = window.__glass.stage('pill').part; p.pos.set(x); p.pos.v = 0; p.speed.set(0); }, x);
  await advance(page, 16);
};
// Rendered colour in a patch of the thumb body (upper middle, clear of the label) against the
// same patch with the glass off, so the backdrop's own colour is taken out.
const thumbColour = () => page.evaluate(({ cy, th }) => {
  const g = window.__glass;
  const p = g.stage('pill').part;
  const on = g.read('pill', true);
  const off = g.read('pill', false);
  const x0 = p.pos.x - 16, y0 = cy - th / 2 + 8;
  let r = 0, gg = 0, b = 0, n = 0;
  for (let y = y0; y < y0 + 6; y += 0.5) for (let x = x0; x < x0 + 32; x += 0.5) {
    const k = (Math.round(y * on.dpr) * on.w + Math.round(x * on.dpr)) * 4;
    r += on.data[k] - off.data[k]; gg += on.data[k + 1] - off.data[k + 1]; b += on.data[k + 2] - off.data[k + 2]; n++;
  }
  r /= n; gg /= n; b /= n;
  // Hue angle of the added colour, compared with green (#30D158) and blue (#0A84FF).
  const hue = (R, G, B) => { const mx = Math.max(R, G, B), mn = Math.min(R, G, B); if (mx - mn < 1e-6) return 0; let h = mx === R ? (G - B) / (mx - mn) : mx === G ? 2 + (B - R) / (mx - mn) : 4 + (R - G) / (mx - mn); h *= 60; return (h + 360) % 360; };
  return { added: [+r.toFixed(1), +gg.toFixed(1), +b.toFixed(1)], hue: +hue(r, gg, b).toFixed(1), greenHue: +hue(48, 209, 88).toFixed(1), blueHue: +hue(10, 132, 255).toFixed(1) };
}, { cy, th: geo.th });
await place(geo.ends[0]);
R.endYes = { ...(await thumbColour()), tint: (await S()).tint };
await shot(page, `${dir}/${vp}-yes.png`, { x: box.x + geo.track.x - 20, y: box.y + geo.track.y - 20, width: geo.track.w + 40, height: geo.track.h + 40 });
await place(geo.ends[1]);
R.endNo = { ...(await thumbColour()), tint: (await S()).tint };
await shot(page, `${dir}/${vp}-no.png`, { x: box.x + geo.track.x - 20, y: box.y + geo.track.y - 20, width: geo.track.w + 40, height: geo.track.h + 40 });
await place((geo.ends[0] + geo.ends[1]) / 2);
R.mid = { ...(await thumbColour()), tint: (await S()).tint };

// Label overlap: bright share of the "No" label vs the true covered share.
await page.evaluate(() => {
  window.__pl = (opt) => {
    const g = window.__glass;
    const st = g.stage('pill');
    const p = st.part;
    const sc = st.scene;
    st.flush();
    const lab = p.opts[opt].querySelector('.pill-lab');
    const root = p.el.getBoundingClientRect();
    const lr = lab.getBoundingClientRect();
    const rx = lr.left - root.left, ry = lr.top - root.top, rw = lr.width, rh = lr.height;
    const sh = sc.shapes[0];
    const sd = (x, y) => { const hw = sh.w / 2, hh = sh.h / 2, rr = Math.min(sh.r, hw, hh); const qx = Math.abs(x - sh.x) - hw + rr, qy = Math.abs(y - sh.y) - hh + rr; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - rr; };
    // Mask texture: rebuild from the label (same call the part makes).
    // The thumb's shadow darkens the uncovered label beside it; that is not "brightening", so the
    // label light is read with the shadow off.
    const shadow = sc.shapes[0].shadow;
    sc.shapes[0].shadow = 0;
    const on = sc.read({ glass: true });
    const off = sc.read({ glass: false });
    const keep = sc.texSrc[1];
    const blankC = document.createElement('canvas');
    blankC.width = 1; blankC.height = 1;
    sc.setTexture(1, blankC);
    const blank = sc.read({ glass: true });
    sc.setTexture(1, keep);
    sc.shapes[0].shadow = shadow;
    sc.invalidate();
    let tot = 0, inside = 0, ink = 0, bright = 0, rs = 0;
    for (let j = Math.floor(ry * on.dpr); j < Math.ceil((ry + rh) * on.dpr); j++) for (let i = Math.floor(rx * on.dpr); i < Math.ceil((rx + rw) * on.dpr); i++) {
      const k = (j * on.w + i) * 4;
      const x = (i + 0.5) / on.dpr, y = (j + 0.5) / on.dpr;
      // Ink mask from the glass-off frame: labels at 55 % over the track.
      const lo = 0.2126 * off.data[k] + 0.7152 * off.data[k + 1] + 0.0722 * off.data[k + 2];
      if (lo < 40) continue;
      const a = Math.min(1, (lo - 18) / (0.55 * 245 - 18));
      tot += a;
      inside += a * Math.min(1, Math.max(0, 0.5 - sd(x, y) * on.dpr));
      const ln = 0.2126 * on.data[k] + 0.7152 * on.data[k + 1] + 0.0722 * on.data[k + 2];
      const lb = 0.2126 * blank.data[k] + 0.7152 * blank.data[k + 1] + 0.0722 * blank.data[k + 2];
      // Label's own light at this pixel, relative to full-strength white over the same background.
      rs += a * Math.max(0, ln - lb) / Math.max(1, a * (245 - lb));
      ink++;
      if (ln > 0.8 * 245 * a + 18 * (1 - a) && ln > 175) bright++;
    }
    return { trueOverlap: tot ? inside / tot : 0, brightShare: ink ? bright / ink : 0, ratio: tot ? rs / tot : 0 };
  };
});
R.overlap = {};
for (const f of [0, 0.25, 0.5, 0.75, 1]) {
  // Thumb right edge sweeps across the No label.
  const lab = await page.evaluate(() => { const p = window.__glass.stage('pill').part; const r = p.opts[1].querySelector('.pill-lab').getBoundingClientRect(); const root = p.el.getBoundingClientRect(); return { x: r.left - root.left, w: r.width }; });
  // Binary search the thumb position for the requested true overlap.
  let lo = geo.ends[0], hi = geo.ends[1];
  for (let n = 0; n < 16; n++) {
    const mid = (lo + hi) / 2;
    await place(mid);
    const m = await page.evaluate(() => window.__pl(1));
    if (m.trueOverlap < f) lo = mid; else hi = mid;
  }
  await place(f === 0 ? geo.ends[0] : hi);
  const m = await page.evaluate(() => window.__pl(1));
  R.overlap[f] = { trueOverlap: +(m.trueOverlap * 100).toFixed(1), bright: +(m.brightShare * 100).toFixed(1), err: +((m.brightShare - m.trueOverlap) * 100).toFixed(1), ratio: m.ratio, t: m.trueOverlap };
  if (f === 0.5) await shot(page, `${dir}/${vp}-overlap-50.png`, { x: box.x + geo.track.x - 10, y: box.y + geo.track.y - 10, width: geo.track.w + 20, height: geo.track.h + 20 });
  void lab;
}
// Brightened share: each pixel's label light relative to full white over the same background,
// ink-weighted, then mapped linearly between the uncovered ratio (0 %) and the covered ratio
// extrapolated from the end position. The old pixel count used an absolute cut-off of 175 that
// rejected every anti-aliased edge, so even a fully covered label scored about 50 %.
{
  const r0 = R.overlap[0].ratio, e = R.overlap[1];
  const r1 = r0 + (e.ratio - r0) / Math.max(0.05, e.t);
  for (const f of [0.25, 0.5, 0.75, 1]) {
    const o = R.overlap[f];
    o.share = +(((o.ratio - r0) / (r1 - r0)) * 100).toFixed(1);
    o.errShare = +(o.share - o.trueOverlap).toFixed(1);
  }
  R.labelRatios = { uncovered: +r0.toFixed(3), covered: +r1.toFixed(3) };
}
await place(geo.ends[0]);
await page.evaluate(() => window.__glass.stage('pill').part.choose(1, { silent: true }));
await advance(page, 300);

// Tap No: travel with stretch, tint blends, result rolls.
{
  await page.mouse.click(box.x + geo.ends[1], box.y + cy);
  const tr = [];
  for (let t = 16; t <= 600; t += 16) {
    await advance(page, 16);
    const s = await S();
    tr.push({ t, x: s.x, w: s.w, h: s.h, mixT: s.t, tint: s.tint, roll: s.roll });
    if (t === 112) await shot(page, `${dir}/${vp}-travel.png`, { x: box.x + geo.track.x - 20, y: box.y + geo.track.y - 50, width: geo.track.w + 40, height: geo.track.h + 100 });
  }
  R.tapTravel = { peakStretch: +Math.max(...tr.map((s) => (s.w / geo.tw - 1) * 100)).toFixed(2), minH: +Math.min(...tr.map((s) => (s.h / geo.th - 1) * 100)).toFixed(2), overshoot: +Math.max(0, ...tr.map((s) => s.x - geo.ends[1])).toFixed(2), midTint: tr.find((s) => s.mixT > 0.4 && s.mixT < 0.6)?.tint ?? null, rollSeries: tr.slice(0, 12).map((s) => s.roll) };
  const s = await S();
  R.afterTap = { value: s.value, lines: s.lines, checked: s.checked };
}

if (vp.startsWith('desktop')) {
  const y = box.y + cy;
  // Press: grows ~1.15x, clearer, bends harder.
  await page.mouse.move(box.x + geo.ends[1], y);
  await page.mouse.down();
  await advance(page, 250);
  R.press = await S();
  R.pressedMeasure = await page.evaluate(() => window.__glass.measureShape('pill', 0));
  await shot(page, `${dir}/${vp}-pressed.png`, { x: box.x + geo.track.x - 20, y: box.y + geo.track.y - 20, width: geo.track.w + 40, height: geo.track.h + 40 });
  await page.mouse.up();
  const rel = [];
  for (let t = 16; t <= 500; t += 16) { await advance(page, 16); const s = await S(); rel.push([t, s.lift, s.w, s.h]); }
  R.release = { liftMin: Math.min(...rel.map((r) => r[1])), series: rel.slice(0, 16) };
  // Slow drag to 58 % of the way from No toward Yes: past the middle, no speed -> Yes.
  const span = geo.ends[1] - geo.ends[0];
  const drag = async (fromX, toX, steps, stepMs) => {
    await page.mouse.move(box.x + fromX, y);
    await page.mouse.down();
    await advance(page, 60);
    for (let i = 1; i <= steps; i++) { await page.mouse.move(box.x + fromX + (toX - fromX) * (i / steps), y); await advance(page, stepMs); }
    await advance(page, 120); // hold still before letting go
    await page.mouse.up();
    await advance(page, 600);
    return (await S()).value;
  };
  R.slowPastMid = await drag(geo.ends[1], geo.ends[1] - 0.58 * span, 20, 30); // No -> past middle, slow: expect 1 (yes)
  R.slowShort = await drag(geo.ends[0], geo.ends[0] + 0.4 * span, 20, 30); // Yes -> 40 % toward No, slow: expect 1 (stays yes)
  // Quick flick: 30 % of the way in 4 fast frames, released while moving -> crosses on projection.
  await page.mouse.move(box.x + geo.ends[0], y);
  await page.mouse.down();
  await advance(page, 60);
  const dx = (geo.ends[1] - geo.ends[0]) * 0.3;
  for (let i = 1; i <= 4; i++) { await page.mouse.move(box.x + geo.ends[0] + (dx * i) / 4, y); await advance(page, 16); }
  await page.mouse.up();
  await advance(page, 600);
  R.quickFlick = (await S()).value; // expect 0 (no)
  // Keyboard.
  await page.evaluate(() => window.__glass.stage('pill').part.choose(1, { silent: true }));
  await advance(page, 400);
  await page.locator('.pill-opt').first().focus();
  const kb = [];
  for (const k of ['ArrowRight', 'ArrowLeft', 'ArrowRight', ' ']) {
    await page.keyboard.press(k);
    await advance(page, 400);
    const s = await S();
    kb.push([k, s.value, s.checked.join('/'), s.focus]);
  }
  R.keyboard = kb;
  R.aria = await page.evaluate(() => ({ group: document.querySelector('.pill').getAttribute('role'), label: document.querySelector('.pill').getAttribute('aria-labelledby'), opts: [...document.querySelectorAll('.pill-opt')].map((o) => [o.getAttribute('role'), o.textContent.trim(), o.getAttribute('aria-checked')]) }));
  await shot(page, `${dir}/${vp}-focus.png`, { x: box.x + geo.track.x - 30, y: box.y + geo.track.y - 30, width: geo.track.w + 60, height: geo.track.h + 100 });
}
if (vp === 'phone') {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  const s0 = await S();
  const sx = box.x + s0.x, sy = box.y + cy;
  await touch('touchStart', sx, sy);
  await advance(page, 16);
  R.touchLift16 = (await S()).lift;
  const dirn = s0.value === 1 ? 1 : -1;
  const err = [];
  for (let k = 1; k <= 6; k++) { await touch('touchMove', sx + dirn * k * 8, sy); await advance(page, 16); err.push(+((await S()).x - (s0.x + dirn * k * 8)).toFixed(2)); }
  R.touchFollowErr = err;
  await touch('touchEnd', 0, 0);
  await advance(page, 600);
}
await shot(page, `${dir}/${vp}-final.jpg`, box);
{
  const rm = await open(browser, '/?test=1&motion=reduce', vp);
  await rm.locator('.pill-stage').scrollIntoViewIfNeeded();
  await rm.waitForFunction(() => window.__glass.stage('pill')?.visible, null, { timeout: 10000 });
  await advance(rm, 300);
  await rm.evaluate(() => window.__glass.stage('pill').part.choose(0));
  const s = [];
  for (const d of [60, 60, 80]) { await advance(rm, d); s.push(await rm.evaluate(() => { const p = window.__glass.stage('pill').part; return [+p.pos.x.toFixed(1), +(p.geom().w / p.thumbW).toFixed(3)]; })); }
  R.reduced = s;
  R.reducedTarget = geo.ends[1];
}
writeJSON(`${dir}/measure-${vp}.json`, R);
console.log(JSON.stringify(R));
if (page.logs.filter((l) => !l.includes('GPU stall')).length) console.log('LOGS', page.logs.join('\n'));
await browser.close();
